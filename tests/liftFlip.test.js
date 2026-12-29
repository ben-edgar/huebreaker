// v6-M2 lift-to-flip decision (src/logic/liftFlip.js): pure gate for
// "lifting the steering finger flips hue". The scene-side wiring lives in
// src/ui/touchControls.js + src/scenes/game/input.js; this pins every
// lift-only rule in isolation.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { shouldFlipOnLift } from '../src/logic/liftFlip.js';
import {
  TUTORIAL_HINTS, hueHintText, HUE_HINT_MIN_DISPLAY_MS,
  createTutorialState, beginTutorial, tutorialGateMet, tutorialAdvance,
} from '../src/logic/tutorial.js';
import { HUE_MAGENTA, HUE_CYAN } from '../src/logic/hues.js';
import { TOUCH_CONTROLS, howToControls } from '../src/logic/howto.js';

const clean = {
  isSteeringPointer: true,
  wasCanceled: false,
  gamePaused: false,
  upgradeScreen: false,
  playerDead: false,
  respawnSince: null,
  waveCardStart: null,
  stoppingAt: null,
};

test('shouldFlipOnLift: a plain steering lift flips', () => {
  assert.equal(shouldFlipOnLift(clean), true);
});

test('shouldFlipOnLift: not the steering pointer (second finger / button) never flips', () => {
  assert.equal(shouldFlipOnLift({ ...clean, isSteeringPointer: false }), false);
  assert.equal(shouldFlipOnLift({ ...clean, isSteeringPointer: undefined }), false);
});

test('shouldFlipOnLift: a cancelled touch stops steering but does not flip', () => {
  assert.equal(shouldFlipOnLift({ ...clean, wasCanceled: true }), false);
  assert.equal(shouldFlipOnLift({ ...clean, wasCanceled: false }), true);
});

test('shouldFlipOnLift: paused, cards up, or dead never flip', () => {
  assert.equal(shouldFlipOnLift({ ...clean, gamePaused: true }), false);
  assert.equal(shouldFlipOnLift({ ...clean, upgradeScreen: { cards: [] } }), false);
  assert.equal(shouldFlipOnLift({ ...clean, playerDead: true }), false);
});

test('shouldFlipOnLift: lift-only blocks — respawn gap, WAVE intro, run over', () => {
  // These three are checked ONLY for lifts (the ◆ button ignores them),
  // so they are pinned here, not in the flip-button path.
  assert.equal(shouldFlipOnLift({ ...clean, respawnSince: 1234 }), false);
  assert.equal(shouldFlipOnLift({ ...clean, waveCardStart: 1234 }), false);
  assert.equal(shouldFlipOnLift({ ...clean, stoppingAt: 1234 }), false);
  // ... and a null value for each (the normal play state) flips again.
  assert.equal(shouldFlipOnLift({ ...clean, respawnSince: 0 }), false);
});

test('shouldFlipOnLift: hostile / missing context never flips', () => {
  assert.equal(shouldFlipOnLift(null), false);
  assert.equal(shouldFlipOnLift(undefined), false);
  assert.equal(shouldFlipOnLift({}), false);
});

test('v6-M2 text: touch How-to line is exactly LIFT FINGER / TAP ◆  FLIP HUE', () => {
  assert.ok(TOUCH_CONTROLS.includes('LIFT FINGER / TAP ◆  FLIP HUE'),
    'two spaces between ◆ and FLIP, aligned with the other lines');
  assert.ok(howToControls(true).includes('LIFT FINGER / TAP ◆  FLIP HUE'));
  assert.ok(!TOUCH_CONTROLS.includes('TAP ◆                FLIP HUE'),
    'the old tap-only line is gone');
});

test('v6-M2 text: hue hint is touch-specific and at most 40 chars', () => {
  assert.equal(hueHintText(true), 'MATCH THE HUE! LIFT TO FLIP');
  assert.ok(hueHintText(true).length <= 40);
  assert.equal(hueHintText(false), 'MATCH THE HUE! X / TAP THE HUE CHIP');
  assert.equal(TUTORIAL_HINTS[2].id, 'hue');
});

test('v6-M2 tutorial: hue hint needs ~1s on screen before a flip completes it', () => {
  assert.equal(HUE_HINT_MIN_DISPLAY_MS, 1000);
  const state = createTutorialState();
  beginTutorial(state, { x: 200, shotsFired: 0, hue: HUE_MAGENTA }, 0);
  assert.equal(tutorialAdvance(state, { x: 450, shotsFired: 0, hue: HUE_MAGENTA }, 100), 1);
  assert.equal(tutorialAdvance(state, { x: 450, shotsFired: 1, hue: HUE_MAGENTA }, 200), 2);
  // Hint 3 armed at t=200: a flip at t=500 (300 ms shown) does NOT complete it.
  assert.equal(tutorialGateMet(state, { x: 450, shotsFired: 1, hue: HUE_CYAN }, 500), false);
  assert.equal(tutorialAdvance(state, { x: 450, shotsFired: 1, hue: HUE_CYAN }, 500), null);
  assert.equal(state.hintIndex, 2);
  // At/after 1 s on screen the same (persisting) flip completes it.
  assert.equal(tutorialGateMet(state, { x: 450, shotsFired: 1, hue: HUE_CYAN }, 1199), false);
  assert.equal(tutorialGateMet(state, { x: 450, shotsFired: 1, hue: HUE_CYAN }, 1200), true);
  assert.equal(tutorialAdvance(state, { x: 450, shotsFired: 1, hue: HUE_CYAN }, 1200), 3);
});

test('v6-M2 tutorial: without a clock the hue gate keeps the legacy behaviour', () => {
  const state = createTutorialState();
  beginTutorial(state, { x: 200, shotsFired: 0, hue: HUE_MAGENTA });
  state.hintIndex = 2;
  assert.equal(tutorialGateMet(state, { x: 0, shotsFired: 99, hue: HUE_CYAN }), true);
});
