// TON Connect "ton_proof" sign-in: the wallet signs a one-time payload, proving the user owns the address.
// Spec: https://docs.ton.org/develop/dapps/ton-connect/sign
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Address, Cell, contractAddress, loadStateInit } from '@ton/core';
import { signVerify } from '@ton/crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

const PAYLOAD_TTL_SECONDS = 15 * 60;
const PROOF_MAX_AGE_SECONDS = 15 * 60;
const sha256 = buf => createHash('sha256').update(buf).digest();
const secret = () => {
  if (config.jwtSecret) return config.jwtSecret;
  if (config.nodeEnv === 'production') throw Object.assign(new Error('JWT_SECRET_NOT_CONFIGURED'), { status: 503 });
  return 'development-only-secret-do-not-use-in-production';
};
const fail = code => Object.assign(new Error(code), { status: 401 });

// Stateless payload: 16 random bytes + 8-byte expiry, followed by a 16-byte HMAC. 80 hex chars.
export function generatePayload(now = Date.now()) {
  const body = Buffer.alloc(24);
  randomBytes(16).copy(body, 0);
  body.writeBigUInt64BE(BigInt(Math.floor(now / 1000) + PAYLOAD_TTL_SECONDS), 16);
  const mac = createHmac('sha256', secret()).update(body).digest().subarray(0, 16);
  return Buffer.concat([body, mac]).toString('hex');
}

export function checkPayload(hex, now = Date.now()) {
  if (typeof hex !== 'string' || !/^[0-9a-f]{80}$/.test(hex)) throw fail('INVALID_PROOF_PAYLOAD');
  const raw = Buffer.from(hex, 'hex'), body = raw.subarray(0, 24), mac = raw.subarray(24);
  const expected = createHmac('sha256', secret()).update(body).digest().subarray(0, 16);
  if (!timingSafeEqual(mac, expected)) throw fail('INVALID_PROOF_PAYLOAD');
  if (Number(body.readBigUInt64BE(16)) < Math.floor(now / 1000)) throw fail('PROOF_PAYLOAD_EXPIRED');
}

export function allowedProofDomains() {
  if (config.proofDomains.length) return config.proofDomains;
  try { return [new URL(config.publicUrl || config.frontendOrigin.split(',')[0]).host.toLowerCase()]; } catch { return []; }
}

export function proofMessageHash({ address, domain, timestamp, payload }) {
  const addr = Address.parse(address);
  const wc = Buffer.alloc(4); wc.writeInt32BE(addr.workChain);
  const domainBuf = Buffer.from(domain, 'utf8');
  const domainLen = Buffer.alloc(4); domainLen.writeUInt32LE(domainBuf.length);
  const ts = Buffer.alloc(8); ts.writeBigUInt64LE(BigInt(timestamp));
  const message = Buffer.concat([Buffer.from('ton-proof-item-v2/'), wc, addr.hash, domainLen, domainBuf, ts, Buffer.from(payload, 'utf8')]);
  return sha256(Buffer.concat([Buffer.from([0xff, 0xff]), Buffer.from('ton-connect'), sha256(message)]));
}

// The public key must belong to the address: read it from the deployed wallet, or from the
// state_init the wallet supplied (whose hash must equal the address) when it is not deployed yet.
export async function resolvePublicKey({ address, publicKey, stateInit, client }) {
  const addr = Address.parse(address);
  if (client) {
    try {
      const res = await client.runMethod(addr, 'get_public_key');
      const key = res.stack.readBigNumber().toString(16).padStart(64, '0');
      return Buffer.from(key, 'hex');
    } catch { /* not deployed, or a wallet without the getter */ }
  }
  if (!stateInit || !/^[0-9a-f]{64}$/i.test(publicKey || '')) throw fail('PUBLIC_KEY_UNVERIFIABLE');
  const init = loadStateInit(Cell.fromBase64(stateInit).beginParse());
  if (!contractAddress(addr.workChain, init).equals(addr)) throw fail('STATE_INIT_DOES_NOT_MATCH_ADDRESS');
  const key = Buffer.from(publicKey, 'hex'), data = init.data;
  if (!data) throw fail('PUBLIC_KEY_UNVERIFIABLE');
  for (let offset = 0; offset + 256 <= data.bits.length; offset++) {
    const s = data.beginParse(); s.skip(offset);
    if (s.loadBuffer(32).equals(key)) return key;
  }
  throw fail('PUBLIC_KEY_NOT_IN_STATE_INIT');
}

export async function verifyTonProof(body, { client, now = Date.now() } = {}) {
  const { address, network, public_key: publicKey, proof } = body || {};
  if (!address || !proof) throw fail('INVALID_PROOF');
  const expectedNetwork = config.tonNetwork === 'mainnet' ? '-239' : '-3';
  if (network && String(network) !== expectedNetwork) throw fail('WRONG_TON_NETWORK');
  checkPayload(proof.payload, now);
  const domain = String(proof.domain?.value || '').toLowerCase();
  if (!allowedProofDomains().includes(domain)) throw fail('PROOF_DOMAIN_NOT_ALLOWED');
  if (Number(proof.domain?.lengthBytes) !== Buffer.byteLength(proof.domain.value, 'utf8')) throw fail('INVALID_PROOF');
  const ts = Number(proof.timestamp);
  if (!Number.isInteger(ts) || Math.abs(Math.floor(now / 1000) - ts) > PROOF_MAX_AGE_SECONDS) throw fail('PROOF_EXPIRED');
  const key = await resolvePublicKey({ address, publicKey, stateInit: proof.state_init, client });
  const hash = proofMessageHash({ address, domain: proof.domain.value, timestamp: ts, payload: proof.payload });
  if (!signVerify(hash, Buffer.from(String(proof.signature), 'base64'), key)) throw fail('INVALID_PROOF_SIGNATURE');
  return Address.parse(address).toString({ urlSafe: true, bounceable: false });
}

export function issueSession(walletAddress) {
  return jwt.sign({ sub: walletAddress, typ: 'wallet' }, secret(), { expiresIn: `${config.sessionHours}h`, issuer: 'fairplay-ton' });
}

export function readSession(token) {
  try {
    const claims = jwt.verify(token, secret(), { issuer: 'fairplay-ton', algorithms: ['HS256'] });
    if (claims.typ !== 'wallet' || typeof claims.sub !== 'string') throw new Error('bad');
    return claims.sub;
  } catch (error) {
    if (error.status) throw error;
    throw fail('SESSION_INVALID_OR_EXPIRED');
  }
}
