// v6-M3c/M3d: fair bullet-wall gaps. The opening between bullet CENTRES
// must be at least 170 x shipSpeedScale(width) px on the bullets really
// fired, at every wall of a full crossing and every field width, and the
// slowest ship must be able to walk from one opening to the next in at
// most 85% of the wall interval. Pure modules only (no Phaser).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  GAP_MIN_PX, GAP_BULLET_WIDTH_PX, gapOpeningWidth, gapHalfWidthFor,
  clampGapCenter, gapWallForVolley, gapReachable, gapTravelTimeMs,
} from '../src/logic/gaps.js';
import { shipSpeedScale } from '../src/logic/shipMotion.js';
import { BOSS_DEFS, CONDUCTOR_WALLS_PER_CROSSING } from '../src/logic/bosses.js';
import { CONDUCTOR_FALLBACK_BPM } from '../src/logic/v5bosses.js';
import { SHIPS } from '../src/logic/ships.js';
import { SHIP_DRAW } from '../src/entities/shipTextures.js';
import {
  WEAVER_MIN_GAP_PX, WEAVER_EDGE_MARGIN, weaverGapWidth,
  weaverBulletCount, weaverGapCenter, weaverCurtainXs,
} from '../src/logic/v5enemies.js';

// The real hitbox width Player.js builds: round(drawn width x hitboxScale).
const hitboxWidth = (ship) =>
  Math.round(SHIP_DRAW[ship.id].width * ship.hitboxScale);

test('gap opening is 170 x shipSpeedScale(width) (170 phone, 238 wide)', () => {
  assert.equal(GAP_MIN_PX, 170);
  assert.equal(gapOpeningWidth(540), 170);
  assert.ok(Math.abs(gapOpeningWidth(3440) - 238) < 1e-9,
    `3440 opening ${gapOpeningWidth(3440)}`);
  assert.equal(gapHalfWidthFor(540), 85);
  assert.ok(Math.abs(gapHalfWidthFor(3440) - 119) < 1e-9);
  for (const w of [540, 900, 1440, 3440]) {
    assert.ok(Math.abs(gapOpeningWidth(w) - 170 * shipSpeedScale(w)) < 1e-9);
  }
});

test('clampGapCenter keeps the centre at least half the opening inside both ends', () => {
  assert.equal(clampGapCenter(0, 26, 514, 540), 26 + 85);
  assert.equal(clampGapCenter(9999, 26, 514, 540), 514 - 85);
  assert.equal(clampGapCenter(270, 26, 514, 540), 270); // inside: untouched
  assert.equal(clampGapCenter(0, 0, 100, 540), 50); // too narrow: midpoint
});

test('gapReachable uses (step - (opening - hitbox - 14)) / speed at 85% of the interval', () => {
  // Needed travel = 200 - (170 - 60 - 14) = 104 px at 100 px/s = 1040 ms.
  assert.equal(gapTravelTimeMs({ step: 200, opening: 170, hitbox: 60, speed: 100 }), 1040);
  assert.ok(gapReachable({ step: 200, opening: 170, hitbox: 60, speed: 100, intervalMs: 1300 }));
  assert.ok(!gapReachable({ step: 200, opening: 170, hitbox: 60, speed: 100, intervalMs: 1200 }));
  // Already inside the next opening: no travel needed.
  assert.equal(gapTravelTimeMs({ step: 50, opening: 170, hitbox: 60, speed: 100 }), 0);
  assert.ok(gapReachable({ step: 50, opening: 170, hitbox: 60, speed: 100, intervalMs: 10 }));
});

test('the widest hitbox is ANVIL (60 px), and every ship fits the minimum opening', () => {
  const widest = Math.max(...SHIPS.map(hitboxWidth));
  assert.equal(hitboxWidth(SHIPS.find((s) => s.id === 'anvil')), 60);
  assert.equal(widest, 60);
  for (const ship of SHIPS) {
    assert.ok(gapOpeningWidth(540) - GAP_BULLET_WIDTH_PX > hitboxWidth(ship),
      `${ship.id} hitbox ${hitboxWidth(ship)} must fit the 170 px opening`);
  }
});

// Every wall of one full ping-pong crossing, on a field whose walls span
// [x0, x1] = [26, width-26] (the entities' field.x+26 / field.right-26).
function checkWallAttack({ name, spacing, volleysPerSweep, intervalMs, width }) {
  const x0 = 26;
  const x1 = width - 26;
  const period = volleysPerSweep; // walls there and back
  const walls = [];
  for (let v = 0; v < period; v++) {
    const wall = gapWallForVolley({
      volleyIndex: v, x0, x1, spacing, volleysPerSweep, width,
    });
    walls.push(wall);
    const half = gapHalfWidthFor(width);
    assert.ok(wall.center >= x0 + half - 1e-9 && wall.center <= x1 - half + 1e-9,
      `${name} w=${width} v=${v}: centre ${wall.center} clamped inside`);
    assert.ok(wall.span.width >= gapOpeningWidth(width) - 1e-9,
      `${name} w=${width} v=${v}: opening ${wall.span.width} < ${gapOpeningWidth(width)}`);
    for (const x of wall.xs) {
      assert.ok(Math.abs(x - wall.center) >= half - 1e-9,
        `${name} w=${width} v=${v}: bullet ${x} within ${half} of centre`);
    }
    assert.ok(wall.xs.every((x, i, a) => i === 0 || x > a[i - 1]));
    assert.ok(wall.xs.every((x) => x >= x0 - 1e-9 && x <= x1 + 0.001),
      `${name} w=${width} v=${v}: bullet inside the wall`);
  }
  // Reachability for every ship from one opening to the next.
  let maxStep = 0;
  for (let v = 0; v < period; v++) {
    maxStep = Math.max(maxStep,
      Math.abs(walls[(v + 1) % period].center - walls[v].center));
  }
  const minOpening = Math.min(...walls.map((w) => w.span.width));
  for (const ship of SHIPS) {
    assert.ok(gapReachable({
      step: maxStep, opening: minOpening,
      hitbox: hitboxWidth(ship), speed: ship.speed * shipSpeedScale(width),
      intervalMs,
    }), `${name} w=${width}: ${ship.id} cannot cross step ${maxStep} ` +
      `with opening ${minOpening} in ${intervalMs} ms`);
  }
}

