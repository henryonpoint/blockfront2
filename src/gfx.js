// The picture comes from the Giza diorama's own renderer (gizaworld.js): its sky, dawn sun, shadows, contact
// shading and glow. This file is the thin layer between it and the game: quality level, the camera hand-over
// (the diorama's slow orbit on the menu, your eyes in play) and the performance readout.
import './gizaworld.js';

const LEVELS = ['low', 'medium', 'high'];
const D = window.GIZAW;
if (!D) throw new Error('The Giza world failed to build: ' + (window.__error || 'unknown error'));
export const gfx = { level: window.__bf2q || 'high', auto: !window.__bf2qSet, scene: D.scene, camera: D.camera, renderer: D.renderer, demo: D, t: 0, playing: false,
  stats: { fps: 60, logicMs: 0, drawMs: 0, calls: 0, tris: 0 } };
D.renderer.info.autoReset = false; D.scene.add(D.camera);
D.camera.rotation.order = 'YXZ';

// quality is fixed when the world is built, so changing it reloads the page
export function setLevel(L, byUser) {
  if (!LEVELS.includes(L) || L === gfx.level) return;
  try { localStorage.setItem('bf2_quality', L); if (byUser) localStorage.setItem('bf2_quality_set', '1'); } catch (e) { }
  location.reload();
}
export function setPlaying(on) {
  const cam = gfx.camera; gfx.playing = on; window.__fp = on;
  cam.fov = on ? 72 : 30; cam.near = on ? 0.08 : 2; cam.far = on ? 1500 : 5000; cam.updateProjectionMatrix(); D.fitLive();
}
let _slowT = 0, _acc = 0, _n = 0, _frames = 0, _lifeT = 0;
export function drawFrame(dt, logicMs) {
  const r = gfx.renderer, S = gfx.stats, t0 = performance.now();
  gfx.t += dt; r.info.reset();
  // the diorama's own life (workers, sledges, boats, birds, smoke, water) is posed 20 times a second while you play:
  // it is thousands of moving pieces, and they move slowly
  _lifeT += dt; if (!gfx.playing || _lifeT >= 0.05 || _frames < 4) { _lifeT = 0; D.update(gfx.t % D.DUR); }
  else { gfx.camera.updateMatrixWorld(); D.skyDome.position.copy(gfx.camera.position); }
  D.composer.render();
  if (++_frames === 4 && gfx.level === 'low') r.shadowMap.autoUpdate = false;   // low: the sun does not move, so the shadows are drawn once and kept
  S.drawMs += ((performance.now() - t0) - S.drawMs) * 0.1; S.logicMs += (logicMs - S.logicMs) * 0.1; S.calls = r.info.render.calls; S.tris = r.info.render.triangles;
  if (dt > 0) { _acc += dt; _n++; if (_acc >= 0.5) { S.fps = _n / _acc; _acc = 0; _n = 0; } }
  if (gfx.auto && gfx.level !== 'low' && dt > 0 && gfx.playing) { _slowT = S.fps < 26 ? _slowT + dt : Math.max(0, _slowT - dt * 2); if (_slowT > 6) { try { sessionStorage.setItem('bf2_stepped', '1'); } catch (e) { } setLevel(LEVELS[LEVELS.indexOf(gfx.level) - 1]); } }
}
