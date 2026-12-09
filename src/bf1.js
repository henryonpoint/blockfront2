// Designs carried over from Blockfront 1: the WWII guns you hold (with bare hands and uniform sleeves), and the
// fighter plane. The shapes and measurements are Blockfront 1's own (ww2w.js, weapons.js, vmodels.js); here each
// model is welded into one coloured shape so it draws in a single call.
import * as THREE from 'three';

// ---- the small shape welder from Blockfront 1 (models.js) ----
const _mmx = new THREE.Matrix4(), _mqt = new THREE.Quaternion(), _meu = new THREE.Euler(), _mcl = new THREE.Color();
export function Part() { this.pos = []; this.nor = []; this.col = []; }
Part.prototype.addM = function (geo, color, matrix) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(matrix);
  const p = g.attributes.position.array, n = g.attributes.normal.array; _mcl.setHex(color);
  for (let i = 0; i < p.length; i += 3) { this.pos.push(p[i], p[i + 1], p[i + 2]); this.nor.push(n[i], n[i + 1], n[i + 2]); this.col.push(_mcl.r, _mcl.g, _mcl.b); }
  g.dispose(); return this;
};
Part.prototype.add = function (geo, color, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return this.addM(geo, color, _mmx.compose(new THREE.Vector3(x, y, z), _mqt.setFromEuler(_meu.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
};
Part.prototype.box = function (w, h, d, color, x, y, z, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); };
Part.prototype.cyl = function (r1, r2, len, color, x, y, z, rx = 0, ry = 0, rz = 0, sz = 1, seg = 8) { return this.add(new THREE.CylinderGeometry(r1, r2, len, seg), color, x, y, z, rx, ry, rz, 1, 1, sz); };
Part.prototype.build = function () {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
  g.computeBoundingSphere(); return g;
};

// ============================ guns ============================
// Pieces are placed exactly as in Blockfront 1 (barrel pointing away from you, -z), then welded.
const WM = { wood: 0x7a4a24, wood2: 0x5a3519, blued: 0x23262b, steel: 0x4a4e54, black: 0x141414, skin: 0xd9a77a };
const SLEEVE = { blue: 0xb9a26c, red: 0x7f8366 };   // the sleeve matches each side's uniform in this game
let HANDS = true;
const piece = (g, geo, col, x, y, z) => { const m = new THREE.Mesh(geo); m.userData.c = col; m.position.set(x, y, z); g.add(m); return m; };
function vbox(g, w, h, d, col, x, y, z, rx = 0, ry = 0, rz = 0) { const m = piece(g, new THREE.BoxGeometry(w, h, d), col, x, y, z); m.rotation.set(rx, ry, rz); return m; }
function vcyl(g, r1, r2, len, col, x, y, z) { const m = piece(g, new THREE.CylinderGeometry(r1, r2, len, 12), col, x, y, z); m.rotation.x = Math.PI / 2; return m; }
const _vFinA = new THREE.CylinderGeometry(0.0108, 0.0112, 0.05, 6), _vFinB = new THREE.CylinderGeometry(0.0096, 0.0106, 0.04, 6), _vKnk = new THREE.SphereGeometry(0.0118, 6, 4);
function vfingers(h, col) {
  for (let i = 0; i < 4; i++) {
    const x = -0.033 + i * 0.022, y = -0.01 - i * 0.004, len = i === 3 ? 0.9 : 1;   // the little finger is shorter
    const a = piece(h, _vFinA, col, x, y, -0.07); a.rotation.x = 1.05; a.scale.y = len;
    piece(h, _vKnk, col, x, y - 0.0125 * len, -0.092 * (0.76 + 0.24 * len));
    const b = piece(h, _vFinB, col, x, y - 0.03 * len, -0.087); b.rotation.x = -0.31; b.scale.y = len;
    const n = piece(h, _vKnk, col, x, y + 0.012, -0.048); n.scale.set(1.05, 0.9, 1.1);   // the knuckle on the back of the hand
  }
  const t1 = vcyl(h, 0.0125, 0.0145, 0.06, col, 0.053, 0.026, -0.018); t1.rotation.y = 0.22;   // thumb, two joints
  const t2 = vcyl(h, 0.0105, 0.0122, 0.036, col, 0.045, 0.022, -0.062); t2.rotation.y = 0.5;
  const tk = piece(h, _vKnk, col, 0.049, 0.024, -0.046); tk.scale.setScalar(1.08);
  const back = piece(h, new THREE.SphereGeometry(0.05, 10, 6), col, 0, 0.034, 0.0); back.scale.set(0.9, 0.42, 1.02);   // rounded back of the hand
  const heel = piece(h, new THREE.SphereGeometry(0.046, 8, 6), col, 0, -0.012, 0.045); heel.scale.set(0.95, 0.9, 0.8);   // heel of the palm
}
// the forearm in its sleeve: narrow at the wrist, fullest below the elbow
function vsleeve(h, col, wrist = 0.04) {
  vcyl(h, 0.061, wrist, 0.3, col, 0, -0.004, 0.25); vcyl(h, 0.068, 0.061, 0.44, col, 0, -0.006, 0.62);
  for (const [z, r] of [[0.34, 0.0625], [0.47, 0.0655]]) vcyl(h, r, r - 0.0015, 0.014, col, 0, -0.005, z);   // folds in the cloth
}
function whand(g, team, x, y, z, rx = 0, ry = 0, rz = 0) {
  if (!HANDS) return null;
  const h = new THREE.Group();
  vbox(h, 0.084, 0.086, 0.098, WM.skin, 0, -0.004, 0); vfingers(h, WM.skin);
  vsleeve(h, SLEEVE[team], 0.044); vcyl(h, 0.05, 0.048, 0.05, SLEEVE[team], 0, -0.004, 0.1);   // sleeve and cuff
  h.position.set(x, y, z); h.rotation.set(rx, ry, rz); g.add(h); return h;
}
const GUNS = {
  garand(team) {
    const g = new THREE.Group();
    vbox(g, 0.055, 0.1, 0.34, WM.wood, 0, -0.01, 0.22); vbox(g, 0.05, 0.12, 0.05, WM.wood2, 0, -0.02, 0.4);   // butt and plate
    vbox(g, 0.05, 0.065, 0.2, WM.blued, 0, 0.035, -0.04); vbox(g, 0.05, 0.06, 0.42, WM.wood, 0, 0.0, -0.33); vbox(g, 0.042, 0.03, 0.26, WM.wood2, 0, 0.045, -0.36);   // receiver, stock, upper handguard
    vcyl(g, 0.013, 0.013, 0.34, WM.steel, 0, 0.04, -0.68); vbox(g, 0.03, 0.03, 0.05, WM.blued, 0, 0.02, -0.78); vbox(g, 0.008, 0.03, 0.012, WM.blued, 0, 0.065, -0.83);   // barrel, gas cylinder, front sight
    vbox(g, 0.03, 0.035, 0.03, WM.blued, 0, 0.085, 0.04);                         // rear sight
    vbox(g, 0.044, 0.12, 0.05, WM.wood, 0, -0.08, 0.08, -0.4);                   // wrist of the stock
    whand(g, team, 0, -0.12, 0.1, -0.3); whand(g, team, -0.02, -0.08, -0.42, 0, -0.45);
    return { g, mz: [0, 0.04, -0.86], fs: 0.12, pos: [0.17, -0.17, -0.4], sight: 0.1 };
  },
  stg44(team) {
    const g = new THREE.Group();
    vbox(g, 0.056, 0.08, 0.36, WM.blued, 0, 0.03, -0.12); vbox(g, 0.05, 0.06, 0.16, WM.steel, 0, 0.03, -0.38);   // receiver, gas tube
    vcyl(g, 0.013, 0.013, 0.2, WM.steel, 0, 0.03, -0.55); vcyl(g, 0.019, 0.019, 0.05, WM.blued, 0, 0.03, -0.66);
    vbox(g, 0.05, 0.1, 0.24, WM.wood, 0, 0.0, 0.18); vbox(g, 0.052, 0.12, 0.03, WM.blued, 0, 0.0, 0.31);   // wooden butt, plate
    vbox(g, 0.04, 0.12, 0.05, WM.blued, 0, -0.09, 0.04, -0.3);                   // grip
    for (let i = 0; i < 5; i++) vbox(g, 0.034, 0.05, 0.05, WM.blued, 0, -0.05 - i * 0.045, -0.12 + i * 0.02, -0.3 - i * 0.06);   // curved magazine
    vbox(g, 0.01, 0.03, 0.01, WM.black, 0, 0.08, -0.6); vbox(g, 0.03, 0.025, 0.04, WM.black, 0, 0.08, -0.02);
    whand(g, team, 0, -0.12, 0.08, -0.3); whand(g, team, -0.02, -0.06, -0.36, 0, -0.45);
    return { g, mz: [0, 0.03, -0.7], fs: 0.12, pos: [0.17, -0.17, -0.4], sight: 0.105 };
  },
  thompson(team) {
    const g = new THREE.Group();
    vbox(g, 0.058, 0.08, 0.28, WM.blued, 0, 0.03, -0.08); vcyl(g, 0.02, 0.02, 0.2, WM.blued, 0, 0.035, -0.32);
    for (let i = 0; i < 8; i++) vcyl(g, 0.026, 0.026, 0.008, WM.blued, 0, 0.035, -0.25 - i * 0.02);   // cooling fins
    vbox(g, 0.05, 0.1, 0.24, WM.wood, 0, 0.0, 0.2); vbox(g, 0.04, 0.12, 0.05, WM.wood, 0, -0.09, 0.04, -0.3);   // butt, rear grip
    vbox(g, 0.04, 0.11, 0.05, WM.wood, 0, -0.07, -0.24, 0.1);                    // front grip
    vbox(g, 0.036, 0.2, 0.05, WM.blued, 0, -0.12, -0.1);                          // stick magazine
    vbox(g, 0.01, 0.03, 0.01, WM.black, 0, 0.08, -0.38);
    whand(g, team, 0, -0.12, 0.06, -0.3); whand(g, team, 0, -0.12, -0.24, 0, -0.3);
    return { g, mz: [0, 0.035, -0.45], fs: 0.09, pos: [0.19, -0.16, -0.42], sight: 0.105 };
  },
  mp40(team) {
    const g = new THREE.Group();
    vcyl(g, 0.03, 0.03, 0.32, WM.blued, 0, 0.035, -0.08); vcyl(g, 0.014, 0.014, 0.16, WM.steel, 0, 0.035, -0.32); vbox(g, 0.03, 0.02, 0.03, WM.blued, 0, 0.015, -0.38);   // tube, barrel, rest bar
    vbox(g, 0.04, 0.1, 0.06, WM.black, 0, -0.06, 0.06, -0.25);                    // bakelite grip
    vbox(g, 0.032, 0.24, 0.042, WM.blued, 0, -0.13, -0.16);                        // long straight magazine
    for (const s of [-1, 1]) vcyl(g, 0.006, 0.006, 0.28, WM.blued, s * 0.02, 0.0, 0.2); vbox(g, 0.05, 0.08, 0.015, WM.blued, 0, -0.01, 0.34);   // folding stock
    vbox(g, 0.01, 0.03, 0.01, WM.black, 0, 0.07, -0.33);
    whand(g, team, 0, -0.11, 0.08, -0.25); whand(g, team, 0, -0.14, -0.16, 0, -0.2);
    return { g, mz: [0, 0.035, -0.42], fs: 0.08, pos: [0.19, -0.16, -0.42], sight: 0.1 };
  },
  knife(team) {   // a fighting knife held point forward
    const g = new THREE.Group();
    vbox(g, 0.03, 0.036, 0.12, WM.black, 0, 0, 0); vbox(g, 0.07, 0.03, 0.016, WM.steel, 0, 0, -0.07); vbox(g, 0.012, 0.045, 0.26, 0xb9bdc2, 0, 0, -0.2); vbox(g, 0.012, 0.03, 0.06, 0xb9bdc2, 0, -0.006, -0.35, 0.25);
    whand(g, team, 0, -0.02, 0.01, -0.1);
    return { g, mz: [0, 0, -0.4], fs: 0, pos: [0.22, -0.2, -0.45], sight: 0.05 };
  },
};
export const GUN_FOR = { blue: { rifle: 'garand', smg: 'thompson', knife: 'knife' }, red: { rifle: 'stg44', smg: 'mp40', knife: 'knife' } };
function weld(group) {
  const p = new Part(); group.updateMatrixWorld(true);
  group.traverse(o => { if (o.isMesh) p.addM(o.geometry, o.userData.c, o.matrixWorld); });
  return p.build();
}
// one gun, welded. hands: with your hands and sleeves on it (first person) or bare (carried by soldiers).
export function buildGun(name, team, hands) {
  HANDS = hands; const m = GUNS[name](team); HANDS = true;
  return { geo: weld(m.g), mz: m.mz, fs: m.fs, pos: m.pos, sight: m.sight };
}
// the flash at the muzzle: a star of glowing cards and a cone, as in Blockfront 1
export function muzzleFlash(size) {
  const fl = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0xffb050, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  fl.add(new THREE.Mesh(new THREE.OctahedronGeometry(size * 0.75, 0), mat));
  for (let i = 0; i < 3; i++) { const q = new THREE.Mesh(new THREE.PlaneGeometry(size * 2.3, size * 0.55), mat); q.rotation.z = i * Math.PI / 3; fl.add(q); }
  const cone = new THREE.Mesh(new THREE.ConeGeometry(size * 0.7, size * 2.4, 6, 1, true), mat); cone.rotation.x = -Math.PI / 2; cone.position.z = -size * 1.1; fl.add(cone);
  fl.traverse(o => { o.userData.noAO = true; o.frustumCulled = false; }); fl.visible = false; return fl;
}

// ============================ the fighter ============================
const RX = Math.PI / 2;
const VC = { tire: 0x18181a, hub: 0x8a8f94, steel: 0x6e747b, dark: 0x25282c, dark2: 0x3a3e44, seat: 0x3a2c22, white: 0xe9ecef, black: 0x111214, rust: 0x5a4334 };
const VPAINT = { blue: { team: 0xe6e4da, acc: 0xd8d6c8 }, red: { team: 0x8a3226, acc: 0xc8b890 } };
function starGeo(r) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * 0.42 : r; i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); return g;
}
// a black straight-armed cross edged in white (lies flat, facing up; turned onto a surface where it is used)
function plusGeo(size, arm, lift) {
  const h = size / 2, a = arm / 2, s = new THREE.Shape();
  const pts = [[-a, -h], [a, -h], [a, -a], [h, -a], [h, a], [a, a], [a, h], [-a, h], [-a, a], [-h, a], [-h, -a], [-a, -a]];
  pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
  const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); g.translate(0, lift, 0); return g;
}
function cross(p, size, x, y, z, rx = 0, ry = 0, rz = 0) { p.add(plusGeo(size, size * 0.46, 0), 0xf0eee6, x, y, z, rx, ry, rz); p.add(plusGeo(size * 0.86, size * 0.22, 0.012), 0x141414, x, y, z, rx, ry, rz); }
export const PLANE_SCALE = 0.72;   // Blockfront 1's fighter is a little big for this island
const fit = g => { g.rotateY(Math.PI); g.scale(PLANE_SCALE, PLANE_SCALE, PLANE_SCALE); g.computeBoundingSphere(); return g; };   // this game's planes fly nose toward +z
export function planeGeo(team) {
  const P = VPAINT[team], C = team === 'blue' ? { body: 0x56603a, belly: 0xa8aca0, dark: 0x3f4628 } : { body: 0x6c7276, belly: 0x9cb2c4, dark: 0x4e5458 };
  const p = new Part();
  p.cyl(0.85, 0.84, 4.2, C.body, 0, 0, -1.4, RX, 0, 0, 1, 16); p.cyl(0.84, 0.24, 4.6, C.body, 0, 0.12, 2.9, -RX, 0, 0, 1, 16);        // fuselage, tail boom
  p.cyl(0.87, 0.82, 1.0, VC.steel, 0, 0, -3.9, RX, 0, 0, 1, 16); p.cyl(0.9, 0.9, 0.08, C.dark, 0, 0, -3.42, RX, 0, 0, 1, 16);        // cowling, cowl ring
  p.cyl(0.6, 0.6, 0.1, VC.black, 0, 0, -4.42, RX, 0, 0, 1, 12);                                                                  // intake
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) p.cyl(0.06, 0.06, 0.3, VC.rust, 0.82 * s, 0.15, -3.9 + i * 0.2, RX + 0.5, 0, -0.4 * s);   // exhaust stubs
  for (const z of [-2.6, -0.2, 1.4]) p.cyl(0.86 - Math.max(0, z) * 0.12, 0.86 - Math.max(0, z) * 0.12, 0.03, C.dark, 0, z > 0 ? 0.04 : 0, z, RX, 0, 0, 1, 16);   // panel lines
  for (const s of [-1, 1]) {   // shark mouth and eyes on the nose
    p.box(0.05, 0.3, 1.1, 0xb11818, 0.78 * s, -0.42, -3.6, 0, 0, -0.5 * s);
    for (let i = 0; i < 6; i++) { p.add(new THREE.ConeGeometry(0.07, 0.2, 4), VC.white, 0.83 * s, -0.3, -4.05 + i * 0.18, Math.PI, 0, -0.5 * s); p.add(new THREE.ConeGeometry(0.07, 0.2, 4), VC.white, 0.72 * s, -0.56, -3.96 + i * 0.18, 0, 0, -0.5 * s); }
    p.cyl(0.13, 0.13, 0.04, VC.white, 0.8 * s, 0.32, -3.95, 0, 0, RX + 0.35 * s, 1, 10); p.cyl(0.06, 0.06, 0.05, VC.black, 0.82 * s, 0.31, -3.98, 0, 0, RX + 0.35 * s, 1, 8);
  }
  for (const s of [-1, 1]) {   // wings: main panel, rounded tips, flaps, stripes, roundels, guns
    p.box(5.6, 0.2, 2.1, C.belly, 3.4 * s, -0.3, -1.3, 0, 0, 0.05 * s); p.box(5.6, 0.06, 2.0, C.body, 3.4 * s, -0.18, -1.3, 0, 0, 0.05 * s);
    p.cyl(1.05, 1.05, 0.2, C.body, 6.2 * s, -0.16, -1.3, 0, 0, 0, 1, 14);
    p.box(2.6, 0.07, 0.5, C.dark, 4.4 * s, -0.12, -0.42, 0, 0, 0.05 * s); p.box(2.0, 0.07, 0.5, C.dark, 2.0 * s, -0.24, -0.42, 0, 0, 0.05 * s);   // aileron, flap
    for (let i = 0; i < 3; i++) p.box(0.34, 0.075, 2.05, i === 1 ? VC.black : VC.white, (5.0 + i * 0.36) * s, -0.085, -1.3, 0, 0, 0.05 * s);          // stripes
    p.cyl(0.58, 0.58, 0.03, VC.white, 3.6 * s, -0.12, -1.3, 0, 0, 0.05 * s, 1, 16); p.cyl(0.36, 0.36, 0.035, P.team, 3.6 * s, -0.115, -1.3, 0, 0, 0.05 * s, 1, 16); p.cyl(0.14, 0.14, 0.04, VC.white, 3.6 * s, -0.11, -1.3, 0, 0, 0.05 * s, 1, 10);
    for (const x of [2.2, 2.7]) { p.cyl(0.05, 0.05, 0.9, VC.dark, x * s, -0.3, -2.6, RX); p.cyl(0.08, 0.08, 0.3, VC.dark2, x * s, -0.3, -2.3, RX); }   // wing guns
    p.cyl(0.07, 0.06, 1.0, VC.steel, 1.5 * s, -0.9, -1.5); p.box(0.3, 0.7, 0.9, C.body, 1.5 * s, -1.25, -1.5); p.cyl(0.36, 0.36, 0.24, VC.tire, 1.5 * s, -1.48, -1.5, 0, 0, RX, 1, 14); p.cyl(0.16, 0.16, 0.26, VC.hub, 1.5 * s, -1.48, -1.5, 0, 0, RX, 1, 10);   // landing gear with spats
    p.cyl(0.42, 0.42, 0.03, VC.white, 0.74 * s, 0.1, 1.5, 0, 0, RX - 0.1 * s, 1, 14); p.cyl(0.26, 0.26, 0.035, P.team, 0.75 * s, 0.1, 1.5, 0, 0, RX - 0.1 * s, 1, 14);
    p.box(2.0, 0.14, 1.2, C.belly, 1.15 * s, 0.25, 4.6); p.cyl(0.6, 0.6, 0.14, C.belly, 2.1 * s, 0.25, 4.6, 0, 0, 0, 1, 12); p.box(1.9, 0.06, 0.36, C.dark, 1.2 * s, 0.3, 5.05);   // tailplane, elevator
  }
  p.box(0.14, 1.6, 1.3, C.body, 0, 1.0, 4.7, 0.25); p.box(0.15, 1.5, 0.4, C.dark, 0, 1.05, 5.25, 0.25);                                  // fin, rudder
  for (let i = 0; i < 3; i++) p.box(0.16, 0.2, 0.42, [P.team, VC.white, P.acc][i], 0, 1.5 - i * 0.22, 5.2 - i * 0.055, 0.25);              // rudder flash
  p.cyl(0.12, 0.12, 0.3, VC.steel, 0, -0.45, 4.9); p.cyl(0.16, 0.16, 0.12, VC.tire, 0, -0.62, 4.95, 0, 0, RX);                           // tail wheel
  p.cyl(0.02, 0.02, 0.9, VC.dark, 0, 1.3, 0.8); p.box(0.5, 0.5, 0.2, VC.seat, 0, 0.75, 0.35); p.box(0.6, 0.1, 0.5, VC.dark, 0, 0.62, -1.3);   // mast, headrest, gunsight shelf
  p.box(0.14, 0.12, 0.1, 0x58c8ff, 0, 0.75, -1.3);
  for (const z of [-1.55, -0.6, 0.35]) p.add(new THREE.TorusGeometry(0.6, 0.035, 5, 14, Math.PI), C.dark, 0, 0.58, z, 0, 0, 0);          // canopy frame
  p.box(0.05, 0.05, 1.9, C.dark, 0, 1.17, -0.6);
  for (const s of [-1, 1]) {   // markings as in Blockfront 1: the white star for Blue, the straight black cross and a yellow nose for Red
    if (team === 'red') { cross(p, 1.15, 3.6 * s, -0.07, -1.3, 0, 0, 0.05 * s); cross(p, 0.95, 0.86 * s, 0.1, 1.5, 0, 0, s * (-RX + 0.1)); }
    else { p.cyl(0.55, 0.55, 0.04, 0x1e2a50, 3.6 * s, -0.09, -1.3, 0, 0, 0.05 * s, 1, 16); p.add(starGeo(0.5), VC.white, 3.6 * s, -0.065, -1.3, 0, 0, 0.05 * s); p.add(starGeo(0.4), VC.white, 0.79 * s, 0.1, 1.5, 0, 0, s * (-RX + 0.1)); }
  }
  if (team === 'red') p.cyl(0.885, 0.865, 1.02, 0xe0b020, 0, 0, -3.9, RX, 0, 0, 1, 16);   // yellow cowling
  return fit(p.build());
}
export function propGeo() {
  const p = new Part();
  p.add(new THREE.ConeGeometry(0.34, 0.75, 12), 0xd9a441, 0, 0, -0.25 - 4.55, -RX);
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; p.box(0.24, 1.5, 0.06, VC.black, -Math.sin(a) * 0.85, Math.cos(a) * 0.85, -4.55, 0, 0.25, a); p.box(0.24, 0.3, 0.065, 0xf2c230, -Math.sin(a) * 1.65, Math.cos(a) * 1.65, -4.55, 0, 0.25, a); }
  return fit(p.build());
}
export function canopyGeo() {
  const g = new THREE.SphereGeometry(0.62, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, 0.9, 1.9); g.translate(0, 0.6, -0.6); return fit(g);
}
