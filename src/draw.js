// Turns the game state into pictures: every soldier is posed from a few numbers (where, which way, how fast,
// what they are doing) and drawn through ten shared batches, so 40 soldiers cost about the same as one.
// Also the arrows, the banners on the control points, and your own arms and weapon in first person.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gfx } from './gfx.js';
import { S, WEAPONS } from './sim.js';
import { clamp, damp } from './util.js';
import { buildGun, muzzleFlash, GUN_FOR, planeGeo, propGeo, canopyGeo } from './bf1.js';

const TEAM_COL = { blue: 0x2a62c8, red: 0xc2352b }, SKINS = [0xb9814f, 0xa66f42, 0xc48f5c, 0x94633a];
const UNI = { blue: 0xb9a26c, red: 0x7f8366 }, CAMO = { blue: 0xa89c64, red: 0x79827a };   // 1942: khaki against grey-green
const D = { chars: null, parts: {}, arrows: null, flags: [], vm: null, max: 0 };

// ---- shapes -------------------------------------------------------------
function paint(g, hex) { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
function lathe(pts, seg = 10, sx = 1, sz = 1) { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg); g.scale(sx, 1, sz); g.computeVertexNormals(); return g; }
// a rounded limb hanging down from its joint at the origin
function limb(r0, r1, len, seg = 8) { return lathe([[0.001, -len - r1 * 0.8], [r1 * 0.7, -len - r1 * 0.5], [r1, -len], [(r0 + r1) / 2 * 1.06, -len * 0.45], [r0, 0], [r0 * 0.72, r0 * 0.6], [0.001, r0 * 0.9]], seg); }
function box(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return g; }
function ball(r, x, y, z, sx = 1, sy = 1, sz = 1, ws = 10, hs = 8) { const g = new THREE.SphereGeometry(r, ws, hs).toNonIndexed(); g.scale(sx, sy, sz); g.translate(x, y, z); return g; }
const ni = g => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'color'].includes(k)) n.deleteAttribute(k); return n; };
const merge = list => mergeGeometries(list.map(ni));

