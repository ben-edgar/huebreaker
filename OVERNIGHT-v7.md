# Overnight run 7: HUEBREAKER v7

You are running UNATTENDED overnight. Nobody can answer questions or approve
anything until morning. Make sensible decisions yourself, write the important
ones down in `PROGRESS.md`, and keep going. Follow `AGENTS.md` at all times:
it has the tech rules, the test tools, the definition of done, how to use
subagents, and the save rules ("Saves are sacred").

HUEBREAKER v6 is built and merged (Step 0 checks this). You are the only one
who writes the game's code tonight (see "Who writes the code" in `README.md`).
In this order:

1. Finish anything v6 left unfinished (M0).
2. Two features: race your best daily (M1), and gamepad support with remappable
   keys (M2).

Read the top of `PROGRESS.md`, `README.md` and `DESIGN.md` to learn what
exists, and build on what is there instead of redoing it. Hue matching stays
the core rule.

## Rules for every milestone tonight

- **Order matters.** The run may end before the list does. Finish, commit and
  push each milestone before starting the next, and never skip ahead. The stuck
  rule in `AGENTS.md` (3 failed attempts, then write it up and move on) is the
  only reason to leave a milestone unfinished.
- **Saves are sacred.** Follow `AGENTS.md` "Saves are sacred". No new save key
  tonight: `SAVE_KEY` and v6's backup key stay as they are.
  `tests/saveCompat.test.js` must load `save-v4.json`, `save-v5.json` and
  `save-v6.json` with nothing lost at every commit.
- **Every new save field works with v6's backup.** v6 (its milestone M5) writes
  a second copy of the save and merges it on load, because older versions drop
  fields they don't know. Everything new tonight (the ghost trace, the ghost
  toggle, the key bindings) needs a merge rule there: use the main key's value,
  and the backup's when the main key doesn't have the field. For the trace,
  keep the better one for today. Test it by loading a v7 save through a copy of
  v6's save code (take `src/logic/save.js` and what it imports from the
  `origin/main` commit you branched from, into a test fixture module) and
  checking that v7 then gets every new field back.
- **Test scope** (`AGENTS.md` definition of done, item 3): each milestone
  runs all unit tests plus the related e2e specs, generously chosen. Tonight's
  checkpoints (the orchestrator runs the full suite) are after M0, if it had any
  work, and after M1, and in Final QA; they replace "after every third
  milestone". Always give a full-suite bash call `"timeout": 3600`.
- **When `related-specs.mjs` prints `FULL SUITE RECOMMENDED`:** workers and
  reviewers run the specs it lists and stop there. You, the orchestrator, run
  the full suite once, when the milestone is reviewed and ready to commit. At a
  checkpoint that is the same single run, not a second one. Don't run other
  subagents during a full suite: the timing specs flake under load.
- **Big files:** don't split files that were over 500 lines before tonight. Put
  new rules in small new modules under `src/logic/`, and keep the edits in big
  files small.
- **Phones count as much as desktop.** Check every change at 390×844 as well
  as desktop and phone-landscape (844×390).
- **Every new sound** respects the MUSIC and SFX sliders and mute, and every
  new flash respects Reduced Flashing.
- **Original only**: our own names, looks, sounds and patterns (see `AGENTS.md`).
- Big milestones (M1, M2) get split into several worker tasks; each task still
  goes worker → reviewer → worker.

## Step 0: Branch and baseline

- `git fetch origin`, then check that v6 is merged:
  `git show origin/main:PROGRESS.md | grep -c "Morning summary (overnight-v6)"`
  must print 1 or more. If it prints 0, v6 isn't merged yet: change nothing, say
  so in your final message, and stop.
- Create the branch from the up-to-date main:
  `git switch --no-track -c overnight-v7 origin/main`. If `overnight-v7` already
  exists (a restarted run), `git switch overnight-v7` and carry on from the
  "where I am" line in `PROGRESS.md`.
- `git push -u origin overnight-v7`, then `git push` after every milestone
  commit. Never push to `main`.
- Run the full suite once as a baseline (`node --test tests/` and the full
  e2e suite, `"timeout": 3600`) and write the result in `PROGRESS.md`, so you
  know about any failure that was there before tonight.
- Check that `tests/fixtures/save-v6.json` exists and that
  `tests/saveCompat.test.js` loads it, along with v4 and v5. If v6 didn't get
  that far, make it now, before any code changes: a populated save exactly as
  this code writes it, with the test extended to load it. Commit: "v7 baseline:
  save-v6 fixture". From here on, never edit that fixture.

## Step 1: Design (do this yourself)

Add a "v7" section to `DESIGN.md` with the ghost trace format and its size
budget (M1), the default key and gamepad bindings (M2), and the backup merge
rule for each new save field. Numbers and text go in data tables in
`src/logic/`.

For the trace, keep in mind that since v6 the ship speeds up and slows down
over a few frames, and touch moves it directly. Key presses alone won't replay
to the same path at another frame rate, so record what the ghost needs to show
(ship position, hue and score, sampled at a fixed rate of game time).

Commit and push: "v7 design".

## Step 2: Milestones, in order

