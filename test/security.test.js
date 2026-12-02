import test from 'node:test';
import assert from 'node:assert/strict';
process.env.PUBLIC_URL = 'https://bet.example.ng';
process.env.TON_NETWORK = 'mainnet';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-hmac-signing-123';
const { keyPairFromSeed, sign } = await import('@ton/crypto');
const { WalletContractV4 } = await import('@ton/ton');
const { beginCell, storeStateInit } = await import('@ton/core');
const proof = await import('../backend/src/services/tonProofService.js');
const compliance = await import('../backend/src/services/complianceService.js');
const { config, productionConfigProblems } = await import('../backend/src/config.js');

function signedProof({ domain = 'bet.example.ng', payload = proof.generatePayload(), ts = Math.floor(Date.now() / 1000) } = {}) {
  const keys = keyPairFromSeed(Buffer.alloc(32, 7));
  const wallet = WalletContractV4.create({ workchain: 0, publicKey: keys.publicKey });
  const address = wallet.address.toRawString();
  const stateInit = beginCell().store(storeStateInit(wallet.init)).endCell().toBoc().toString('base64');
  const hash = proof.proofMessageHash({ address, domain, timestamp: ts, payload });
  return { address, network: '-239', public_key: keys.publicKey.toString('hex'), proof: { timestamp: ts, domain: { lengthBytes: Buffer.byteLength(domain), value: domain }, payload, signature: sign(hash, keys.secretKey).toString('base64'), state_init: stateInit } };
}

test('ton_proof: a correctly signed proof signs the wallet in', async () => {
  const body = signedProof();
  const wallet = await proof.verifyTonProof(body);
  const token = proof.issueSession(wallet);
  assert.equal(proof.readSession(token), wallet);
});

test('ton_proof: wrong domain, tampered payload, bad signature and other key are rejected', async () => {
  await assert.rejects(proof.verifyTonProof(signedProof({ domain: 'evil.example' })), /PROOF_DOMAIN_NOT_ALLOWED/);
  const tampered = signedProof(); tampered.proof.payload = tampered.proof.payload.replace(/^./, c => (c === 'a' ? 'b' : 'a'));
  await assert.rejects(proof.verifyTonProof(tampered), /INVALID_PROOF_PAYLOAD/);
  const badSig = signedProof(); badSig.proof.signature = Buffer.alloc(64, 1).toString('base64');
  await assert.rejects(proof.verifyTonProof(badSig), /INVALID_PROOF_SIGNATURE/);
  const otherKey = signedProof(); otherKey.public_key = Buffer.alloc(32, 9).toString('hex');
  await assert.rejects(proof.verifyTonProof(otherKey), /PUBLIC_KEY_NOT_IN_STATE_INIT/);
  const old = signedProof({ ts: Math.floor(Date.now() / 1000) - 3600 });
  await assert.rejects(proof.verifyTonProof(old), /PROOF_EXPIRED/);
  assert.throws(() => proof.readSession('not-a-token'), /SESSION_INVALID_OR_EXPIRED/);
});

test('geofence: only allowed countries pass when enforced', () => {
  const c = { ...config, geoEnforce: true, allowedCountries: ['NG'] };
  assert.equal(compliance.geoDecision('NG', c).allowed, true);
  assert.equal(compliance.geoDecision('GH', c).error, 'NOT_AVAILABLE_IN_YOUR_COUNTRY');
  assert.equal(compliance.geoDecision(null, c).error, 'LOCATION_UNVERIFIED');
});

test('wager rules: attestation, self-exclusion, daily limit and verification threshold', () => {
  const c = { ...config, termsVersion: 'v1', kycThresholdNano: 100n };
  const base = { ageAttestedAt: new Date(), termsAcceptedAt: new Date(), termsVersion: 'v1', kycStatus: 'unverified' };
  const z = { staked24hNano: 0n, staked30dNano: 0n, c };
  assert.equal(compliance.wagerDecision({ user: { ...base, termsVersion: 'old' }, stakeNano: 1n, ...z }).error, 'AGE_AND_TERMS_CONFIRMATION_REQUIRED');
  assert.equal(compliance.wagerDecision({ user: base, stakeNano: 50n, ...z }).ok, true);
  assert.equal(compliance.wagerDecision({ user: base, stakeNano: 50n, ...z, staked30dNano: 60n }).error, 'IDENTITY_VERIFICATION_REQUIRED');
  assert.equal(compliance.wagerDecision({ user: { ...base, kycStatus: 'verified' }, stakeNano: 50n, ...z, staked30dNano: 6000n }).ok, true);
  assert.equal(compliance.wagerDecision({ user: { ...base, depositLimit: '40' }, stakeNano: 50n, ...z }).error, 'DAILY_STAKE_LIMIT_REACHED');
  assert.equal(compliance.wagerDecision({ user: { ...base, selfExcludedAt: new Date(), selfExcludedUntil: new Date(Date.now() + 1e6) }, stakeNano: 1n, ...z }).error, 'ACCOUNT_SELF_EXCLUDED');
  assert.equal(compliance.wagerDecision({ user: { ...base, selfExcludedAt: new Date(0), selfExcludedUntil: new Date(1) }, stakeNano: 1n, ...z }).ok, true);
});

test('production config refuses to start without licence and secrets', () => {
  const problems = productionConfigProblems({ ...config, nodeEnv: 'production', jwtSecret: '', adminApiToken: '', publicUrl: 'http://x', licence: { operatorName: '', authority: '', number: '', states: [] } });
  assert.ok(problems.length >= 4);
});