const HIP = 0.94, SH_Y = 0.5, SH_X = 0.235, UA = 0.29, FA = 0.3, TH = 0.45, SHN = 0.45;
// a block with its edges cut, like every block in the diorama: the soldiers are built in the same style as its people
let _unit = null;
function cbox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  if (!_unit) { const P = [], b = 0.09, hh = 0.5, c = hh - b, V = (x, y, z) => new THREE.Vector3(x, y, z);
    const quad = (p, q, r, s) => { for (const v of [p, q, r, p, r, s]) P.push(v.x, v.y, v.z); }, tri = (p, q, r) => { for (const v of [p, q, r]) P.push(v.x, v.y, v.z); };
    const axes = [[0, 1, 2], [1, 2, 0], [2, 0, 1]], mk = (ax, s, u, v) => { const a = [0, 0, 0]; a[ax[0]] = s; a[ax[1]] = u; a[ax[2]] = v; return V(a[0], a[1], a[2]); };
    for (const ax of axes) for (const s of [1, -1]) { const p = [mk(ax, s * hh, -c, -c), mk(ax, s * hh, c, -c), mk(ax, s * hh, c, c), mk(ax, s * hh, -c, c)]; if (s > 0) quad(p[0], p[1], p[2], p[3]); else quad(p[3], p[2], p[1], p[0]); }
    for (const ax of axes) for (const su of [1, -1]) for (const sv of [1, -1]) { const p = mk(ax, -c, su * hh, sv * c), q = mk(ax, c, su * hh, sv * c), r = mk(ax, c, su * c, sv * hh), s = mk(ax, -c, su * c, sv * hh); if (su * sv > 0) quad(p, q, r, s); else quad(s, r, q, p); }
    for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) { const p = V(sx * hh, sy * c, sz * c), q = V(sx * c, sy * hh, sz * c), r = V(sx * c, sy * c, sz * hh); if (sx * sy * sz > 0) tri(p, q, r); else tri(r, q, p); }
    _unit = new THREE.BufferGeometry(); _unit.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); }
  const g = _unit.clone(); g.scale(w, h, d); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); g.computeVertexNormals(); return g;
}
function buildShapes() {
  const G = {};
  // bare torso and head (tinted with the soldier's skin), eyes painted dark
  G.skin = merge([paint(cbox(0.4, 0.3, 0.22, 0, 0.37, 0), 0xffffff), paint(cbox(0.34, 0.26, 0.2, 0, 0.12, 0), 0xffffff), paint(cbox(0.12, 0.08, 0.12, 0, 0.55, 0), 0xffffff), paint(cbox(0.25, 0.25, 0.25, 0, 0.7, 0.005), 0xffffff),
    paint(box(0.045, 0.035, 0.02, -0.06, 0.725, 0.127), 0x161210), paint(box(0.045, 0.035, 0.02, 0.06, 0.725, 0.127), 0x161210)]);
  // the nemes headcloth and the sash, in the side's colour
  G.team = merge([paint(cbox(0.3, 0.12, 0.3, 0, 0.8, -0.005), 0xffffff), paint(cbox(0.08, 0.26, 0.1, -0.155, 0.64, 0.03), 0xffffff), paint(cbox(0.08, 0.26, 0.1, 0.155, 0.64, 0.03), 0xffffff), paint(cbox(0.3, 0.3, 0.07, 0, 0.66, -0.135), 0xe8e8e8),
    paint(cbox(0.38, 0.075, 0.25, 0, 0.0, 0), 0xffffff), paint(cbox(0.13, 0.3, 0.05, 0, -0.17, 0.125), 0xffffff)]);
  // white linen kilt, gold collar and brow band (drawn in their own colours)
  G.fixed = merge([paint(cbox(0.39, 0.36, 0.24, 0, -0.2, 0), 0xefe8d6), paint(cbox(0.42, 0.065, 0.24, 0, 0.5, 0), 0xe2ab36), paint(cbox(0.31, 0.045, 0.31, 0, 0.745, -0.005), 0xe2ab36)]);
  G.upper = paint(cbox(0.115, UA + 0.03, 0.125, 0, -UA / 2, 0), 0xffffff);
  G.fore = merge([paint(cbox(0.1, FA - 0.04, 0.11, 0, -(FA - 0.06) / 2, 0), 0xffffff), paint(cbox(0.105, 0.11, 0.12, 0, -FA + 0.01, 0.005), 0xffffff)]);
  G.thigh = paint(cbox(0.165, TH + 0.03, 0.175, 0, -TH / 2, 0), 0xffffff);
  G.shin = merge([paint(cbox(0.14, SHN - 0.02, 0.15, 0, -(SHN - 0.04) / 2, 0), 0xffffff), paint(cbox(0.15, 0.075, 0.27, 0, -SHN + 0.02, 0.055), 0xd8c9a8)]);
  // weapons, held in the hand at the origin
  const bowCurve = new THREE.CatmullRomCurve3([[0.09, -0.66], [-0.04, -0.4], [-0.1, -0.12], [-0.1, 0.12], [-0.04, 0.4], [0.09, 0.66]].map(p => new THREE.Vector3(0, p[0], p[1])));
  G.bow = merge([paint(new THREE.TubeGeometry(bowCurve, 14, 0.017, 5), 0x7a4f28), paint(box(0.004, 0.004, 1.32, 0, 0.09, 0), 0xe8dfc8), paint(box(0.04, 0.05, 0.14, 0, -0.1, 0), 0x3a2817)]);
  G.knife = merge([paint(box(0.03, 0.13, 0.036, 0, -0.01, 0), 0x3a2817), paint(box(0.07, 0.016, 0.03, 0, -0.08, 0), 0xc9a13c), paint(box(0.012, 0.3, 0.05, 0, -0.235, 0), 0xc98a4a), paint(box(0.012, 0.07, 0.05, 0, -0.4, 0.008, 0.5), 0xc98a4a)]);
  const blade = []; for (let i = 0; i < 7; i++) { const a = i / 6 * 1.75, r = 0.42; blade.push(paint(box(0.014, 0.085 - i * 0.006, 0.16, 0, -1.0 + r - Math.cos(a) * r, Math.sin(a) * r + 0.02, -a), 0xc98a4a)); }
  G.scythe = merge([paint(new THREE.CylinderGeometry(0.019, 0.022, 1.42, 6).translate(0, -0.3, 0), 0x5d3f22), paint(box(0.05, 0.06, 0.05, 0, -1.0, 0), 0xc9a13c), ...blade]);
  const shaft = new THREE.CylinderGeometry(0.009, 0.009, 0.78, 5); shaft.rotateX(Math.PI / 2);
  const tip = new THREE.ConeGeometry(0.022, 0.07, 5); tip.rotateX(Math.PI / 2); tip.translate(0, 0, 0.42);
  if (S.era === 'ww2') shapes1942(G);
  G.arrow = merge([paint(shaft, 0xb89b6a), paint(tip, 0xc98a4a), paint(box(0.05, 0.004, 0.11, 0, 0, -0.33), 0xe9e2d0), paint(box(0.004, 0.05, 0.11, 0, 0, -0.33), 0xe9e2d0)]);
  return G;
}

