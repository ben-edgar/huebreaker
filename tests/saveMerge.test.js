// v6-M5: save backup + merge (src/logic/saveMerge.js + save.js wiring).
// The rules come from OVERNIGHT-v6 M5: unions, per-id max/min, starter
// equipped restore, main-wins currency/settings, backup rescues a missing
// main, unknown fields survive a load+save cycle on disk, and the v4-wipe
// reproduction (v4's code, extracted from git acb0d6e, strips a v5 save;
// the backup merge restores it).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  loadSave, saveGame, SAVE_KEY, BACKUP_KEY, SAVE_VERSION, defaultSave,
} from '../src/logic/save.js';
import { mergeSaves, mergeUnknownIntoBackup } from '../src/logic/saveMerge.js';
import { loadSave as loadSaveV4, saveGame as saveGameV4, SAVE_KEY as V4_SAVE_KEY }
  from './fixtures/v4/save.js';

function mockStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    _map: map,
  };
}

const V5 = JSON.parse(readFileSync(
  new URL('./fixtures/save-v5.json', import.meta.url), 'utf8'));

// --- mergeSaves: unions / max / min -----------------------------------------

test('mergeSaves unions the owned/met lists and completed missions', () => {
  const merged = mergeSaves(
    { unlockedShips: ['whisper', 'wasp'], ownedCosmetics: ['color.neon'],
      metEnemies: ['diver'], metBosses: ['warden'], metModifiers: ['shardRush'],
      missions: { active: ['wave5'], progress: {}, completed: ['runs3'] } },
    { unlockedShips: ['whisper', 'lancet'], ownedCosmetics: ['trail.plasma'],
      metEnemies: ['binary'], metBosses: ['eclipse'], metModifiers: ['ironRain'],
      missions: { active: ['chain10'], progress: {}, completed: ['wave5'] } });
  assert.deepEqual(merged.unlockedShips, ['whisper', 'wasp', 'lancet']);
  assert.deepEqual(merged.ownedCosmetics, ['color.neon', 'trail.plasma']);
  assert.deepEqual(merged.metEnemies, ['diver', 'binary']);
  assert.deepEqual(merged.metBosses, ['warden', 'eclipse']);
  assert.deepEqual(merged.metModifiers, ['shardRush', 'ironRain']);
  assert.deepEqual(merged.missions.completed, ['runs3', 'wave5']);
  assert.deepEqual(merged.missions.active, ['wave5', 'chain10']);
});

test('mergeSaves takes per-id maxima for kills, perm, stats and other counters', () => {
  const merged = mergeSaves(
    { kills: { diver: 10, tank: 2 }, perm: { hull: 1, precision: 3 },
      stats: { runs: 5, bestWave: 9, bosses: { warden: 3 }, ships: { wasp: 4 } } },
    { kills: { diver: 4, tank: 7 }, perm: { hull: 2, precision: 1 },
      stats: { runs: 9, bestWave: 6, bosses: { warden: 1, eclipse: 5 },
               ships: { wasp: 2, lancet: 3 } } });
  assert.deepEqual(merged.kills, { diver: 10, tank: 7 });
  assert.deepEqual(merged.perm, { hull: 2, precision: 3 });
  assert.equal(merged.stats.runs, 9);
  assert.equal(merged.stats.bestWave, 9);
  assert.deepEqual(merged.stats.bosses, { warden: 3, eclipse: 5 });
  assert.deepEqual(merged.stats.ships, { wasp: 4, lancet: 3 });
});

test('mergeSaves takes per-id minima for bossBestTimes', () => {
  const merged = mergeSaves(
    { bossBestTimes: { warden: 51.2, eclipse: 47.5 } },
    { bossBestTimes: { warden: 44.0, hiveQueen: 63.9 } });
  assert.deepEqual(merged.bossBestTimes,
    { warden: 44.0, eclipse: 47.5, hiveQueen: 63.9 });
});

