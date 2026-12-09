# Blockfront 2: working notes for Claude

Blockfront 2 is Henry's higher-quality rebuild of the family war game Blockfront. It is a separate game from
Blockfront 1 (repo `henryonpoint/BlockFront`), which carries on in its own chat. Do not mix the two.

## Standing rules

- Never use em dashes or double dashes, in replies or in anything written. Plain language, direct and honest answers.
- Ask one question at a time.
- If the person says they are Leo (Henry's son), adapt to Leo and do not bring up Henry's work.
- Do not ask for or accept passwords or tokens in chat.
- Creating organisations or repos, or buying domains, is Henry's call. Ask first.
- No Nazi symbols (the straight black cross is fine). Families (women and children) must never be harmable. Club
  guests and other civilians are scenery only. In this game only `S.chars` and `S.planes` can take damage.
- No movie or brand IP. No NASA logo or name. Designs stay original, or come from Blockfront 1.
- Commit as Henry `<henry@consultonpoint.com>`.
- Say plainly what was tested and what was not. Do not claim a look was checked unless it was seen on screen.

## What it is

- ES modules, three.js 0.170.0 loaded through an import map from cdn.jsdelivr.net. No build step: open `index.html`
  from a web server.
- One island, Giza, with two battles picked on the start menu:
  - **Giza 2560 BC:** bow, knife, scythe.
  - **Giza 1942:** each side's rifle and submachine gun (M1 Garand and Thompson for Blue, StG 44 and MP 40 for Red),
    knife, right mouse to aim down the sights, R to reload. Two fighters a side fly themselves. F at your own camp
    takes a fighter up; F again returns you to camp.
- Five control points (A Tombs, B Pyramid top, C Quarry, D Harbour, E Town), Blue and Red camps, 8 to 30 soldiers a
  side, solo only.
- Published as a private Claude artifact titled "Blockfront 2: Giza"
  (slug `58e96364-b1c9-45e8-b1bf-58de185cf38d`). This repo's first commit is byte for byte the artifact's
  version `1796744500-75bb`.

## Files

| File | Job |
| --- | --- |
| `index.html` | Page, menu, HUD markup, import map, quality setting (`window.__bf2q`). |
| `src/gizaworld.js` | The Giza world and its renderer. **Generated, do not edit by hand** (see below). Exports `window.GIZAW`. |
| `src/gfx.js` | Adapter round the world's renderer: quality level, play or menu camera, `drawFrame`, auto step-down below 26 fps. |
| `src/world.js` | Collision. Renders the scene top-down into a 1200 x 1200 height map (0.25 m cells). `solidAt`, `stepTo`, `moveBody`, `clearLine`, `solidPoint`. |
| `src/map.js` | Camps and control points. |
| `src/sim.js` | All game logic, no drawing: weapons by kind (bow, gun, blade), soldiers, route finding, capture rules, fighter planes, piloting. |
| `src/draw.js` | Instanced soldiers, arrows or tracers, planes, smoke, banners, first-person hands and weapons, camera. |
| `src/bf1.js` | Designs carried over from Blockfront 1: the WWII guns with hands and sleeves, muzzle flash, and the fighter. |
| `src/hud.js`, `src/sound.js`, `src/main.js`, `src/util.js` | HUD and messages, synthesised sounds, loop and input, helpers. |

`window.BF2 = { S, gfx, map, begin, step, render, draw, inp, keys, say, setLevel, world, era }` is the handle used
by tests. `?era=ww2` and `?q=low|medium|high` in the page address pick the battle and quality.

## Where the world comes from

`src/gizaworld.js` was generated from the Giza demo in `henryonpoint/agent-demos`
(`prompts/giza/generations/opus-5.5-claude-code/giza.html`) by a small script that patched it to: draw on our
canvas, read the quality level, size shadows by quality (8192, 4096, 2048), run ambient occlusion on High only,
skip bloom on Low, leave the camera alone while playing, not run its own loop, and export `window.GIZAW`.
That demo repo has no license file. Henry has said sharing is fine.

To regenerate: `python3 tools/make_world.py` writes `src/gizaworld.js`; `--check` only reports whether it matches.
`vendor/giza.html` is the demo as of agent-demos commit `ed4ed8e` (stored with Windows line endings, which the script
handles). Every patch must match exactly once, so a changed demo stops the script. To change the world, edit a
patch in the script, never `src/gizaworld.js`.

## Lost and to be rebuilt

The workspace this was built in was reset before the first push. The game files were recovered whole from the
published artifact. The generator and test tools were rebuilt on 2026-12-08 (the generator reproduces
`src/gizaworld.js` byte for byte). Still lost:

- The local commit history.

## Test tools (rebuilt 2026-12-08)

Need Python 3 with Playwright and its Chromium, and npm (three@0.170.0 is fetched once into `test/.cache/`,
which is not committed). Run from the `test` folder:

- `python3 serve.py [port]`: local web server (default 8017) with three.js served locally. Also handy for playing.
- `python3 battle.py [--era ancient|ww2] [--minutes 4] [--team blue|red] [--per-team 12]`: calls
  `BF2.begin` and steps `BF2.step(1/30)` with animation frames off, no drawing. Prints takedowns, alive counts,
  point owners and plane state every 30 game seconds. Exits 1 on any NaN or page error.
- `python3 shot.py out.png [--era ww2] [--at A..E|blue|red] [--seconds 5] [--yaw] [--pitch]`: Low quality picture
  via `renderer.domElement.toDataURL()` right after a render. The software renderer crashes on Medium and High,
  and whenever the whole island is in view, so keep to first person. The HTML HUD is not in the picture.

Real checks of looks and frame rate were done in Henry's own Chrome on High.

## Known gaps

- Solo only. No tanks, jeeps, boats, shop or touch controls.
- 1942: no pistol, sniper rifle, bazooka, grenades or bombs. No runway: taking off puts you in the air above camp.
  Fighters fly slowly to suit the small island (about 256 by 192 m) and rarely get low when strafing.
- Fighters (tuned 2026-12-08 with `battle.py --era ww2 --seed 1..4`): 650 health for the ones that fly themselves,
  900 for yours, and they only fire inside a tight cone (`PLANE_HP`, `PILOT_HP`, `DOG_CONE` at the top of `sim.js`).
  They live 35 to 71 s in the air, about 50 s on average (was 9 to 19 s). All losses are to other fighters.
- Red took all five points inside 4 minutes in 2 of 4 seeded 1942 battles, both before and after the fighter
  change, and Blue never did. Possible Red advantage worth a look.
- The temple and buildings are solid blocks you cannot enter. Moving diorama parts have no collision.
- In 1942 the diorama's ancient workers, sledges, boats, birds and smoke are hidden (one switch in `main.js`).
- The diorama's 14 second animation loop jumps when it wraps.
- The ancient battle still uses plain stretched-block arms.
- Aiming and flying have not been tested with a real mouse by Claude.