// 1942: the same block people in uniform, with helmets, rifles and submachine guns, plus a fighter plane.
// Sides are told apart by helmet shape, uniform colour and the blue or red scarf, shoulder tabs and helmet band. No national markings.
function shapes1942(G) {
  G.skin = merge([paint(cbox(0.12, 0.08, 0.12, 0, 0.55, 0), 0xffffff), paint(cbox(0.25, 0.25, 0.25, 0, 0.7, 0.005), 0xffffff), paint(box(0.045, 0.035, 0.02, -0.06, 0.725, 0.127), 0x161210), paint(box(0.045, 0.035, 0.02, 0.06, 0.725, 0.127), 0x161210)]);
  // shirt and shorts, tinted with the side's uniform colour; pockets a shade darker
  G.team = merge([paint(cbox(0.41, 0.3, 0.23, 0, 0.37, 0), 0xffffff), paint(cbox(0.35, 0.26, 0.21, 0, 0.12, 0), 0xf2f2f2), paint(cbox(0.39, 0.22, 0.24, 0, -0.09, 0), 0xe6e6e6), paint(cbox(0.1, 0.09, 0.03, -0.1, 0.4, 0.115), 0xd2d2d2), paint(cbox(0.1, 0.09, 0.03, 0.1, 0.4, 0.115), 0xd2d2d2)]);
  // the side's colour: scarf, shoulder tabs, helmet band
  G.fixed = merge([paint(cbox(0.2, 0.06, 0.2, 0, 0.515, 0.012), 0xffffff), paint(cbox(0.11, 0.03, 0.13, -0.19, 0.53, 0), 0xffffff), paint(cbox(0.11, 0.03, 0.13, 0.19, 0.53, 0), 0xffffff), paint(cbox(0.285, 0.04, 0.285, 0, 0.79, 0.005), 0xffffff)]);
  const kit = (belt, pack) => [paint(cbox(0.4, 0.055, 0.25, 0, 0.0, 0), belt), paint(cbox(0.06, 0.07, 0.03, 0, 0.0, 0.125), 0xb9a25a), paint(cbox(0.27, 0.27, 0.11, 0, 0.34, -0.165), pack), paint(cbox(0.05, 0.3, 0.03, -0.12, 0.36, 0.118), belt), paint(cbox(0.05, 0.3, 0.03, 0.12, 0.36, 0.118), belt)];
  G.helmA = merge([paint(cbox(0.43, 0.035, 0.43, 0, 0.815, 0.005), 0x8d8455), paint(cbox(0.29, 0.1, 0.29, 0, 0.865, 0.005), 0x8d8455), ...kit(0x4a3d28, 0x8a7d4f)]);          // wide flat brim
  G.helmB = merge([paint(cbox(0.31, 0.16, 0.33, 0, 0.85, 0), 0x596058), paint(cbox(0.335, 0.085, 0.2, 0, 0.775, -0.075), 0x596058), ...kit(0x2c2925, 0x6a6b58)]);              // deeper, covering the neck
  G.shin = merge([paint(cbox(0.14, SHN - 0.02, 0.15, 0, -(SHN - 0.04) / 2, 0), 0xffffff), paint(cbox(0.15, 0.13, 0.27, 0, -SHN + 0.05, 0.055), 0x4a3f36)]);
  // guns carried by soldiers: Blockfront 1's own models (without the first-person hands), turned so the barrel points forward (+z)
  const carried = (slot, team) => { const g = buildGun(GUN_FOR[team][slot], team, false).geo; g.rotateY(Math.PI); g.scale(0.9, 0.9, 0.9); return g; };
  G.rifleA = carried('rifle', 'blue'); G.rifleB = carried('rifle', 'red'); G.smgA = carried('smg', 'blue'); G.smgB = carried('smg', 'red');
  G.knife = merge([paint(box(0.03, 0.13, 0.036, 0, -0.01, 0), 0x2b2520), paint(box(0.07, 0.016, 0.03, 0, -0.08, 0), 0x55585c), paint(box(0.012, 0.28, 0.045, 0, -0.225, 0), 0xb9bdc2)]);
  G.tracer = new THREE.BoxGeometry(0.05, 0.05, 2.4).translate(0, 0, -1.2);
  G.puff = cbox(1, 1, 1, 0, 0, 0);
}