test('mergeSaves: shards, highScore and settings come from main; missing settings keys from backup', () => {
  const merged = mergeSaves(
    { shards: 200, highScore: 9000,
      settings: { volume: 0.3, musicVolume: 0.5 } },
    { shards: 1140, highScore: 61230,
      settings: { volume: 0.9, musicVolume: 0.9, vibration: false, ghostKey: 42 } });
  assert.equal(merged.shards, 200);
  assert.equal(merged.highScore, 9000);
  assert.deepEqual(merged.settings,
    { volume: 0.3, musicVolume: 0.5, vibration: false, ghostKey: 42 });
});

test('mergeSaves: starter equippedShip restores the backup choice when still unlocked', () => {
  const merged = mergeSaves(
    { equippedShip: 'whisper', unlockedShips: ['whisper'] },
    { equippedShip: 'lancet', unlockedShips: ['whisper', 'lancet'] });
  assert.equal(merged.equippedShip, 'lancet');
  // A real main choice is never overridden.
  const kept = mergeSaves(
    { equippedShip: 'wasp', unlockedShips: ['whisper', 'wasp'] },
    { equippedShip: 'lancet', unlockedShips: ['whisper', 'lancet'] });
  assert.equal(kept.equippedShip, 'wasp');
  // Backup ship not in the union: stay with the starter.
  const lost = mergeSaves(
    { equippedShip: 'whisper', unlockedShips: ['whisper'] },
    { equippedShip: 'halo' });
  assert.equal(lost.equippedShip, 'whisper');
});

test('mergeSaves: missing/corrupt backup ignored; good backup rescues missing main; both bad → null', () => {
  const main = { version: SAVE_VERSION, shards: 5 };
  assert.deepEqual(mergeSaves(main, null), { ...main, equippedShip: 'whisper', unlockedShips: [],
    ownedCosmetics: [], equippedCosmetics: {}, settings: {}, metEnemies: [],
    metBosses: [], metModifiers: [], kills: {}, bossBestTimes: {},
    stats: {}, missions: { active: [], progress: {}, completed: [] },
    dailyBests: {}, perm: {} });
  const rescued = mergeSaves(null, { version: SAVE_VERSION, shards: 77 });
  assert.equal(rescued.shards, 77);
  assert.equal(mergeSaves(null, null), null);
  assert.equal(mergeSaves('junk', [1, 2]), null);
  assert.equal(mergeSaves(undefined, 42), null);
});

test('mergeSaves never throws on hostile shapes and ignores hostile entries', () => {
  const merged = mergeSaves(
    { unlockedShips: 'wasp', kills: { diver: 'lots', tank: 3 },
      bossBestTimes: { warden: NaN }, stats: 'nope', settings: 7,
      missions: null, shards: 'many' },
    { unlockedShips: ['lancet'], kills: { diver: 6 },
      bossBestTimes: { warden: 40 }, stats: { runs: 2 },
      settings: { volume: 0.4 }, missions: { completed: ['wave5'] },
      shards: 99 });
  assert.deepEqual(merged.unlockedShips, ['lancet']);
  assert.deepEqual(merged.kills, { diver: 6, tank: 3 });
  assert.deepEqual(merged.bossBestTimes, { warden: 40 });
  assert.deepEqual(merged.stats, { runs: 2 });
  assert.deepEqual(merged.settings, { volume: 0.4 });
  assert.equal(merged.shards, 99); // main hostile → backup's
  assert.deepEqual(merged.missions.completed, ['wave5']);
});

// --- mergeUnknownIntoBackup ---------------------------------------------------

test('mergeUnknownIntoBackup preserves unknown top-level, settings, ship and perm ids; current wins on known', () => {
  const current = { ...defaultSave(), shards: 10, perm: { ...defaultSave().perm, hull: 2 } };
  const existing = {
    version: SAVE_VERSION, shards: 999, futureField: { ghostTrace: 1 },
    settings: { volume: 0.8, futureSetting: 'yes' },
    unlockedShips: ['whisper', 'ghost-ship'],
    perm: { hull: 0, futureTrack: 3 },
  };
  const next = mergeUnknownIntoBackup(current, existing);
  assert.deepEqual(next.futureField, { ghostTrace: 1 });
  assert.equal(next.settings.futureSetting, 'yes');
  assert.equal(next.settings.volume, current.settings.volume);
  assert.ok(next.unlockedShips.includes('ghost-ship'));
  assert.equal(next.perm.futureTrack, 3);
  assert.equal(next.perm.hull, 2); // current wins on a known track
  assert.equal(next.shards, 10);   // current wins on a known field
});