Each one uses worker → reviewer → worker, adds unit tests and `tests/e2e/`
specs, and its tests must pass (at the scope above) before the commit. Each
bug fix needs a unit test or e2e spec that fails before the fix and passes
after; update any existing check that asserted the buggy behavior.

### M0. Finish what v6 left

Read "Unfinished milestones" in the "Morning summary (overnight-v6)" in
`PROGRESS.md`. If it says "None", write that in `PROGRESS.md` and go to M1.
Otherwise finish each one it lists, in number order, before anything else. Their
full text is in `OVERNIGHT-v6.md`, along with that run's rules on tests and gaps,
which still apply to them. Build on the code that is already there, and commit
each one on its own ("v7-M0: finish v6-M6", for example). Ignore that file's
branch, checkpoint, summary and PR steps.

If one was left as blocked, read why first and try a different approach; the
stuck rule applies again. Checkpoint after this milestone, if it had any work:
full suite.

### M1. Race your best daily

The daily run is the same for everyone each day. Record the player's input
trace for their best daily run of the day (the daily seed is fixed), and on a
replay of that day's daily show a translucent ghost ship flying the recorded
run, with a small "GHOST +1,240" score difference in the HUD. The ghost never
collides or scores. Store only today's best trace, keep it small (measure it
and set a budget in DESIGN), and drop old traces. A Settings toggle "DAILY
GHOST ON/OFF". It rides the save with per-field defaults and is covered by
v6's save backup (see the save rule above). Unit-test that recording and
replaying a trace is deterministic; e2e: play a short daily, replay it, see the
ghost move. Checkpoint after this milestone: full suite.

### M2. Gamepad support and remappable keys

- Standard gamepads work everywhere: left stick or d-pad moves, A fires
  (hold), X flips hue, B or Y uses the ability, Start pauses, and every menu
  (Codex and the paged Hangar/Ship Select included) is navigable with the
  d-pad and A/B, with the focused button obvious. Use Phaser's gamepad plugin;
  check it in `docs/phaser-3.90.0.d.ts`.
- A CONTROLS screen in Settings to remap keyboard keys (move, fire, hue flip,
  ability, pause), saved, with a reset to defaults; no two actions on one key.
  Pause-menu keys must still never count as a tutorial skip (v5-M1b).
- How to Play and the tutorial show the player's actual bindings (keyboard or
  gamepad, whichever was used last).
- e2e: drive a gamepad through a stubbed `navigator.getGamepads`, and remap a
  key and use it in a run.

## Final QA (before the summary)

- Run the full suite (`"timeout": 3600`) and fix what fails. If a timing spec
  fails, rerun it alone, and if it is a real timing assumption in the spec (not
  the game), make the wait robust.
- Play the whole loop with specs on desktop, phone and phone-landscape:
  the tutorial, a late wave, a daily with its ghost, a gamepad run from the
  Title to Game Over and back, a remapped key, the CONTROLS screen, the codex,
  and lift-to-flip on touch (v6), which must work as before. Screenshot every
  screen at all three sizes, look at each one, and fix what's wrong.
- Saves: v4, v5 and v6 saves load with nothing lost, and the test that runs a v7
  save through v6's code passes. Generate a populated
  `tests/fixtures/save-v7.json` from tonight's code and extend the compat test
  to load it too.
- Update `README.md` (controls, gamepad, ghost, URL options).

## Pacing a long run

- Hand reading, coding and screenshot-checking to subagents. They run the same
  model as you. Ask every subagent for a report under 250 words: what changed,
  the checks run and their result lines, anything left. Don't paste logs into
  your own context: read `tail` and `grep` of the log files.
- Give each subagent one narrow task with the file and function names it needs,
  so it doesn't spend its time searching.
- When two tasks touch different files, run them together, within the limits in
  `AGENTS.md`.
- `PROGRESS.md` is your memory. If your context gets compacted, reread this
  file, `AGENTS.md` and `PROGRESS.md` first. Keep a short "where I am" line at
  the top of `PROGRESS.md` updated after every milestone.
- Report test results as they are. "All passing" means you just ran the whole
  suite and it passed; say which scope you ran (related specs or full suite).
- Never stop early. If something is blocked, follow the stuck rule and move on.

## When you're done

You're done when M0 to M2 are each finished or written up as blocked, and Final
QA has run. Put a "Morning summary (overnight-v7)" at the top of `PROGRESS.md`:
what got built, what to try first (a daily with its ghost, a gamepad, a remapped
key), what's still rough, anything blocked, and 3 next ideas. Under the heading
"Unfinished milestones", list by number every milestone that isn't fully done
and what's missing, or write "None". Commit and push. Then open ONE pull
request, and stop:

1. Write the PR description to `shots/pr-body.md`: a short summary, the
   milestones with one line each, how it was tested (the real suite counts you
   just ran), and what's still rough.
2. `gh pr create --base main --head overnight-v7 --title "HUEBREAKER v7: <a few
   words>" --body-file shots/pr-body.md`
3. Write the PR's URL at the end of the morning summary, commit and push.

Never merge the PR or do anything else on GitHub. If `gh pr create` fails or
is blocked, note it in the summary and stop; don't retry it another way. Don't
start new features after the summary.