export function initDraw(scene) {
  const ww2 = D.ww2 = S.era === 'ww2', G = D.geo = buildShapes(), n = D.max = S.chars.length;
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  const inst = (geo, count, shadow = true) => { const m = new THREE.InstancedMesh(geo, cloth, count); m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
  const Pm = D.parts = { skin: inst(G.skin, n), team: inst(G.team, n), fixed: inst(G.fixed, n), upper: inst(G.upper, n * 2), fore: inst(G.fore, n * 2), thigh: inst(G.thigh, n * 2), shin: inst(G.shin, n * 2) };
  D.one = ww2 ? ['skin', 'team', 'fixed', 'helmA', 'helmB', 'rifleA', 'rifleB', 'smgA', 'smgB', 'knife'] : ['skin', 'team', 'fixed', 'bow', 'knife', 'scythe'];
  for (const k of D.one) if (!Pm[k]) Pm[k] = inst(G[k], n, k !== 'knife');
  const col = new THREE.Color();
  S.chars.forEach((c, i) => {
    Pm.skin.setColorAt(i, col.set(SKINS[c.skin])); Pm.team.setColorAt(i, col.set(ww2 ? UNI[c.team] : TEAM_COL[c.team])); if (ww2) Pm.fixed.setColorAt(i, col.set(TEAM_COL[c.team]));
    for (const k of ['upper', 'fore', 'thigh', 'shin']) { Pm[k].setColorAt(i * 2, col.set(ww2 && k !== 'fore' ? UNI[c.team] : SKINS[c.skin])); Pm[k].setColorAt(i * 2 + 1, col); }   // 1942: sleeves rolled, so forearms stay bare
  });
  for (const k in Pm) if (Pm[k].instanceColor) Pm[k].instanceColor.needsUpdate = true;
  if (ww2) {
    const mk = (geo, mat, count, shadow) => { const m = new THREE.InstancedMesh(geo, mat, count); m.castShadow = shadow; m.receiveShadow = shadow; m.frustumCulled = false; m.matrixAutoUpdate = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; scene.add(m); return m; };
    // the fighters are Blockfront 1's, one welded shape per side, plus a shared propeller and glass canopy
    D.pl = { blue: mk(planeGeo('blue'), cloth, 8, true), red: mk(planeGeo('red'), cloth, 8, true), prop: mk(propGeo(), cloth, 8, false),
      canopy: mk(canopyGeo(), new THREE.MeshStandardMaterial({ color: 0x9fd3f5, transparent: true, opacity: 0.5, roughness: 0.15, metalness: 0.1, depthWrite: false }), 8, false) };
    D.pl.prop.userData.noAO = true; D.pl.canopy.userData.noAO = true;
    D.puffs = []; D.puffM = mk(G.puff, new THREE.MeshBasicMaterial({ fog: false }), 160, false); D.puffM.userData.noAO = true; D.boomSeen = 0;
    for (let i = 0; i < 160; i++) D.puffM.setColorAt(i, col.set(0x222222));
  }
  D.arrows = new THREE.InstancedMesh(ww2 ? G.tracer : G.arrow, ww2 ? new THREE.MeshBasicMaterial({ color: 0xffe7a0, fog: false }) : cloth, 400); if (ww2) D.arrows.userData.noAO = true; D.arrows.frustumCulled = false; D.arrows.matrixAutoUpdate = false; D.arrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage); D.arrows.count = 0; scene.add(D.arrows);
  // banners on the control points
  const pole = new THREE.CylinderGeometry(0.07, 0.09, 8, 6); pole.translate(0, 4, 0);
  const clothG = new THREE.PlaneGeometry(1.7, 2.6, 4, 1); clothG.translate(0.95, 6.5, 0);
  const ringG = new THREE.RingGeometry(0.985, 1, 64); ringG.rotateX(-Math.PI / 2);
  for (const p of S.points) {
    const g = new THREE.Group(); g.position.set(p.x, p.y, p.z);
    const pm = new THREE.Mesh(pole, new THREE.MeshStandardMaterial({ color: 0x5a3f24, roughness: 0.9 })); pm.castShadow = true;
    const cm = new THREE.Mesh(clothG, new THREE.MeshStandardMaterial({ color: 0xe6dcc2, roughness: 0.85, side: THREE.DoubleSide })); cm.castShadow = true;
    const rm = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: 0xe6dcc2, transparent: true, opacity: 0.5, depthWrite: false })); rm.scale.setScalar(p.r); rm.position.y = 0.12; rm.userData.noAO = true;
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'); x.fillStyle = 'rgba(20,18,14,0.75)'; x.beginPath(); x.arc(64, 64, 56, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '600 76px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(p.id, 64, 70);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, fog: false, sizeAttenuation: false })); sp.scale.set(0.045, 0.045, 1); sp.position.y = 10.5; sp.renderOrder = 5; sp.userData.noAO = true;
    g.add(pm, cm, rm, sp); scene.add(g); D.flags.push({ p, cloth: cm, ring: rm, sprite: sp });
  }
  buildViewmodel();
}

// ---- posing soldiers ------------------------------------------------------
const M = { root: new THREE.Matrix4(), body: new THREE.Matrix4(), a: new THREE.Matrix4(), b: new THREE.Matrix4(), t: new THREE.Matrix4(), r: new THREE.Matrix4(), zero: new THREE.Matrix4().makeScale(0, 0, 0) };
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
function joint(out, parent, x, y, z, rx, ry = 0, rz = 0) { _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); M.t.compose(_p.set(x, y, z), _q, _s); return out.multiplyMatrices(parent, M.t); }

