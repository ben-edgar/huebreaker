import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { shiftTimestamps } from '../src/logic/pause.js';
import { BOSS_PAUSE_KEYS, bossPauseTargets } from '../src/logic/bossClocks.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

// Every boss kind's live clock state, built the way Boss.spawn / the
// boss*.js builders arm it. Values 10000 everywhere a real fight would
// hold a loop-clock stamp; a 30000 ms pause must move every one of them.
function fakeBoss(kind) {
  const boss = {
    enterStartAt: 10000, fightStartAt: 11000,
    volleyQueue: [{ nextAt: 10000 }],
    columnEvent: { at: 10000 },
    shuttleEvent: { at: 10000 },
    sweepLanes: [{ at: 10000, clearAt: 12000 }],
    threads: [
      { regrowAt: 10000, reweaveAt: 11000 },
      { regrowAt: null, reweaveAt: 10000 },
    ],
  };
  for (const key of BOSS_PAUSE_KEYS) {
    if (!(key in boss)) boss[key] = 10000;
  }
  // Kinds arm only their own clocks; the rest stay null in a real fight.
  const armed = {
    twinGate: ['nextVolleyLeftAt', 'nextVolleyRightAt', 'nextRadialAt'],
    warden: ['nextSweepAt', 'nextColumnsAt', 'shieldCycleAt', 'exposureEndsAt'],
    hiveQueen: ['nextSplitAt', 'nextSpreadAt', 'nextSwapAt'],
    eclipse: ['nextDuelAt', 'nextBurstAt', 'nextPulseAt', 'nextSwapAt', 'flipAt'],
    loom: ['nextPulseAt', 'nextShuttleAt', 'nextRadialAt', 'lastLoomTime'],
    mirror: ['nextFanAt', 'nextRadialAt', 'shieldCycleAt'],
    coil: ['nextFanAt', 'nextSpitAt', 'lastCoilTime'],
    conductor: ['hueStepAt'],
  }[kind];
  for (const key of BOSS_PAUSE_KEYS) {
    if (!['enterStartAt', 'fightStartAt'].includes(key) && !armed.includes(key)) {
      boss[key] = null;
    }
  }
  if (kind !== 'eclipse') boss.flipAt = -Infinity;
  return boss;
}

test('bossPauseTargets shifts every clock of every boss kind over a pause', () => {
  const kinds = ['twinGate', 'warden', 'hiveQueen', 'eclipse', 'loom',
    'mirror', 'coil', 'conductor'];
  for (const kind of kinds) {
    const boss = fakeBoss(kind);
    shiftTimestamps(bossPauseTargets(boss), 30000);
    assert.equal(boss.enterStartAt, 40000, `${kind}: enterStartAt`);
    assert.equal(boss.fightStartAt, 41000, `${kind}: fightStartAt`);
    assert.equal(boss.volleyQueue[0].nextAt, 40000, `${kind}: volleyQueue`);
    assert.equal(boss.columnEvent.at, 40000, `${kind}: columnEvent.at`);
    assert.equal(boss.shuttleEvent.at, 40000, `${kind}: shuttleEvent.at`);
    assert.equal(boss.sweepLanes[0].at, 40000, `${kind}: sweepLanes.at`);
    assert.equal(boss.sweepLanes[0].clearAt, 42000, `${kind}: sweepLanes.clearAt`);
    assert.equal(boss.threads[0].regrowAt, 40000, `${kind}: threads.regrowAt`);
    assert.equal(boss.threads[0].reweaveAt, 41000, `${kind}: threads.reweaveAt`);
    assert.equal(boss.threads[1].regrowAt, null, `${kind}: null thread clock stays null`);
    assert.equal(boss.threads[1].reweaveAt, 40000, `${kind}: threads.reweaveAt[1]`);
    for (const key of BOSS_PAUSE_KEYS) {
      if (key === 'enterStartAt' || key === 'fightStartAt') continue;
      if (key === 'flipAt' && kind !== 'eclipse') {
        assert.equal(boss.flipAt, -Infinity, `${kind}: flipAt -Infinity stays`);
      } else if (typeof boss[key] === 'number') {
        assert.equal(boss[key], 40000, `${kind}: ${key} shifted`);
      }
    }
  }
});

test('bossPauseTargets tolerates a boss with no nested state yet', () => {
  const boss = { nextFanAt: 1000 };
  shiftTimestamps(bossPauseTargets(boss), 500);
  assert.equal(boss.nextFanAt, 1500);
  assert.equal(bossPauseTargets(null).length, 0);
  assert.equal(bossPauseTargets(undefined).length, 0);
});

// Source walk: every timestamp a boss*.js / Boss.js writes must be in the
// pause list (scalar) or a known nested clock — a new boss that arms a new
// *At stamp fails here instead of bursting shots after a pause.
test('every *At / *Time stamp written by boss code is pause-shifted', () => {
  const files = [
    join(ROOT, 'src/entities/Boss.js'),
    ...readdirSync(join(ROOT, 'src/entities'))
      .filter((f) => /^boss[A-Z].*\.js$/.test(f))
      .map((f) => join(ROOT, 'src/entities', f)),
  ];
  assert.ok(files.length >= 6, 'boss entity files found');
  const scalar = new Set(BOSS_PAUSE_KEYS);
  const nested = new Set(['nextAt', 'at', 'clearAt', 'regrowAt', 'reweaveAt']);
  const found = new Set();
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\b(?:boss|this|th)\.([A-Za-z]+(?:At|Time|Until))\s*=/g)) {
      found.add(m[1]);
    }
    for (const m of src.matchAll(/\b([A-Za-z]+(?:At|Until))\s*:/g)) {
      found.add(m[1]);
    }
  }
  for (const key of found) {
    assert.ok(scalar.has(key) || nested.has(key),
      `${key} is written by boss code but not in BOSS_PAUSE_KEYS / nested pause clocks`);
  }
  // The named v5 clocks from the M6 report must all be present.
  for (const key of ['nextFanAt', 'nextSpitAt', 'nextDuelAt', 'nextBurstAt',
    'nextPulseAt', 'nextShuttleAt', 'nextRadialAt', 'nextSwapAt',
    'shieldCycleAt', 'flipAt', 'hueStepAt', 'lastCoilTime', 'lastLoomTime']) {
    assert.ok(scalar.has(key), `BOSS_PAUSE_KEYS should list ${key}`);
  }
});

test('timeBookkeeping shifts the boss fight clock and the boss clocks', () => {
  const src = readFileSync(join(ROOT, 'src/scenes/game/pause.js'), 'utf8');
  const fn = src.slice(src.indexOf('export function timeBookkeeping'));
  assert.match(fn, /'bossFightStartMs'/,
    'timeBookkeeping should list bossFightStartMs (boss best times)');
  assert.match(fn, /bossPauseTargets\(/,
    'timeBookkeeping should shift bosses through bossPauseTargets');
  // The shift itself: a 30 s pause during a boss must not inflate the
  // recorded best time (the stamp rides forward with the loop clock).
  const scene = { bossFightStartMs: 10000 };
  shiftTimestamps([{ obj: scene, keys: ['bossFightStartMs'] }], 30000);
  assert.equal(scene.bossFightStartMs, 40000);
  const fresh = { bossFightStartMs: null };
  shiftTimestamps([{ obj: fresh, keys: ['bossFightStartMs'] }], 30000);
  assert.equal(fresh.bossFightStartMs, null);
});
