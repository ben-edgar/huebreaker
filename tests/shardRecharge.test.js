// v6-M4b shard recharge math (src/logic/shardRecharge.js): 0.5s off per
// direct pickup, clamped at ready, no-op when charged, sweeping records out.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  SHARD_RECHARGE_MS, shardRecharge, shardRechargeResult,
  countsAsShardRecharge,
} from '../src/logic/shardRecharge.js';

test('shard recharge: one pickup takes 0.5s off the remaining cooldown', () => {
  assert.equal(SHARD_RECHARGE_MS, 500);
  assert.equal(shardRecharge(10000, 2000), 9500);
  assert.equal(shardRecharge(10000, 2000).toString(), '9500');
  const r = shardRechargeResult(10000, 2000);
  assert.equal(r.readyAt, 9500);
  assert.equal(r.appliedMs, 500);
  assert.equal(r.wasReady, false);
  assert.equal(r.finished, false);
});

test('shard recharge: per-pickup flat, regardless of shard value', () => {
  // Value is not an input: a +4 shard and a +1 shard take off the same 500.
  assert.equal(shardRecharge(8000, 0), 7500);
  assert.equal(shardRechargeResult(8000, 0, 500).appliedMs, 500);
});

test('shard recharge: never past ready — clamps at now', () => {
  const r = shardRechargeResult(1200, 1000);
  assert.equal(r.readyAt, 1000);
  assert.equal(r.appliedMs, 200, 'only the real remainder comes off');
  assert.equal(r.finished, true);
  assert.equal(shardRecharge(500, 1000), 500, 'already past ready: untouched');
  // Exact boundary: 500ms left is finished by one pickup.
  const exact = shardRechargeResult(1500, 1000);
  assert.equal(exact.readyAt, 1000);
  assert.equal(exact.appliedMs, 500);
  assert.equal(exact.finished, true);
});

test('shard recharge: no-op when already charged', () => {
  assert.equal(shardRecharge(1000, 1000), 1000, 'ready boundary is a no-op');
  assert.equal(shardRecharge(1000, 2000), 1000, 'past ready stays put');
  assert.deepEqual(shardRechargeResult(1000, 2000), {
    readyAt: 1000, appliedMs: 0, wasReady: true, finished: false,
  });
});

test('shard recharge: repeated pickups accumulate until ready', () => {
  let readyAt = 10000;
  const now = 0;
  for (let i = 0; i < 19; i++) readyAt = shardRecharge(readyAt, now);
  assert.equal(readyAt, 500, '19 pickups take 9.5s off');
  const last = shardRechargeResult(readyAt, now);
  assert.equal(last.readyAt, 0);
  assert.equal(last.appliedMs, 500);
  assert.equal(last.finished, true);
  assert.equal(shardRecharge(0, now), 0, 'charged: further pickups do nothing');
});

test('shard recharge: hostile inputs echo back with no time taken off', () => {
  assert.equal(shardRecharge(NaN, 1000), NaN);
  assert.equal(shardRecharge(5000, NaN), 5000);
  assert.equal(shardRechargeResult(undefined, 1000).appliedMs, 0);
  assert.equal(shardRecharge(5000, 1000, NaN), 4500, 'bad amount degrades to 500');
  assert.equal(shardRecharge(5000, 1000, -1), 4500);
});

test('countsAsShardRecharge: only direct (non-sweeping) pickups count', () => {
  assert.equal(countsAsShardRecharge({ sweeping: false, value: 4 }), true);
  assert.equal(countsAsShardRecharge({ value: 1 }), true);
  assert.equal(countsAsShardRecharge({ sweeping: true }), false,
    'wave-end sweep does not count');
  assert.equal(countsAsShardRecharge({ sweeping: true, value: 1 }), false,
    'Hue Nova fling does not count');
  assert.equal(countsAsShardRecharge(null), false);
  assert.equal(countsAsShardRecharge(undefined), false);
});