function poseChar(c, i) {
  const Pm = D.parts;
  const hide = () => { for (const k of D.one) Pm[k].setMatrixAt(i, M.zero); for (const k of ['upper', 'fore', 'thigh', 'shin']) { Pm[k].setMatrixAt(i * 2, M.zero); Pm[k].setMatrixAt(i * 2 + 1, M.zero); } };
  if (c.isPlayer || (!c.alive && c.deadT > 6)) return hide();
  const run = clamp(c.speed / 7.2, 0, 1), A = run * 0.75, ph = c.phase, sw = Math.sin(ph) * A;
  const fall = c.alive ? 0 : clamp(c.deadT / 0.45, 0, 1);
  // root: feet on the ground, facing the way they look; when hit for the last time they fall onto their back
  _e.set(-fall * 1.5, c.alive ? c.yaw : c.fallYaw, 0, 'YXZ'); _q.setFromEuler(_e);
  M.root.compose(_p.set(c.x, c.y + Math.abs(Math.sin(ph)) * 0.035 * A + fall * 0.12, c.z), _q, _s);
  const aim = c.alive && (c.drawT > 0 || c.swingT > 0) ? 1 : 0;
  joint(M.body, M.root, 0, HIP - run * 0.02, 0, run * 0.14 + (c.weapon && c.target ? 0.1 : 0), aim && c.weapon === 0 ? -0.5 : 0);
  Pm.skin.setMatrixAt(i, M.body); Pm.team.setMatrixAt(i, M.body); Pm.fixed.setMatrixAt(i, M.body);
  if (D.ww2) { Pm.helmA.setMatrixAt(i, c.team === 'blue' ? M.body : M.zero); Pm.helmB.setMatrixAt(i, c.team === 'blue' ? M.zero : M.body); }
  // legs
  for (let s = 0; s < 2; s++) {
    const sg = s ? -1 : 1, th = -sw * sg * 1.05 - A * 0.1, kn = (0.12 + 0.95 * Math.max(0, Math.cos(ph + (s ? Math.PI : 0) - 0.6))) * A * 1.25;
    joint(M.a, M.root, (s ? 1 : -1) * 0.088, HIP - 0.02, 0, th, 0, (s ? -1 : 1) * 0.03); Pm.thigh.setMatrixAt(i * 2 + s, M.a);
    joint(M.b, M.a, 0, -TH, 0, kn + fall * 0); Pm.shin.setMatrixAt(i * 2 + s, M.b);
  }
  // arms: [shoulder pitch, shoulder yaw, elbow]
  const W = c.alive ? WEAPONS[c.weapon] : null, id = W ? W.id : '';
  let L = [sw * 0.9, 0, -0.25 - A * 0.5], R = [-sw * 0.9, 0, -0.25 - A * 0.5];
  if (id === 'bow' && c.drawT > 0) { const k = clamp(c.drawT / 0.7, 0, 1); L = [-1.52, 0.5, -0.05]; R = [-1.35, 0.25 - k * 0.3, -1.3 - k * 0.9]; }
  else if (id === 'bow') L = [L[0] * 0.5 - 0.25, 0, -0.5];
  if (id === 'knife') { const k = c.swingT > 0 ? Math.sin(clamp(1 - c.swingT / 0.31, 0, 1) * Math.PI) : 0; R = [-0.9 - k * 0.55, -0.15, -1.5 + k * 1.35]; }
  if (id === 'scythe') { const k = c.swingT > 0 ? clamp(1 - c.swingT / 0.44, 0, 1) : -1; R = k < 0 ? [-0.75, -0.35, -0.9] : [-1.25, 1.1 - k * 2.3, -0.35]; if (k < 0) L = [-0.6, 0.5, -1.2]; }
  // guns: up at the shoulder when there is someone to shoot at, held low across the body otherwise
  const gun = W && W.kind === 'gun', up = gun && ((c.target && c.target.alive) || c.fireT > 0);
  if (gun) { L = up ? [-1.3, 0.62, -0.3] : [-0.8, 0.8, -0.85]; R = up ? [-0.95, -0.3, -1.3] : [-0.4, -0.25, -1.25]; }
  if (fall) { L = [-0.4, 0, -0.3]; R = [-0.5, 0, -0.2]; }
  joint(M.a, M.body, -SH_X, SH_Y, 0, L[0], L[1], -0.1); Pm.upper.setMatrixAt(i * 2, M.a); joint(M.b, M.a, 0, -UA, 0, L[2]); Pm.fore.setMatrixAt(i * 2, M.b);
  if (Pm.bow) Pm.bow.setMatrixAt(i, id === 'bow' ? joint(M.r, M.b, 0, -FA, 0, 0) : M.zero);
  joint(M.a, M.body, SH_X, SH_Y, 0, R[0], R[1], 0.1); Pm.upper.setMatrixAt(i * 2 + 1, M.a); joint(M.b, M.a, 0, -UA, 0, R[2]); Pm.fore.setMatrixAt(i * 2 + 1, M.b);
  Pm.knife.setMatrixAt(i, id === 'knife' ? joint(M.r, M.b, 0, -FA, 0, 0) : M.zero);
  if (Pm.scythe) Pm.scythe.setMatrixAt(i, id === 'scythe' ? joint(M.r, M.b, 0, -FA, 0, -1.25, 0, 0) : M.zero);
  if (D.ww2) {
    if (gun) { const kick = c.fireT > 0 ? c.fireT * 0.25 : 0; if (up) joint(M.r, M.body, 0.1, 0.41, 0.3 - kick, -kick, 0.04, 0); else joint(M.r, M.body, 0.14, 0.22, 0.26, 0.55, 0.55, 0); }
    const bl = c.team === 'blue';
    Pm.rifleA.setMatrixAt(i, id === 'rifle' && bl ? M.r : M.zero); Pm.rifleB.setMatrixAt(i, id === 'rifle' && !bl ? M.r : M.zero); Pm.smgA.setMatrixAt(i, id === 'smg' && bl ? M.r : M.zero); Pm.smgB.setMatrixAt(i, id === 'smg' && !bl ? M.r : M.zero);
  }
}

