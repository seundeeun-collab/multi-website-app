// Runs the escrow contract in a local TON sandbox: bets, payouts, double-claim and owner-withdraw limits.
// Run: npm test --workspace backend
import test from 'node:test';
import { Blockchain } from '@ton/sandbox';
import { beginCell, Cell, contractAddress, toNano } from '@ton/core';
import { runTolkCompiler } from '@ton/tolk-js';
import fs from 'node:fs';
import assert from 'node:assert/strict';

test('BettingPool escrow: bet, withdraw guard, payout, double claim', async () => {
const compiled = await runTolkCompiler({ entrypointFileName: new URL('../contracts/BettingPool.tolk', import.meta.url).pathname, fsReadCallback: p => fs.readFileSync(p, 'utf8') });
assert.equal(compiled.status, 'ok', compiled.message);
const code = Cell.fromBase64(compiled.codeBoc64);
const bc = await Blockchain.create();
bc.now = 1_800_000_000;
const owner = await bc.treasury('owner'), player = await bc.treasury('player');
const data = beginCell().storeAddress(owner.address).storeDict(null).storeDict(null).storeCoins(0).endCell();
const init = { code, data }, addr = contractAddress(0, init);
let r = await owner.send({ to: addr, value: toNano('50'), init, body: beginCell().endCell() });
const pool = () => bc.getContract(addr);
const ok = (res, from) => { const tx = res.transactions.find(t => t.inMessage?.info.dest?.equals?.(addr) && t.inMessage.info.src.equals(from)); return tx.description.computePhase.exitCode; };
assert.equal(ok(r, owner.address), 0);
const market = 12345n;
r = await owner.send({ to: addr, value: toNano('0.1'), body: beginCell().storeUint(0x4d4b544f,32).storeUint(market,256).storeUint(3,8).storeUint(bc.now+3600,64).storeUint(20000,32).storeUint(30000,32).storeUint(40000,32).endCell() });
assert.equal(ok(r, owner.address), 0, 'open market');
// player bets 10 TON on home @2.0
r = await player.send({ to: addr, value: toNano('10.1'), body: beginCell().storeUint(0x504c4143,32).storeUint(7n,64).storeUint(market,256).storeUint(0,8).storeUint(20000,32).storeAddress(player.address).storeCoins(toNano('10')).endCell() });
assert.equal(ok(r, player.address), 0, 'place bet');
let reserved = (await (await pool()).get('reserved')).stackReader.readBigNumber();
assert.equal(reserved, toNano('20'));
// owner tries to withdraw money reserved for the bet: balance ~60, reserved 20, min 10 -> max ~30
r = await owner.send({ to: addr, value: toNano('0.1'), body: beginCell().storeUint(0x5744524c,32).storeCoins(toNano('35')).endCell() });
assert.equal(ok(r, owner.address), 402, 'withdraw beyond free balance must fail');
r = await owner.send({ to: addr, value: toNano('0.1'), body: beginCell().storeUint(0x5744524c,32).storeCoins(toNano('25')).endCell() });
assert.equal(ok(r, owner.address), 0, 'withdraw free profit');
// non-owner cannot withdraw
r = await player.send({ to: addr, value: toNano('0.1'), body: beginCell().storeUint(0x5744524c,32).storeCoins(toNano('1')).endCell() });
assert.equal(ok(r, player.address), 401);
// resolve home win, player claims 20 TON
r = await owner.send({ to: addr, value: toNano('0.1'), body: beginCell().storeUint(0x52534c54,32).storeUint(market,256).storeUint(0,8).endCell() });
assert.equal(ok(r, owner.address), 0);
const before = await player.getBalance();
r = await player.send({ to: addr, value: toNano('0.1'), body: beginCell().storeUint(0x434c414d,32).storeUint(7n,64).endCell() });
assert.equal(ok(r, player.address), 0);
const gained = (await player.getBalance()) - before;
assert.ok(gained > toNano('19.8'), `payout ${gained}`);
r = await player.send({ to: addr, value: toNano('0.1'), body: beginCell().storeUint(0x434c414d,32).storeUint(7n,64).endCell() });
assert.equal(ok(r, player.address), 409, 'double claim blocked');

});
