// v6-M3a/b: pure keyboard-ramp + wide-screen speed cap (src/logic/shipMotion.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  RAMP_UP_MS, RAMP_DOWN_MS, MAX_FRAME_MS,
  shipSpeedScale, rampVelocity, clampFrameMs,
} from '../src/logic/shipMotion.js';
import { speedScale } from '../src/logic/playfield.js';
import { shipById } from '../src/logic/ships.js';

/** Simulate distance: step velocity, then move at the new velocity for dt. */
function simulate({ holdMs, maxSpeed, fps, releaseMs = 200 }) {
  const dt = 1000 / fps;
  let v = 0;
  let x = 0;
  const steps = (ms) => Math.round(ms / dt);
  for (let i = 0; i < steps(holdMs); i++) { v = rampVelocity(v, 1, maxSpeed, dt); x += (v * dt) / 1000; }
  for (let i = 0; i < steps(releaseMs); i++) { v = rampVelocity(v, 0, maxSpeed, dt); x += (v * dt) / 1000; }
  return { x, v };
}

test('ramp constants: 90ms up, 60ms down, 50ms frame cap', () => {
  assert.equal(RAMP_UP_MS, 90);
  assert.equal(RAMP_DOWN_MS, 60);
  assert.equal(MAX_FRAME_MS, 50);
});

test('100ms tap at full boost moves starter ship <= ~35px (was 44-52 instant)', () => {
  const max = shipById('whisper').speed; // 260 px/s at scale 1
  const { x, v } = simulate({ holdMs: 100, maxSpeed: max, fps: 60 });
  assert.ok(x > 15, `tap should still move (${x}px)`);
  assert.ok(x <= 35, `100ms tap at scale 1: ${x}px > 35`);
  assert.equal(v, 0); // fully stopped after release
  const boosted = simulate({ holdMs: 100, maxSpeed: max * shipSpeedScale(3440), fps: 60 });
  assert.ok(boosted.x <= 35, `100ms tap at capped boost: ${boosted.x}px > 35`);
});

test('frame-rate independence: 60fps vs 120fps same elapsed time, same distance', () => {
  const max = shipById('whisper').speed;
  const a = simulate({ holdMs: 300, maxSpeed: max, fps: 60 });
  const b = simulate({ holdMs: 300, maxSpeed: max, fps: 120 });
  assert.ok(Math.abs(a.x - b.x) <= 2, `60fps ${a.x}px vs 120fps ${b.x}px`);
  assert.equal(a.v, 0); // both fully stopped after the release window
  assert.equal(b.v, 0);
});

test('ramps up over ~90ms and stops over ~60ms, never overshoots', () => {
  const max = 260;
  let v = rampVelocity(0, 1, max, 45);
  assert.ok(Math.abs(v - max / 2) < 1e-9, `halfway: ${v}`);
  v = rampVelocity(v, 1, max, 45);
  assert.equal(v, max);
  v = rampVelocity(v, 1, max, 45);
  assert.equal(v, max); // held at full
  v = rampVelocity(v, 0, max, 30);
  assert.ok(Math.abs(v - max / 2) < 1e-9, `halfway down: ${v}`);
  assert.equal(rampVelocity(v, 0, max, 30), 0);
  assert.equal(rampVelocity(0, 0, max, 30), 0);
});

test('reversal drops old direction at once, then ramps the new way', () => {
  const max = 260;
  const dt = 1000 / 60;
  const first = rampVelocity(max, -1, max, dt);
  assert.ok(first < 0 && first > -max / 2, `one frame after reversal: ${first} (not -${max}, not +${max})`);
  // And it never passes through a positive (old-direction) velocity.
  assert.ok(rampVelocity(first, -1, max, dt) < first);
});

test('hostile input degrades safely; dt<=0 holds; overspeed decays to max', () => {
  assert.ok(Math.abs(rampVelocity(NaN, 1, 260, 16) - (260 * 16) / 90) < 1e-9); // NaN current = rest, then ramps
  assert.equal(rampVelocity(100, 1, 260, 0), 100);
  assert.equal(rampVelocity(100, 1, 260, -5), 100);
  assert.equal(rampVelocity(100, 1, 0, 16), 0);
  assert.ok(rampVelocity(500, 1, 260, 16) < 500 && rampVelocity(500, 1, 260, 16) > 260 - 100);
  // Reversal: -50 drops to 0 at once, then ramps right for 16ms (no jump).
  assert.ok(Math.abs(rampVelocity(-50, 1, 260, 16) - (260 * 16) / 90) < 1e-9);
});

test('clampFrameMs caps slow frames, passes normal ones through', () => {
  assert.equal(clampFrameMs(16.7), 16.7);
  assert.equal(clampFrameMs(250), MAX_FRAME_MS);
  assert.equal(clampFrameMs(NaN), MAX_FRAME_MS);
  assert.equal(clampFrameMs(0), 0);
});

test('shipSpeedScale: same sqrt curve as speedScale, capped at 1.4', () => {
  assert.equal(shipSpeedScale(540), 1);
  assert.ok(Math.abs(shipSpeedScale(700) - Math.sqrt(700 / 540)) < 1e-9);
  assert.equal(shipSpeedScale(1080), 1.4); // sqrt(2)=1.414 already exceeds the cap
  assert.equal(shipSpeedScale(3440), 1.4); // sqrt(3440/540)=2.52 -> capped
  assert.equal(shipSpeedScale(2160), 1.4); // speedScale would give 2
  assert.equal(shipSpeedScale(0), 1);
  assert.equal(shipSpeedScale(-100), 1);
});

test('shipSpeedScale equals speedScale below the cap (phone width unchanged)', () => {
  for (const w of [320, 390, 540, 700]) {
    assert.equal(shipSpeedScale(w), speedScale(w), `width ${w}`);
  }
});