// ---- your own arms and weapon ---------------------------------------------
function buildViewmodel() {
  const G = D.geo, cam = gfx.camera, vm = D.vm = { g: new THREE.Group(), sets: [], sway: 0, kick: 0 };
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, color: SKINS[0], roughness: 0.8 }), plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
  const arm = () => new THREE.Mesh(G.fore, skin);
  // bow: held upright in the left hand, the right hand draws the string
  { const g = new THREE.Group(), bow = new THREE.Mesh(G.bow, plain); bow.rotation.set(Math.PI / 2, 0, 0.3); bow.position.set(-0.3, -0.1, -0.74); bow.scale.setScalar(0.82);
    const la = arm(), ra = arm(), ar = new THREE.Mesh(G.arrow, plain); ar.rotation.y = Math.PI; ar.scale.set(0.5, 0.5, 0.85);
    g.add(bow, la, ra, ar); vm.sets.push({ g, bow, la, ra, ar }); }
  { const g = new THREE.Group(), ra = arm(), k = new THREE.Mesh(G.knife, plain); k.scale.setScalar(1.2); g.add(ra, k); vm.sets.push({ g, ra, k }); }
  { const g = new THREE.Group(), ra = arm(), la = arm(), sc = new THREE.Mesh(G.scythe || G.knife, plain); g.add(ra, la, sc); vm.sets.push({ g, ra, la, sc }); }
  if (D.ww2) {   // 1942: Blockfront 1's guns with their hands and sleeves, a set for each side (three for Blue, then three for Red)
    vm.sets.length = 0; const gunMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 });
    for (const team of ['blue', 'red']) for (const slot of ['rifle', 'smg', 'knife']) {
      const m = buildGun(GUN_FOR[team][slot], team, true), g = new THREE.Group(), gun = new THREE.Mesh(m.geo, gunMat), fl = m.fs ? muzzleFlash(m.fs) : null;
      g.scale.setScalar(0.72); if (fl) { fl.position.set(m.mz[0], m.mz[1], m.mz[2]); gun.add(fl); } g.add(gun); vm.sets.push({ g, gun, fl, pos: m.pos, sight: m.sight });
    }
  }
  for (const s of vm.sets) { vm.g.add(s.g); s.g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; o.frustumCulled = false; } }); }
  for (const s of vm.sets) if (s.fl) s.fl.visible = false;
  cam.add(vm.g);
}
// lay a forearm from an elbow point to a hand point (camera space)
const _dn = new THREE.Vector3(0, -1, 0), _ad = new THREE.Vector3();
function armTo(m, ex, ey, ez, hx, hy, hz) {
  _ad.set(hx - ex, hy - ey, hz - ez); const len = _ad.length(); m.position.set(ex, ey, ez); m.quaternion.setFromUnitVectors(_dn, _ad.divideScalar(len)); m.scale.set(0.8, len / FA, 0.8);
}
function poseViewmodel(dt) {
  const vm = D.vm, p = S.player, w = p.weapon, id = WEAPONS[w].id; vm.g.visible = p.alive && !S.over && !p.plane;
  const si = D.ww2 ? w + (p.team === 'red' ? 3 : 0) : w;
  vm.sets.forEach((s, i) => { s.g.visible = i === si; });
  vm.sway = damp(vm.sway, p.speed > 0.1 && p.onGround ? 1 : 0, 8, dt);
  const bob = Math.sin(p.phase) * 0.012 * vm.sway, bob2 = Math.abs(Math.cos(p.phase)) * 0.014 * vm.sway;
  vm.g.position.set(bob, -bob2 - (p.onGround ? 0 : 0.02), 0);
  const s = vm.sets[si];
  if (D.ww2) {   // Blockfront 1 guns: at the hip, or raised to the eye with the right mouse button
    const W = WEAPONS[w], k = p.aimK || 0, kk = p.kickT > 0 ? p.kickT / 0.12 : 0, rl = W.kind === 'gun' && p.reloadT > 0 ? clamp(Math.min(p.reloadT, W.reload - p.reloadT) / 0.3, 0, 1) : 0;
    const sw = W.kind === 'blade' && p.swingT > 0 ? Math.sin(clamp(1 - p.swingT / 0.31, 0, 1) * Math.PI) : 0;
    s.gun.position.set(s.pos[0] * (1 - k), s.pos[1] + (-s.sight - 0.012 - s.pos[1]) * k - rl * 0.28 + sw * 0.05, s.pos[2] + k * 0.1 + kk * 0.035 * (1 - 0.5 * k) - sw * 0.34);
    s.gun.rotation.set(kk * 0.04 * (1 - 0.6 * k) - rl * 0.7 - sw * 0.35, sw * 0.3, rl * 0.25);
    if (s.fl) { const on = p.fireT > 0.085; if (on && !s.fl.visible) { s.fl.rotation.z = Math.random() * 6.28; s.fl.scale.setScalar(0.8 + Math.random() * 0.5); } s.fl.visible = on; }
  } else if (id === 'bow') {
    const k = clamp(p.drawT / WEAPONS[0].drawT, 0, 1), ready = p.coolT <= 0;
    s.ar.visible = ready; s.ar.position.set(-0.262, -0.118 + k * 0.01, -0.72 + k * 0.24);
    armTo(s.la, -0.44, -0.5, -0.52, -0.275, -0.17, -0.735); armTo(s.ra, 0.06, -0.48, -0.36 + k * 0.2, -0.235, -0.135 + k * 0.01, -0.4 + k * 0.24); s.g.rotation.z = -0.12 + k * 0.12; s.g.position.set(k * 0.1, -0.05 + k * 0.06, 0);
  } else if (id === 'knife') {
    const k = p.swingT > 0 ? Math.sin(clamp(1 - p.swingT / 0.31, 0, 1) * Math.PI) : 0;
    s.g.position.set(0, 0, -k * 0.34); s.k.position.set(0.215, -0.185 + k * 0.03, -0.5); s.k.rotation.set(-1.25 - k * 0.3, 0.15, 0.1); armTo(s.ra, 0.38, -0.52, -0.3, 0.215, -0.215 + k * 0.03, -0.47);
  } else {
    const k = p.swingT > 0 ? clamp(1 - p.swingT / 0.44, 0, 1) : -1, a = k < 0 ? 0 : (0.5 - k) * 1.9;
    s.g.rotation.set(0, k < 0 ? 0 : a, k < 0 ? 0 : -0.5 * Math.sin(k * Math.PI)); s.sc.position.set(0.22, -0.2, -0.42); s.sc.rotation.set(-0.95, 0.25, -0.55); armTo(s.ra, 0.42, -0.54, -0.28, 0.225, -0.225, -0.4); armTo(s.la, -0.12, -0.56, -0.3, 0.12, -0.31, -0.37);
  }
}