test('mergeUnknownIntoBackup preserves unknown ids in maps and lists; null existing → stamped copy', () => {
  const current = defaultSave();
  const next = mergeUnknownIntoBackup(current, {
    version: SAVE_VERSION,
    kills: { diver: 1, futureEnemy: 9 },
    bossBestTimes: { futureBoss: 12.5 },
    stats: { bosses: { futureBoss: 2 }, ships: { futureShip: 4 } },
    metEnemies: ['ghost-enemy'], ownedCosmetics: ['future.cosmetic'],
    missions: { completed: ['future-mission'], progress: { 'future-mission': 0.5 } },
  });
  assert.equal(next.kills.futureEnemy, 9);
  assert.equal(next.bossBestTimes.futureBoss, 12.5);
  assert.equal(next.stats.bosses.futureBoss, 2);
  assert.equal(next.stats.ships.futureShip, 4);
  assert.ok(next.metEnemies.includes('ghost-enemy'));
  assert.ok(next.ownedCosmetics.includes('future.cosmetic'));
  assert.ok(next.missions.completed.includes('future-mission'));
  assert.equal(next.missions.progress['future-mission'], 0.5);
  const fresh = mergeUnknownIntoBackup(current, null);
  assert.equal(fresh.version, SAVE_VERSION);
  assert.deepEqual(fresh, { ...current });
  assert.equal(mergeUnknownIntoBackup(current, 'corrupt{').version, SAVE_VERSION);
});

test('saveGame writes the backup key and refuses a newer-version backup', () => {
  const storage = mockStorage();
  assert.equal(saveGame(storage, { ...defaultSave(), shards: 42 }), true);
  assert.equal(JSON.parse(storage.getItem(BACKUP_KEY)).shards, 42);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).shards, 42);
  // Newer-version backup: main still written, backup untouched.
  const storage2 = mockStorage({
    [BACKUP_KEY]: JSON.stringify({ version: 99, shards: 50000 }),
  });
  assert.equal(saveGame(storage2, { ...defaultSave(), shards: 7 }), true);
  assert.equal(JSON.parse(storage2.getItem(SAVE_KEY)).shards, 7);
  assert.equal(JSON.parse(storage2.getItem(BACKUP_KEY)).version, 99);
});

test('unknown-preservation: v6 load+save cycle keeps unknowns in the backup on disk', () => {
  const mainSave = { ...defaultSave(), shards: 321, highScore: 1234 };
  const backup = {
    ...JSON.parse(JSON.stringify(mainSave)),
    futureField: 'from-v7',
    settings: { ...mainSave.settings, futureSetting: true },
    unlockedShips: [...mainSave.unlockedShips, 'ghost-ship'],
    perm: { ...mainSave.perm, futureTrack: 2 },
  };
  const storage = mockStorage({
    [SAVE_KEY]: JSON.stringify(mainSave),
    [BACKUP_KEY]: JSON.stringify(backup),
  });
  const loaded = loadSave(storage);
  // The returned save is sanitised: unknowns are not in it (documented).
  assert.equal(loaded.shards, 321);
  assert.ok(!loaded.unlockedShips.includes('ghost-ship'));
  assert.equal(loaded.perm.futureTrack, undefined);
  assert.equal(loaded.settings.futureSetting, undefined);
  assert.equal(saveGame(storage, loaded), true);
  const after = JSON.parse(storage.getItem(BACKUP_KEY));
  assert.equal(after.futureField, 'from-v7');
  assert.equal(after.settings.futureSetting, true);
  assert.ok(after.unlockedShips.includes('ghost-ship'));
  assert.equal(after.perm.futureTrack, 2);
});

