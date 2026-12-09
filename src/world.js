// The world as the game logic sees it. The picture is the Giza diorama itself (gizaworld.js); here we measure it:
// one look straight down at everything solid gives the height of the world every 25 cm, and movement, arrows and
// the computer soldiers' routes all work from that. Nothing else needs to know how the diorama is built.
import * as THREE from 'three';

export const world = { R: 150, CELL: 0.25, n: 0, h: null, waterY: 4.45, VOID: -20, demo: null };

export function initWorld(demo) {
  const W = world, n = W.n = Math.round(W.R * 2 / W.CELL); W.demo = demo; W.waterY = demo.WATER_Y;
  const { scene, renderer } = demo;
  // hide what is not solid ground or stone: moving things, water, sky, smoke, glow
  const hidden = [];
  scene.traverse(o => { if (o.visible && (o === demo.dyn || o === demo.skyDome || o.isPoints || o.isLight || o.userData.noAO || (o.material && (o.material.transparent || o.material.uniforms && o.material.uniforms.uTime)))) { o.visible = false; hidden.push(o); } });
  const LO = -20, SPAN = 140;
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'varying float vY; void main(){ vec4 p = vec4(position, 1.0);\n#ifdef USE_INSTANCING\n p = instanceMatrix * p;\n#endif\n vec4 w = modelMatrix * p; vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying float vY; void main(){ float h = clamp((vY - (${LO}.0)) / ${SPAN}.0, 0.0, 1.0) * 255.0; gl_FragColor = vec4(floor(h) / 255.0, fract(h), 0.0, 1.0); }`,
    side: THREE.DoubleSide,
  });
  const cam = new THREE.OrthographicCamera(-W.R, W.R, W.R, -W.R, 1, 400); cam.position.set(0, 250, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  const rt = new THREE.WebGLRenderTarget(n, n, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const prevO = scene.overrideMaterial, prevS = renderer.shadowMap.autoUpdate, prevT = renderer.toneMapping, prevBg = scene.background, fog = scene.fog;
  scene.overrideMaterial = mat; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping; scene.background = null; scene.fog = null;
  const cc = new THREE.Color(); renderer.getClearColor(cc); const ca = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
  const px = new Uint8Array(n * n * 4); renderer.readRenderTargetPixels(rt, 0, 0, n, n, px);
  renderer.setRenderTarget(null); renderer.setClearColor(cc, ca);
  scene.overrideMaterial = prevO; renderer.shadowMap.autoUpdate = prevS; renderer.toneMapping = prevT; scene.background = prevBg; scene.fog = fog;
  for (const o of hidden) o.visible = true; rt.dispose(); mat.dispose();
  // picture row 0 is the bottom of the view: with "up" pointing to -z that is the +z edge; column 0 is -x
  W.h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 4; W.h[(n - 1 - j) * n + i] = px[k + 3] === 0 ? W.VOID : LO + (px[k] + px[k + 1] / 255) / 255 * SPAN; }
  // the blocks have cut edges, so the look down slips through hairline gaps between them: close any gap narrower than a foot
  for (let pass = 0; pass < 3; pass++) {
    const src = W.h.slice();
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const k = j * n + i; let cnt = 0, mx = -1e9, lo = 0;
      const c = src[k];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const v = src[k + dj * n + di]; if (v > c + 0.7) { cnt++; if (v > mx) mx = v; } }
      if (cnt >= 5) W.h[k] = mx;      // a pit one sample wide, walled on most sides: not a real hole
    }
  }
}
// height of the solid world at a spot (the void beyond the island's edge is far below)
export function solidAt(x, z) {
  const W = world, i = Math.floor((x + W.R) / W.CELL), j = Math.floor((z + W.R) / W.CELL);
  if (i < 0 || j < 0 || i >= W.n || j >= W.n) return W.VOID;
  return W.h[j * W.n + i];
}
export const terrainAt = solidAt;
export function outside(x, z) { return solidAt(x, z) <= world.VOID + 0.01; }
// the river, the harbour, the canal and the flooded plots (the diorama keeps its own map of where water lies)
export function inWater(x, z) { return world.demo.wetAt(x, z) === 1 && solidAt(x, z) < world.waterY + 0.4; }

// One step of walking from where a body stands. The world is made of 1 m blocks, so a single block is climbed like a
// stair if there is room to stand on it; taller faces, the pyramid's steep sides and deep water are not.
// Returns the new floor height, or NaN if the way is blocked.
export function stepTo(e, nx, nz, dx, dz) {
  const d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
  const f = Math.max(solidAt(nx, nz), solidAt(nx + ux * 0.25, nz + uz * 0.25));
  if (f <= world.VOID + 0.01 && e.onGround && !e.canFall) return NaN;      // the island's edge (computer soldiers never step off)
  const rise = f - e.y;
  if (rise > (e.onGround ? 1.08 : 0.06)) return NaN;
  if (e.onGround && rise > 0.3 && solidAt(nx + ux * 0.85, nz + uz * 0.85) - f > 0.5) return NaN;   // no room on top: a wall or a steep face
  if (e.onGround && rise > 0.02) {                                         // the pyramid's polished sides: too steep from any angle
    if (steep(nx, nz) && steep(nx + ux * 0.5, nz + uz * 0.5) && steep(nx - ux * 0.5, nz - uz * 0.5)) return NaN;
  }
  if (f < world.waterY + 0.4 && f > world.VOID + 1 && world.demo.wetAt(nx, nz) === 1) return NaN;   // water
  return f;
}
// a smooth steep slope (not the edge of a single block, which is steep only for a hand's width)
function steep(x, z) { const gx = solidAt(x + 0.25, z) - solidAt(x - 0.25, z), gz = solidAt(x, z + 0.25) - solidAt(x, z - 0.25); const g = gx * gx + gz * gz; return g > 0.2 && g < 1.2; }
export function moveBody(e, dx, dz) {
  let moved = false;
  const tryMove = (mx, mz) => { const f = stepTo(e, e.x + mx, e.z + mz, mx, mz); if (f !== f) return false; e.x += mx; e.z += mz; if (e.onGround && f - e.y > -0.7) e.y = f; return true; };
  if (tryMove(dx, dz)) moved = true; else { if (dx && tryMove(dx, 0)) moved = true; if (dz && tryMove(0, dz)) moved = true; }
  return moved;
}
export function fallBody(e, dt, g = 20) {
  const f = solidAt(e.x, e.z);
  if (e.onGround) { if (e.y - f > 0.7) { e.onGround = false; e.vy = 0; } else e.y = f; }
  if (!e.onGround) { e.vy -= g * dt; e.y += e.vy * dt; if (e.y <= f) { e.y = f; e.land = -e.vy; e.vy = 0; e.onGround = true; } }
}
export function clearLine(ax, ay, az, bx, by, bz) {
  const d = Math.hypot(bx - ax, by - ay, bz - az), n = Math.max(2, Math.ceil(d / 0.7));
  for (let i = 1; i < n; i++) { const t = i / n; if (ay + (by - ay) * t < solidAt(ax + (bx - ax) * t, az + (bz - az) * t)) return false; }
  return true;
}
export function solidPoint(x, y, z) { return y < solidAt(x, z); }