const _m4 = new THREE.Matrix4(), _z = new THREE.Vector3(0, 0, 1), _d = new THREE.Vector3(), _col = new THREE.Color();
const _spin = new THREE.Matrix4(), _pm = new THREE.Matrix4(), _ps = new THREE.Vector3();
function puff(x, y, z, vx, vy, vz, life, size, fire) { if (D.puffs.length < 160) D.puffs.push({ x, y, z, vx, vy, vz, t: 0, life, size, fire }); }
function drawPlanes(dt) {
  const P = D.pl, cnt = { blue: 0, red: 0 }; let n = 0;
  for (const a of S.planes) {
    if (!a.alive || n >= 8) continue;
    _e.set(-a.pitch, a.yaw, a.roll, 'YXZ'); _q.setFromEuler(_e); _pm.compose(_p.set(a.x, a.y, a.z), _q, _s);
    P[a.team].setMatrixAt(cnt[a.team]++, _pm); P.canopy.setMatrixAt(n, _pm);
    _spin.makeRotationZ(S.time * 38 + n); P.prop.setMatrixAt(n, _m4.multiplyMatrices(_pm, _spin)); n++;
    // a hurt plane trails smoke
    if (a.down || a.hp < 60) { a._pt = (a._pt || 0) + dt; const gap = a.down ? 0.035 : 0.1; while (a._pt > gap) { a._pt -= gap; puff(a.x - Math.sin(a.yaw) * 2, a.y + 0.3, a.z - Math.cos(a.yaw) * 2, (Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2, a.down ? 1.8 : 1.1, a.down ? 1.3 : 0.8, a.down && Math.random() < 0.35); } }
  }
  P.blue.count = cnt.blue; P.red.count = cnt.red; P.prop.count = P.canopy.count = n; for (const k in P) P[k].instanceMatrix.needsUpdate = true;
  for (; D.boomSeen < S.booms.length; D.boomSeen++) { const b = S.booms[D.boomSeen]; for (let i = 0; i < 26; i++) { const an = Math.random() * 6.283, sp = 2 + Math.random() * 9; puff(b.x, b.y + 1, b.z, Math.cos(an) * sp, 3 + Math.random() * 10, Math.sin(an) * sp, 1.6 + Math.random() * 1.6, 1.6 + Math.random() * 1.8, i < 16); } }
  if (D.boomSeen > S.booms.length) D.boomSeen = S.booms.length;
  let m = 0;
  for (let i = D.puffs.length - 1; i >= 0; i--) {
    const f = D.puffs[i]; f.t += dt; if (f.t >= f.life) { D.puffs.splice(i, 1); continue; }
    f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vx *= 1 - dt; f.vz *= 1 - dt; f.vy += (f.fire ? -3 : 0.4) * dt;
    const k = f.t / f.life, sz = f.size * (0.5 + k * 1.3) * (k > 0.75 ? (1 - k) * 4 : 1);
    _m4.compose(_p.set(f.x, f.y, f.z), _q.set(0, 0, 0, 1), _ps.set(sz, sz, sz)); D.puffM.setMatrixAt(m, _m4);
    if (f.fire && k < 0.45) _col.setRGB(1.6, 0.75 - k, 0.15); else { const g = 0.1 + k * 0.16; _col.setRGB(g, g, g); } D.puffM.setColorAt(m, _col); m++;
  }
  D.puffM.count = m; D.puffM.instanceMatrix.needsUpdate = true; D.puffM.instanceColor.needsUpdate = true;
}
export function drawState(dt) {
  S.chars.forEach(poseChar);
  for (const k in D.parts) D.parts[k].instanceMatrix.needsUpdate = true;
  let n = 0;
  for (const a of S.arrows) { if (n >= 400) break; _d.set(a.vx, a.vy, a.vz).normalize(); _q.setFromUnitVectors(_z, _d); _m4.compose(_p.set(a.x, a.y, a.z), _q, _s); D.arrows.setMatrixAt(n++, _m4); }
  D.arrows.count = n; D.arrows.instanceMatrix.needsUpdate = true;
  if (D.ww2) drawPlanes(dt);
  for (const f of D.flags) {
    const p = f.p, c = p.c > 0 ? TEAM_COL.blue : TEAM_COL.red, k = Math.abs(p.c);
    _col.set(0xe6dcc2).lerp(new THREE.Color(c), p.owner ? 1 : k * 0.8); f.cloth.material.color.copy(_col); f.ring.material.color.copy(_col);
    f.cloth.rotation.y = Math.sin(S.time * 1.3 + p.x) * 0.25;
  }
  // camera: the player's eyes
  const p = S.player, cam = gfx.camera;
  if (p.alive && p.plane) {   // flying: the camera sits behind and above the plane, looking where you look
    const a = p.plane, cp = Math.cos(p.pitch), lx = Math.sin(p.yaw) * cp, ly = Math.sin(p.pitch), lz = Math.cos(p.yaw) * cp;
    cam.position.set(a.x - lx * 13, a.y - ly * 13 + 3.2, a.z - lz * 13); cam.rotation.set(p.pitch, p.yaw + Math.PI, 0, 'YXZ'); D.fy = undefined;
  }
  else if (p.alive) { D.eye = damp(D.eye === undefined ? 1.62 : D.eye, p.crouch ? 1.05 : 1.62, 12, dt); D.fy = D.fy === undefined || Math.abs(D.fy - p.y) > 3 ? p.y : damp(D.fy, p.y, p.onGround ? 14 : 60, dt);   // climbing a block is a quick rise, not a jolt
    cam.position.set(p.x, D.fy + D.eye + Math.abs(Math.sin(p.phase)) * 0.03 * D.vm.sway, p.z); cam.rotation.set(p.pitch, p.yaw + Math.PI, 0, 'YXZ'); }
  else { const k = clamp(p.deadT / 1.2, 0, 1); cam.position.set(p.x - Math.sin(p.yaw) * 4 * k, p.y + 1.6 + 2.5 * k, p.z - Math.cos(p.yaw) * 4 * k); cam.rotation.set(-0.45 * k + p.pitch * (1 - k), p.yaw + Math.PI, 0, 'YXZ'); }
  poseViewmodel(dt);
  const fov = p.plane || !p.alive ? 72 : 72 - 26 * (p.aimK || 0); if (gfx.playing && Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
}