test('WARDEN sweep: every wall of a full crossing is fair at widths 540..3440', () => {
  const sweep = BOSS_DEFS.warden.attacks.sweep;
  assert.equal(sweep.volleysPerSweep, 8);
  assert.equal(sweep.gapHalfWidth, undefined, 'gap rule lives in gaps.js');
  for (let w = 540; w <= 3440; w += 20) {
    checkWallAttack({
      name: 'warden', spacing: sweep.spacing,
      volleysPerSweep: sweep.volleysPerSweep,
      intervalMs: sweep.intervalMs, width: w,
    });
  }
  checkWallAttack({
    name: 'warden', spacing: sweep.spacing,
    volleysPerSweep: sweep.volleysPerSweep,
    intervalMs: sweep.intervalMs, width: 3440,
  });
});

test('CONDUCTOR curtain: every wall of a full crossing is fair at widths 540..3440', () => {
  const curtain = BOSS_DEFS.conductor.attacks.curtain;
  assert.equal(CONDUCTOR_WALLS_PER_CROSSING, 8);
  assert.equal(curtain.wallsPerCrossing, CONDUCTOR_WALLS_PER_CROSSING);
  assert.equal(curtain.gapHalfWidth, undefined, 'gap rule lives in gaps.js');
  // Curtains land every other bar; the fallback tempo is the slowest the
  // grid is documented at (132 bpm -> a curtain every 2 bars, ~3.6 s).
  const intervalMs = 2 * 4 * (60000 / CONDUCTOR_FALLBACK_BPM);
  for (let w = 540; w <= 3440; w += 20) {
    checkWallAttack({
      name: 'conductor', spacing: curtain.spacing,
      volleysPerSweep: CONDUCTOR_WALLS_PER_CROSSING,
      intervalMs, width: w,
    });
  }
  checkWallAttack({
    name: 'conductor', spacing: curtain.spacing,
    volleysPerSweep: CONDUCTOR_WALLS_PER_CROSSING,
    intervalMs, width: 3440,
  });
});

test('WEAVER: the gap (separate from bullet count) fits the widest ship at 540..3440', () => {
  // Bullet count/spacing stay on WEAVER_MIN_GAP_PX (64); the gap is its
  // own scaled constant.
  assert.ok(weaverGapWidth(540) >= 130, `gap ${weaverGapWidth(540)}`);
  assert.ok(Math.abs(weaverGapWidth(3440) - 130 * shipSpeedScale(3440)) < 1e-9);
  const widest = Math.max(...SHIPS.map(hitboxWidth));
  for (let w = 540; w <= 3440; w += 20) {
    const gapWidth = weaverGapWidth(w);
    assert.ok(gapWidth - GAP_BULLET_WIDTH_PX >= widest,
      `w=${w}: gap ${gapWidth} minus bullet width must fit ${widest} px hitbox`);
    const count = weaverBulletCount(w, WEAVER_MIN_GAP_PX);
    const spacing = w / (count + 1);
    assert.ok(spacing >= WEAVER_MIN_GAP_PX - 1e-9,
      `w=${w}: spacing ${spacing} < ${WEAVER_MIN_GAP_PX}`);
    // Gap centres across the whole legal span (the seeded draw's range).
    for (const r of [0, 0.25, 0.5, 0.75, 1]) {
      const gap = weaverGapCenter(w, () => r, gapWidth);
      assert.ok(gap >= WEAVER_EDGE_MARGIN + gapWidth / 2 - 1e-9
        && gap <= w - WEAVER_EDGE_MARGIN - gapWidth / 2 + 1e-9,
        `w=${w} r=${r}: centre ${gap} outside the legal span`);
      const xs = weaverCurtainXs({
        fieldWidth: w, gapCenter: gap, count, minGap: gapWidth,
      });
      for (const x of xs) {
        assert.ok(Math.abs(x - gap) >= gapWidth / 2 - 1e-9,
          `w=${w} gap ${gap}: bullet ${x} inside the gap`);
      }
      const left = xs.filter((x) => x < gap).pop() ?? 0;
      const right = xs.find((x) => x > gap) ?? w;
      assert.ok(right - left >= gapWidth - 1e-9,
        `w=${w} gap ${gap}: opening ${right - left} < ${gapWidth}`);
      for (let i = 1; i < xs.length; i++) {
        assert.ok(xs[i] - xs[i - 1] >= WEAVER_MIN_GAP_PX - 1e-9,
          `w=${w} gap ${gap}: crowding at ${xs[i]}`);
      }
    }
  }
});
