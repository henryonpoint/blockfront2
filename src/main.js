// Ties it together: builds the world once, starts a battle, reads the keyboard and mouse, and runs the loop
// (game logic first, then the picture).
import { gfx, drawFrame, setLevel, setPlaying } from './gfx.js';
import { initWorld, world, solidAt } from './world.js';
import { GIZA } from './map.js';
import { S, WEAPONS, startBattle, step, setEra } from './sim.js';
import { initDraw, drawState } from './draw.js';
import { initHud, hudEvents, drawHud, say, toggleStats } from './hud.js';
import { initSound, makeSfx } from './sound.js';
import { clamp } from './util.js';

const $ = id => document.getElementById(id), canvas = $('view');
initWorld(gfx.demo);          // measure the diorama so the game knows where the ground and walls are
const map = GIZA; setPlaying(false); $('loading').style.display = 'none';
const keys = {}, inp = { mx: 0, mz: 0, run: false, crouch: false, jump: false, fire: false, weapon: -1, reload: false, plane: false, aim: false };
let started = false, drawn = false, sens = 0.0022, perTeam = 12, tour = -1;
// which battle: ancient Giza (bows and blades) or Giza 1942 (rifles and fighter planes). Same island.
const ERAS = { ancient: { title: 'Giza', blurb: '2560 BC. The Great Pyramid is two-thirds built. Take all five control points with bow, knife and scythe.', keys: '1 Bow (hold to draw, release to shoot) &nbsp; 2 Knife &nbsp; 3 Scythe' },
  ww2: { title: 'Giza 1942', blurb: '1942. The desert war has reached the pyramids. Take all five control points with rifle and submachine gun while fighters duel overhead.', keys: '1 Rifle &nbsp; 2 Submachine gun &nbsp; 3 Knife &nbsp; Right mouse aim &nbsp; R reload &nbsp; F fly a fighter (at your camp)' } };
let era = 'ancient'; { const q = new URLSearchParams(location.search).get('era'); let s = null; try { s = localStorage.getItem('bf2_era'); } catch (e) { } era = ERAS[q] ? q : ERAS[s] ? s : 'ancient'; }
function showEra() {
  const E = ERAS[era]; $('eraTitle').textContent = E.title; $('eraBlurb').textContent = E.blurb; $('eraKeys').innerHTML = E.keys; document.title = 'Blockfront 2: ' + E.title;
  for (const o of document.querySelectorAll('#menu button[data-era]')) o.classList.toggle('on', o.dataset.era === era);
}
showEra();
const sfx = makeSfx(() => S.player);

