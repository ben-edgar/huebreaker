import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STUCK_RESCUE_MS, tracksStuck, advanceStuckT, stuckRescueDue, stuckStep,
} from '../src/logic/stuck.js';
import { settleToFormation } from '../src/entities/enemies/settle.js';

test('stuck: threshold is about 2 s and due only past it', () => {
  assert.equal(STUCK_RESCUE_MS, 2000);
  assert.equal(stuckRescueDue(0), false);
  assert.equal(stuckRescueDue(2000), false);
  assert.equal(stuckRescueDue(2001), true);
  assert.equal(stuckRescueDue(NaN), false);
});

test('stuck: only active hp<=0 enemies outside the rebuild window are tracked', () => {
  assert.equal(tracksStuck({ active: true, hp: 0, state: 'formation' }), true);
  assert.equal(tracksStuck({ active: true, hp: -1, state: 'entering' }), true);
  assert.equal(tracksStuck({ active: true, hp: 0, state: 'down' }), false); // rebuild window
  assert.equal(tracksStuck({ active: true, hp: 1, state: 'formation' }), false);
  assert.equal(tracksStuck({ active: false, hp: 0, state: 'formation' }), false);
  assert.equal(tracksStuck(null), false);
});

test('stuck: clock accumulates unpaused deltas and resets when not trackable', () => {
  const e = { active: true, hp: 0, state: 'formation', stuckT: 0 };
  assert.equal(advanceStuckT(e, 1000), 1000);
  assert.equal(advanceStuckT(e, -5), 1000); // negative deltas never rewind
  assert.equal(advanceStuckT(e, NaN), 1000);
  e.hp = 1;
  assert.equal(advanceStuckT(e, 100), 0);
  e.hp = 0; e.state = 'down';
  assert.equal(advanceStuckT(e, 100), 0); // inside rebuild window: no clock
});

test('stuck: stuckStep rescues only after the threshold of accumulated time', () => {
  const e = { active: true, hp: 0, state: 'formation' };
  assert.equal(stuckStep(e, 1500), false);
  assert.equal(stuckStep(e, 600), true); // 2100 ms accumulated
});

test('settle: settles an entering enemy, refusing to overwrite down unless forced', () => {
  const e = { active: true, state: 'entering' };
  assert.equal(settleToFormation(e, 42), true);
  assert.deepEqual([e.state, e.settleTimeMs, e.swayT], ['formation', 42, 0]);

  const down = { active: true, state: 'down', hp: 0, alpha: 0.35 };
  assert.equal(settleToFormation(down, 99), false);
  assert.deepEqual([down.state, down.hp], ['down', 0]);
  // The rebuild transition is the one legitimate down -> formation move.
  assert.equal(settleToFormation(down, 99, { force: true }), true);
  assert.equal(down.state, 'formation');

  assert.equal(settleToFormation({ active: false, state: 'entering' }, 1), false);
});