test('loadSave: corrupt main with a good backup loads the backup; corrupt backup ignored', () => {
  const rescued = loadSave(mockStorage({
    [SAVE_KEY]: '{{{corrupt',
    [BACKUP_KEY]: JSON.stringify({ ...V5, shards: 55 }),
  }));
  assert.equal(rescued.shards, 55);
  assert.ok(rescued.unlockedShips.includes('halo'));
  const ignored = loadSave(mockStorage({
    [SAVE_KEY]: JSON.stringify({ ...V5, shards: 66 }),
    [BACKUP_KEY]: '{{{corrupt',
  }));
  assert.equal(ignored.shards, 66);
});

// --- v4-wipe reproduction -------------------------------------------------------

test('v4-wipe reproduction: v4 re-save strips v5 fields; backup merge restores them', () => {
  const storage = mockStorage({
    [V4_SAVE_KEY]: JSON.stringify(V5),
    [BACKUP_KEY]: JSON.stringify(V5), // written by the current version
  });
  // The v4 session: load (only reads SAVE_KEY) and save a changed shards
  // count, exactly like finishing a run / buying something in v4.
  const v4Loaded = loadSaveV4(storage);
  assert.ok(!v4Loaded.unlockedShips.includes('lancet'), 'v4 load already drops LANCET');
  assert.equal(v4Loaded.equippedShip, 'whisper');
  assert.equal(saveGameV4(storage, { ...v4Loaded, shards: v4Loaded.shards + 10 }), true);
  const wipedMain = JSON.parse(storage.getItem(V4_SAVE_KEY));
  // The wipe, proved: new ships gone, codex fields gone, new stats zeroed.
  for (const id of ['lancet', 'moth', 'anvil', 'echo', 'halo']) {
    assert.ok(!wipedMain.unlockedShips.includes(id), `wiped main lost ${id}`);
  }
  assert.equal(wipedMain.equippedShip, 'whisper');
  assert.equal('metBosses' in wipedMain, false);
  assert.equal('kills' in wipedMain, false);
  assert.equal(wipedMain.stats.bosses.eclipse, undefined);
  assert.equal(wipedMain.stats.ships.halo, undefined);
  // v4 did not touch the backup key.
  assert.equal(JSON.parse(storage.getItem(BACKUP_KEY)).unlockedShips.length,
    V5.unlockedShips.length);

  // The current version's load merges main + backup and restores everything.
  const restored = loadSave(storage);
  for (const id of ['lancet', 'moth', 'anvil', 'echo', 'halo']) {
    assert.ok(restored.unlockedShips.includes(id), `restored ship ${id}`);
  }
  assert.equal(restored.equippedShip, V5.equippedShip);
  for (const id of ['binary', 'bastion', 'lancer', 'weaver']) {
    assert.ok(restored.metEnemies.includes(id), `restored met enemy ${id}`);
  }
  assert.deepEqual([...restored.metBosses].sort(), [...V5.metBosses].sort());
  assert.deepEqual([...restored.metModifiers].sort(), [...V5.metModifiers].sort());
  for (const [id, time] of Object.entries(V5.bossBestTimes)) {
    assert.ok(restored.bossBestTimes[id] <= time && restored.bossBestTimes[id] > 0,
      `restored bossBestTime ${id}`);
  }
  for (const [id, n] of Object.entries(V5.kills)) {
    assert.ok(restored.kills[id] >= n, `restored kills ${id}`);
  }
  for (const [id, n] of Object.entries(V5.stats.bosses)) {
    assert.ok(restored.stats.bosses[id] >= n, `restored stats.bosses ${id}`);
  }
  for (const [id, n] of Object.entries(V5.stats.ships)) {
    assert.ok(restored.stats.ships[id] >= n, `restored stats.ships ${id}`);
  }
  // Currency comes from MAIN (the v4 session's +10), not the backup.
  assert.equal(restored.shards, V5.shards + 10);
  assert.equal(restored.highScore, V5.highScore);
});