function begin(team) {
  setEra(era);
  // the builders, sledges and reed boats belong to 2560 BC: in 1942 they are put away
  if (era === 'ww2' && gfx.demo.dyn) { gfx.demo.dyn.visible = false; gfx.renderer.shadowMap.needsUpdate = true; }
  startBattle(map, { playerTeam: team, perTeam, seed: 20260 });
  if (!drawn) { initDraw(gfx.scene); drawn = true; }
  initHud(); started = true; setPlaying(true); $('menu').style.display = 'none'; initSound();
  if (canvas.requestPointerLock) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { }); } catch (e) { } }
}
// the menu: side, battle size, graphics level
for (const b of document.querySelectorAll('#menu button')) b.addEventListener('click', () => {
  if (b.dataset.team) { if (drawn && perTeam * 2 !== S.chars.length) { try { sessionStorage.setItem('bf2_go', JSON.stringify({ team: b.dataset.team, perTeam })); } catch (e) { } location.reload(); return; } begin(b.dataset.team); }
  if (b.dataset.era && b.dataset.era !== era) { era = b.dataset.era; try { localStorage.setItem('bf2_era', era); } catch (e) { } if (drawn) { location.reload(); return; } showEra(); }
  if (b.dataset.n) { perTeam = +b.dataset.n; for (const o of document.querySelectorAll('#menu button[data-n]')) o.classList.toggle('on', o === b); }
  if (b.dataset.q) setLevel(b.dataset.q, true);
});
function markQ() { for (const o of document.querySelectorAll('#menu button[data-q]')) o.classList.toggle('on', o.dataset.q === gfx.level); }
markQ();
if (matchMedia('(pointer: coarse)').matches) $('menuNote').textContent = 'This first build needs a keyboard and mouse. Touch controls come next.';
try { const go = JSON.parse(sessionStorage.getItem('bf2_go') || 'null'); if (go) { sessionStorage.removeItem('bf2_go'); perTeam = go.perTeam; $('menuNote').textContent = `Battle size set to ${perTeam} a side. Pick your side to start.`; for (const o of document.querySelectorAll('#menu button[data-n]')) o.classList.toggle('on', +o.dataset.n === perTeam); } } catch (e) { }

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Digit1') inp.weapon = 0; if (e.code === 'Digit2') inp.weapon = 1; if (e.code === 'Digit3') inp.weapon = 2;
  if (e.code === 'KeyP') toggleStats(); if (started && $('menu').style.display === 'none') { if (e.code === 'KeyR') inp.reload = true; if (e.code === 'KeyF' && !e.repeat) inp.plane = true; }
  if (e.code === 'KeyT' && started && S.player.alive) {   // tour: jump to the next sight (for looking around and for testing)
    const spots = [...S.points, map.bases.blue, map.bases.red, { x: 52, z: -22 }, { x: 60, z: 20 }, { x: -2, z: 60 }]; tour = (tour + 1) % spots.length; const s = spots[tour], p = S.player;
    if (p.plane) return; p.x = s.x; p.z = s.z; p.y = solidAt(p.x, p.z); p.vy = 0; p.onGround = true; say(s.name ? 'Tour: ' + s.name : 'Tour', 1.5);
  }
  if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; inp.fire = false; inp.aim = false; });
canvas.addEventListener('mousedown', e => { if (!started) return; if (document.pointerLockElement !== canvas) { canvas.requestPointerLock && canvas.requestPointerLock(); return; } if (e.button === 0) inp.fire = true; if (e.button === 2) inp.aim = true; });
addEventListener('mouseup', e => { if (e.button === 0) inp.fire = false; if (e.button === 2) inp.aim = false; });
addEventListener('contextmenu', e => { if (started) e.preventDefault(); });
addEventListener('wheel', e => { if (!started || !S.player) return; inp.weapon = (S.player.weapon + (e.deltaY > 0 ? 1 : WEAPONS.length - 1)) % WEAPONS.length; }, { passive: true });
addEventListener('mousemove', e => { if (document.pointerLockElement !== canvas || !S.player || !S.player.alive) return; const k = sens * (1 - 0.45 * (S.player.aimK || 0)); S.player.yaw -= e.movementX * k; S.player.pitch = clamp(S.player.pitch - e.movementY * k, -1.45, 1.45); });
document.addEventListener('pointerlockchange', () => { if (started && document.pointerLockElement !== canvas && !S.over) { $('menu').style.display = 'flex'; $('menuNote').textContent = 'Paused. Click the picture to carry on, or pick a side to restart.'; } else if (started) $('menu').style.display = 'none'; });
$('menu').addEventListener('click', e => { if (started && e.target === $('menu')) { $('menu').style.display = 'none'; canvas.requestPointerLock && canvas.requestPointerLock(); } });

function readInput() {
  inp.mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0); inp.mz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  inp.run = !!(keys.ShiftLeft || keys.ShiftRight); inp.crouch = !!keys.KeyC; inp.jump = !!keys.Space;
}
// one step of the game (no clock inside: the caller says how much time passed)
function gameStep(dt) { readInput(); step(dt, inp); inp.weapon = -1; inp.reload = false; inp.plane = false; hudEvents(sfx); }
function render(dt, logicMs = 0) {
  if (started) { drawState(dt); drawHud(dt); }
  drawFrame(dt, logicMs);
}
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  let ms = 0; if (started && $('menu').style.display === 'none') { const t0 = performance.now(); gameStep(dt); ms = performance.now() - t0; }
  render(dt, ms);
}
requestAnimationFrame(frame);
// a handle for tests and for poking around in the browser console
window.BF2 = { S, gfx, map, begin, get era() { return era; }, step: gameStep, render, draw: drawFrame, inp, keys, say, setLevel, world: { solidAt, data: world } };
