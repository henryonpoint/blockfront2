// The game itself, with no drawing: soldiers, arrows, blades, control points and the computer players.
// step(dt) moves everything forward. It never looks at the clock or the screen, so the same inputs always give the
// same battle. That keeps it testable, and it is the part a host would run when online play is added.
// Numbers follow Blockfront 1 (health 100, headshots double, walk 5.6, run 8.5, jump 7.5, gravity 20, respawn 6 s,
// capture 0.075 a second for each extra soldier up to 4).
import { makeRng, clamp, angDiff, TAU } from './util.js';
import { world, solidAt, stepTo, moveBody, fallBody, clearLine, solidPoint, outside, inWater } from './world.js';

// each weapon has a kind: bow (hold and release), gun (bullets, magazine, reload) or blade (swing)
const SETS = {
  ancient: [
    { id: 'bow', name: 'Bow', key: '1', kind: 'bow', dmgMin: 28, dmgMax: 58, vMin: 34, vMax: 66, drawT: 0.75, cool: 0.35, grav: 11 },
    { id: 'knife', name: 'Knife', key: '2', kind: 'blade', dmg: 34, reach: 2.1, arc: 0.95, cool: 0.36, wind: 0.09 },
    { id: 'scythe', name: 'Scythe', key: '3', kind: 'blade', dmg: 72, reach: 3.0, arc: 1.35, cool: 0.95, wind: 0.22 },
  ],
  ww2: [
    // numbers follow Blockfront 1's rifle and SMG; each side carries its own gun in each slot, as on Blockfront 1's WWII maps
    { id: 'rifle', name: 'Rifle', names: { blue: 'M1 Garand', red: 'StG 44' }, key: '1', kind: 'gun', dmg: 24, v: 240, cool: 0.095, grav: 5, spread: 0.012, mag: 30, reload: 1.8, range: 72, auto: true, kick: 0.006, burst: 3 },
    { id: 'smg', name: 'Submachine gun', names: { blue: 'Thompson', red: 'MP 40' }, key: '2', kind: 'gun', dmg: 17, v: 170, cool: 0.065, grav: 6, spread: 0.026, mag: 35, reload: 1.4, range: 34, auto: true, kick: 0.004, burst: 5 },
    { id: 'knife', name: 'Knife', key: '3', kind: 'blade', dmg: 34, reach: 2.1, arc: 0.95, cool: 0.36, wind: 0.09 },
  ],
};
export const PLANE_GUN = { id: 'plane', dmg: 13, v: 300, cool: 0.09, grav: 3, spread: 0.016 };
// fighter toughness: tuned with test/battle.py so a fighter that flies itself lasts about a minute in the air
const PLANE_HP = 650, PILOT_HP = 900, DOG_CONE = 0.04;
export const WEAPONS = [...SETS.ancient];
export function setEra(era) { S.era = SETS[era] ? era : 'ancient'; WEAPONS.length = 0; WEAPONS.push(...SETS[S.era]); }
export const TEAMS = ['blue', 'red'];
export const DIFFS = { easy: { aim: 0.07, react: 1.5, dmg: 0.6 }, normal: { aim: 0.035, react: 1.0, dmg: 1 }, hard: { aim: 0.02, react: 0.7, dmg: 1.25 } };

export const S = { era: 'ancient', planes: [], booms: [], time: 0, chars: [], arrows: [], points: [], map: null, over: null, player: null, events: [], kills: { blue: 0, red: 0 }, diff: 'normal', perTeam: 20, rng: makeRng(7), nav: null };

// ------------------------------------------------------------------ paths: a coarse grid the computer soldiers plan routes on
const NC = 3;
function buildNav() {
  const nx = Math.floor(world.R * 2 / NC), nz = nx, ok = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = -world.R + (i + 0.5) * NC, z = -world.R + (j + 0.5) * NC, y = solidAt(x, z); ok[j * nx + i] = !inWater(x, z) && !outside(x, z) && !outside(x + 2, z) && !outside(x - 2, z) && !outside(x, z + 2) && !outside(x, z - 2) ? 1 : 0; }
  S.nav = { nx, nz, ok };
}
const cellOf = (x, z) => { const N = S.nav; return clamp(Math.floor((z + world.R) / NC), 0, N.nz - 1) * N.nx + clamp(Math.floor((x + world.R) / NC), 0, N.nx - 1); };
const cellPos = (c) => { const N = S.nav; return { x: -world.R + (c % N.nx + 0.5) * NC, z: -world.R + (Math.floor(c / N.nx) + 0.5) * NC }; };
function nearestOk(c) { const N = S.nav; if (N.reach ? N.reach[c] : N.ok[c]) return c; const ci = c % N.nx, cj = Math.floor(c / N.nx); for (let r = 1; r < 12; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= N.nx || j >= N.nz) continue; if (N.reach ? N.reach[j * N.nx + i] : N.ok[j * N.nx + i]) return j * N.nx + i; } return c; }
// can a soldier actually walk from one cell to the next? Walk the line in small steps with the same rules as real movement.
const _edges = new Map(), _walker = { x: 0, y: 0, z: 0, onGround: true };
function edgeOk(a, b) {
  const k = a * 16384 + b; let v = _edges.get(k); if (v !== undefined) return v;
  const A = cellPos(a), B = cellPos(b), n = Math.ceil(Math.hypot(B.x - A.x, B.z - A.z) / 0.25), dx = (B.x - A.x) / n, dz = (B.z - A.z) / n, w = _walker;
  w.x = A.x; w.z = A.z; w.y = solidAt(A.x, A.z); v = true;
  for (let i = 0; i < n && v; i++) { const f = stepTo(w, w.x + dx, w.z + dz, dx, dz); if (f !== f || w.y - f > 1.2) v = false; else { w.x += dx; w.z += dz; w.y = f; } }
  _edges.set(k, v); return v;
}
// every cell a soldier can walk to from a given spot (so camps, points and goals are only ever put where people can get)
function markReach(x, z) {
  const N = S.nav, reach = new Uint8Array(N.nx * N.nz), start = nearestOk(cellOf(x, z)), q = [start]; reach[start] = 1;
  while (q.length) { const c = q.pop(), ci = c % N.nx, cj = Math.floor(c / N.nx);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if ((!di && !dj) || (di && dj)) continue; const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= N.nx || j >= N.nz) continue; const n = j * N.nx + i; if (reach[n] || !N.ok[n] || !edgeOk(c, n) || !edgeOk(n, c)) continue; reach[n] = 1; q.push(n); } }
  N.reach = reach;
}
const _g = new Float32Array(16384), _f = new Float32Array(16384), _from = new Int32Array(16384), _seen = new Uint16Array(16384), _done = new Uint16Array(16384); let _stamp = 0;
// shortest walkable route between two spots (A*): a list of points to walk through
export function findPath(ax, az, bx, bz) {
  const N = S.nav, start = nearestOk(cellOf(ax, az)), goal = nearestOk(cellOf(bx, bz));
  if (start === goal) return [{ x: bx, z: bz }];
  _stamp++; if (_stamp > 65000) { _seen.fill(0); _done.fill(0); _stamp = 1; }
  const heap = [start]; _g[start] = 0; _f[start] = 0; _from[start] = -1; _seen[start] = _stamp;
  const gi = goal % N.nx, gj = Math.floor(goal / N.nx);
  const push = c => { let i = heap.length; heap.push(c); while (i > 0) { const p = (i - 1) >> 1; if (_f[heap[p]] <= _f[c]) break; heap[i] = heap[p]; i = p; } heap[i] = c; };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let l = i * 2 + 1; if (l >= heap.length) break; if (l + 1 < heap.length && _f[heap[l + 1]] < _f[heap[l]]) l++; if (_f[heap[l]] >= _f[last]) break; heap[i] = heap[l]; i = l; } heap[i] = last; } return top; };
  let found = false, guard = 0;
  while (heap.length && guard++ < 80000) {
    const c = pop(); if (c === goal) { found = true; break; }
    if (_done[c] === _stamp) continue; _done[c] = _stamp;
    const ci = c % N.nx, cj = Math.floor(c / N.nx);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= N.nx || j >= N.nz) continue;
      const n = j * N.nx + i; if (!N.ok[n]) continue;
      const dist = di && dj ? 1.414 : 1, g = _g[c] + dist; if (_seen[n] === _stamp && g >= _g[n]) continue;
      if (!edgeOk(c, n)) continue;
      if (di && dj && (!N.ok[cj * N.nx + i] || !N.ok[j * N.nx + ci] || !edgeOk(c, cj * N.nx + i) || !edgeOk(c, j * N.nx + ci))) continue;   // no cutting corners
      _seen[n] = _stamp; _g[n] = g; _from[n] = c; _f[n] = g + Math.hypot(i - gi, j - gj) * 1.05; push(n);
    }
  }
  if (!found) return [{ x: bx, z: bz }];
  const out = [{ x: bx, z: bz }]; for (let c = _from[goal]; c !== -1 && c !== start; c = _from[c]) out.push(cellPos(c));
  return out.reverse();
}

// ------------------------------------------------------------------ setting up a battle
export function startBattle(map, opts = {}) {
  S.map = map; S.time = 0; S.over = null; S.chars = []; S.planes = []; S.booms = []; S.arrows = []; S.events = []; S.kills = { blue: 0, red: 0 };
  S.perTeam = opts.perTeam || 12; S.diff = opts.diff || 'normal'; S.rng = makeRng(opts.seed || 20260);
  if (!S.nav) { buildNav(); markReach(map.bases.blue.x, map.bases.blue.z); }
  // points sit on the nearest spot people can actually reach
  S.points = map.points.map(p => { const c = cellPos(nearestOk(cellOf(p.x, p.z))), far = Math.hypot(c.x - p.x, c.z - p.z) > 2.5; const x = far ? c.x : p.x, z = far ? c.z : p.z; return { ...p, x, z, y: solidAt(x, z), c: 0, owner: null, n: { blue: 0, red: 0 } }; });
  for (const t of TEAMS) { const b = map.bases[t]; b.y = solidAt(b.x, b.z); }
  const ww2 = S.era === 'ww2', roles = ww2 ? ['rifle', 'rifle', 'smg', 'rifle'] : ['bow', 'bow', 'knife', 'scythe'];
  let id = 0;
  for (const team of TEAMS) for (let i = 0; i < S.perTeam; i++) {
    const c = { id: id++, team, isPlayer: false, role: roles[i % 4], weapon: 0, x: 0, y: 0, z: 0, vy: 0, onGround: true, yaw: 0, pitch: 0, hp: 100, alive: false, respawnT: 0.2 + i * 0.08, shieldT: 0,
      coolT: 0, swingT: 0, swingW: 1, drawT: 0, speed: 0, phase: i * 1.7, deadT: 9, path: [], goal: null, goalT: 0, thinkT: i * 0.05, target: null, stuckT: 0, detourT: 0, detour: 0, lx: 0, lz: 0, side: (i % 5 - 2) * 1.6, skin: i % 4, kills: 0 };
    c.weapon = ww2 ? (c.role === 'smg' ? 1 : 0) : c.role === 'bow' ? 0 : c.role === 'knife' ? 1 : 2;
    S.chars.push(c);
  }
  const pt = opts.playerTeam || 'blue';
  S.player = S.chars.find(c => c.team === pt); S.player.isPlayer = true; S.player.canFall = true; S.player.role = 'player'; S.player.weapon = 0; S.player.respawnT = 0;
  for (const c of S.chars) if (!c.isPlayer && c.respawnT <= 0.3) spawn(c);
  spawn(S.player);
  if (ww2) for (const team of TEAMS) for (let i = 0; i < 2; i++) addPlane(team, 5 + i * 11 + (team === 'red' ? 3 : 0));
}
function spawn(c) {
  const b = S.map.bases[c.team], r = S.rng;
  for (let k = 0; k < 40; k++) { const x = b.x + r.range(-b.r, b.r), z = b.z + r.range(-b.r, b.r), y = solidAt(x, z); if (Math.abs(y - b.y) < 0.6 && !outside(x, z) && !inWater(x, z)) { c.x = x; c.z = z; break; } }
  c.y = solidAt(c.x, c.z); c.vy = 0; c.onGround = true; c.hp = 100; c.alive = true; c.shieldT = 2.5; c.yaw = b.face; c.pitch = 0; c.coolT = 0.5; c.swingT = 0; c.drawT = 0; c.path = []; c.goal = null; c.target = null; c.deadT = 0; c.lx = c.x; c.lz = c.z; c.plane = null; c.ammo = WEAPONS.map(w => w.mag || 0); c.reloadT = 0; c.burst = 0;
  if (c.isPlayer) S.events.push({ t: 'spawn' });
}

// ------------------------------------------------------------------ hurting things
export function damage(c, amount, by, head) {
  if (!c.alive || S.over || c.shieldT > 0) return;
  if (by && by.team === c.team) return;
  if (by && !by.isPlayer && c.isPlayer) amount *= DIFFS[S.diff].dmg;
  if (head) amount *= 2;
  c.hp -= amount; c.hurtT = 0.25;
  if (c.isPlayer) S.events.push({ t: 'hurt', from: by ? { x: by.x, z: by.z } : null });
  if (by && (by.isPlayer || by.pilot)) S.events.push({ t: 'hit', head, kill: c.hp <= 0 });
  if (c.hp <= 0) {
    c.alive = false; c.deadT = 0; c.respawnT = c.isPlayer ? 6 : S.rng.range(7, 10); c.drawT = 0; c.fallYaw = by ? Math.atan2(c.x - by.x, c.z - by.z) : c.yaw;
    if (by) { by.kills++; S.kills[by.team]++; }
    S.events.push({ t: 'kill', who: c.id, by: by ? by.id : -1, head: !!head, x: c.x, y: c.y, z: c.z });
  }
}
function melee(c, w) {
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); let hitAny = false;
  for (const o of S.chars) {
    if (!o.alive || o.team === c.team) continue;
    const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz); if (d > w.reach + 0.35 || Math.abs(o.y - c.y) > 2) continue;
    if (d > 0.5 && Math.abs(angDiff(c.yaw, Math.atan2(dx, dz))) > w.arc) continue;
    damage(o, w.dmg, c, false); hitAny = true; if (w.id === 'knife') break;
  }
  S.events.push({ t: 'swing', id: c.id, w: w.id, hit: hitAny, x: c.x + fx, y: c.y + 1.3, z: c.z + fz });
}
// let an arrow fly from a soldier's bow. power 0..1 is how far the string was drawn.
export function shoot(c, power, yaw = c.yaw, pitch = c.pitch) {
  const w = WEAPONS[0], v = w.vMin + (w.vMax - w.vMin) * power, cp = Math.cos(pitch);
  const dx = Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = Math.cos(yaw) * cp;
  S.arrows.push({ x: c.x + dx * 0.6, y: c.y + (c.isPlayer ? 1.55 : 1.45) + dy * 0.6, z: c.z + dz * 0.6, vx: dx * v, vy: dy * v, vz: dz * v, team: c.team, by: c, dmg: w.dmgMin + (w.dmgMax - w.dmgMin) * power, life: 6, stuck: 0, g: w.grav });
  c.coolT = w.cool; S.events.push({ t: 'shot', id: c.id, x: c.x, y: c.y + 1.4, z: c.z });
}
// a bullet from a gun (a soldier's or a plane's): fast, nearly flat, gone when it hits something
export function fireGun(c, w, yaw = c.yaw, pitch = c.pitch, up = c.isPlane ? 0 : c.isPlayer ? 1.55 : 1.4, out = c.isPlane ? 4.5 : 0.9) {
  const r = S.rng, sp = w.spread * (c.aimK ? 1 - 0.65 * c.aimK : 1); yaw += (r() - 0.5) * 2 * sp; pitch += (r() - 0.5) * 2 * sp;   // steadier when you look down the sights
  const cp = Math.cos(pitch), dx = Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = Math.cos(yaw) * cp;
  S.arrows.push({ x: c.x + dx * out, y: c.y + up + dy * out, z: c.z + dz * out, vx: dx * w.v, vy: dy * w.v, vz: dz * w.v, team: c.team, by: c, dmg: w.dmg, life: 1.5, stuck: 0, g: w.grav, b: 1 });
  c.coolT = w.cool; c.fireT = 0.14; S.events.push({ t: 'gun', w: w.id, id: c.id, x: c.x, y: c.y + up, z: c.z });
}
function stepArrows(dt) {
  for (let i = S.arrows.length - 1; i >= 0; i--) {
    const a = S.arrows[i];
    if (a.stuck) { a.stuck -= dt; if (a.stuck <= 0) S.arrows.splice(i, 1); continue; }
    a.life -= dt; if (a.life <= 0) { S.arrows.splice(i, 1); continue; }
    const sp = Math.hypot(a.vx, a.vy, a.vz), n = Math.max(1, Math.ceil(sp * dt / 0.6)), h = dt / n; let done = false;
    for (let k = 0; k < n && !done; k++) {
      a.vy -= a.g * h; a.x += a.vx * h; a.y += a.vy * h; a.z += a.vz * h;
      for (const o of S.chars) {
        if (!o.alive || o.team === a.team || o.plane) continue;
        const dy = a.y - o.y; if (dy < 0 || dy > 1.85) continue;
        if ((a.x - o.x) * (a.x - o.x) + (a.z - o.z) * (a.z - o.z) > 0.16) continue;
        damage(o, a.dmg, a.by, dy > 1.5); S.arrows.splice(i, 1); done = true; break;
      }
      if (!done && a.b) {   // bullets: planes can be hit, nothing sticks, and the open sky past the island's edge is not a wall
        for (const o of S.planes) { if (!o.alive || o.down || o.team === a.team) continue; const ex = a.x - o.x, ey = a.y - o.y, ez = a.z - o.z; if (ex * ex + ey * ey + ez * ez < 8) { hitPlane(o, a.dmg, a.by); S.arrows.splice(i, 1); done = true; break; } }
        if (!done && solidPoint(a.x, a.y, a.z)) { S.arrows.splice(i, 1); done = true; if (a.y > -15) S.events.push({ t: 'ping', x: a.x, y: a.y, z: a.z }); }
      }
      else if (!done && (solidPoint(a.x, a.y, a.z) || outside(a.x, a.z, 0))) { a.stuck = 14; done = true; S.events.push({ t: 'thud', x: a.x, y: a.y, z: a.z }); }
    }
  }
}

// ------------------------------------------------------------------ the player
// input: { mx, mz (-1..1), run, crouch, jump, fire (held), weapon (index or -1) }; look angles are set directly on the player
export function stepPlayer(p, inp, dt) {
  if (!p.alive) return;
  if (S.era === 'ww2' && inp.plane) { togglePlane(p); if (!p.alive) return; }
  if (p.plane) return stepPilot(p, p.plane, inp, dt);
  if (inp.weapon >= 0 && inp.weapon < WEAPONS.length && inp.weapon !== p.weapon && p.drawT === 0) { p.weapon = inp.weapon; p.coolT = Math.max(p.coolT, 0.25); p.reloadT = 0; }
  const w = WEAPONS[p.weapon];
  p.aimK = (p.aimK || 0) + ((inp.aim && w.kind === 'gun' && !(p.reloadT > 0) ? 1 : 0) - (p.aimK || 0)) * Math.min(1, dt * 12);   // right mouse: look down the sights
  const len = Math.hypot(inp.mx, inp.mz), sp = (inp.crouch ? 2.8 : inp.run && inp.mz > 0 && p.aimK < 0.5 ? 8.5 : 5.6) * (p.drawT > 0 ? 0.55 : 1) * (1 - 0.4 * p.aimK);
  p.crouch = !!inp.crouch;
  if (len > 0.01) {
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), mx = (inp.mz * s - inp.mx * c) / Math.max(1, len), mz = (inp.mz * c + inp.mx * s) / Math.max(1, len);
    moveBody(p, mx * sp * dt, mz * sp * dt); p.speed = sp * Math.min(1, len); p.phase += dt * sp * 1.25;
  } else p.speed = 0;
  if (inp.jump && p.onGround) { p.vy = 7.5; p.onGround = false; }
  fallBody(p, dt);
  if (p.y < -12) { p.shieldT = 0; damage(p, 999, null); return; }   // fell off the edge of the island
  if (p.coolT > 0) p.coolT -= dt;
  if (p.kickT > 0) p.kickT -= dt; if (p.fireT > 0) p.fireT -= dt;
  if (w.kind === 'gun') {
    p.drawT = 0;
    if (p.reloadT > 0) { p.reloadT -= dt; if (p.reloadT <= 0) p.ammo[p.weapon] = w.mag; }
    else if ((inp.reload && p.ammo[p.weapon] < w.mag) || p.ammo[p.weapon] <= 0) { p.reloadT = w.reload; S.events.push({ t: 'reload' }); }
    else if (inp.fire && p.coolT <= 0) { fireGun(p, w); p.ammo[p.weapon]--; p.kickT = 0.12; p.pitch = Math.min(1.45, p.pitch + w.kick * (1 - 0.4 * p.aimK)); }
  } else if (w.kind === 'bow') {
    if (inp.fire && p.coolT <= 0) p.drawT = Math.min(w.drawT, p.drawT + dt);
    else if (!inp.fire && p.drawT > 0) { if (p.drawT > 0.12) shoot(p, clamp(p.drawT / w.drawT, 0.15, 1)); p.drawT = 0; }
  } else {
    p.drawT = 0;
    if (inp.fire && p.coolT <= 0 && p.swingT <= 0) { p.swingT = w.wind + 0.22; p.swingW = p.weapon; p.pend = w.wind; p.coolT = w.cool; }
  }
}
function stepSwing(c, dt) {
  if (c.swingT > 0) { c.swingT -= dt; if (c.pend !== undefined && c.pend >= 0) { c.pend -= dt; if (c.pend < 0) { c.pend = undefined; melee(c, WEAPONS[c.swingW]); } } }
}

// ------------------------------------------------------------------ the computer soldiers
function pickGoal(c) {
  const r = S.rng; let best = null, bs = -1e9;
  for (const p of S.points) {
    const d = Math.hypot(p.x - c.x, p.z - c.z); let s = -d * 0.012 + r() * 1.2;
    if (p.owner !== c.team) s += 1.4; if (p.owner && p.owner !== c.team) s += 0.6; if (p.n[c.team === 'blue' ? 'red' : 'blue'] > 0) s += 1.0; if (p.high) s += 0.35;   // the top of the pyramid is worth the climb
    if (s > bs) { bs = s; best = p; }
  }
  c.goal = best; c.goalT = r.range(14, 26);
  const a = r() * TAU, rr = best.r * 0.6 * Math.sqrt(r()), gx = best.x + Math.cos(a) * rr, gz = best.z + Math.sin(a) * rr;
  c.path = findPath(c.x, c.z, gx, gz);
}
function think(c) {
  const D = DIFFS[S.diff]; let best = null, bd = S.era === 'ww2' ? 85 : 60;
  for (const o of S.chars) { if (!o.alive || o.team === c.team || o.plane) continue; const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < bd && Math.abs(o.y - c.y) < 30) { bd = d; best = o; } }
  if (best && !clearLine(c.x, c.y + 1.5, c.z, best.x, best.y + 1.2, best.z)) best = bd < 4 ? best : null;
  if (best && c.target !== best) c.reactT = (best.isPlayer ? D.react : 1) * S.rng.range(0.25, 0.55);
  c.target = best; c.tdist = bd;
  if (!c.goal || c.goalT <= 0 || c.goal.owner === c.team && c.goal.c * (c.team === 'blue' ? 1 : -1) >= 1 && S.rng() < 0.5) pickGoal(c);
}
function stepNpc(c, dt) {
  c.thinkT -= dt; c.goalT -= dt; if (c.thinkT <= 0) { c.thinkT = 0.35 + S.rng() * 0.25; think(c); }
  if (c.coolT > 0) c.coolT -= dt; if (c.reactT > 0) c.reactT -= dt; if (c.fireT > 0) c.fireT -= dt;
  let tx = null, tz = null, run = true, want = 0;
  const t = c.target && c.target.alive && !c.target.plane ? c.target : null;
  // following the planned route: drop the steps already reached (really reached: same level, not just near it)
  const route = () => {
    while (c.path.length > 1 && Math.hypot(c.path[0].x - c.x, c.path[0].z - c.z) < 1.8 && Math.abs(solidAt(c.path[0].x, c.path[0].z) - c.y) < 1.6) c.path.shift();
    if (c.path.length) { const wp = c.path[0]; if (Math.hypot(wp.x - c.x, wp.z - c.z) > (c.path.length > 1 ? 1 : 1.6)) { tx = wp.x; tz = wp.z; } run = c.path.length > 1 || Math.hypot(wp.x - c.x, wp.z - c.z) > 12; }
  };
  if (t && S.era === 'ww2') {
    const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz), face = Math.atan2(dx, dz), smg = c.role === 'smg';
    c.yaw += clamp(angDiff(c.yaw, face), -7 * dt, 7 * dt); c.drawT = 0;
    if (d < 2.6) {   // close enough for the knife
      c.weapon = 2; const w = WEAPONS[2];
      if (d > w.reach * 0.75) { tx = t.x; tz = t.z; }
      if (d < w.reach && c.coolT <= 0 && c.reactT <= 0 && c.swingT <= 0 && Math.abs(angDiff(c.yaw, face)) < 0.5) { c.swingT = w.wind + 0.22; c.swingW = 2; c.pend = w.wind; c.coolT = w.cool * S.rng.range(1.25, 1.9); }
    } else {
      c.weapon = smg ? 1 : 0; const w = WEAPONS[c.weapon], far = d > w.range * (smg ? 0.6 : 0.42);
      // far off: keep walking the route (or close in) and fire on the move; nearer: stand and fight
      if (far) { route(); if (tx === null && d > w.range * 0.9) { tx = t.x; tz = t.z; } run = smg; }
      if (c.coolT <= 0 && c.reactT <= 0 && d < w.range && Math.abs(angDiff(c.yaw, face)) < 0.2) {
        const err = DIFFS[S.diff].aim * (t.isPlayer ? 1 : 1.3) * (far ? 1.7 : 1) * (smg ? 1.5 : 1), dy = (t.y + 1.1) - (c.y + 1.4);
        fireGun(c, w, face + (S.rng() - 0.5) * 2 * err, Math.atan2(dy, d) + (w.grav * d) / (2 * w.v * w.v) + (S.rng() - 0.5) * 2 * err);
        if (++c.burst >= w.burst) { c.burst = 0; c.coolT = smg ? S.rng.range(0.8, 1.5) : S.rng.range(1.1, 1.9); }   // short bursts, then a pause
      }
    }
  } else if (t) {
    const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz), face = Math.atan2(dx, dz);
    c.yaw += clamp(angDiff(c.yaw, face), -7 * dt, 7 * dt);
    const useBow = c.role === 'bow' && d > 5.5;
    c.weapon = useBow ? 0 : c.role === 'scythe' ? 2 : 1;
    if (useBow) {
      // stand (or drift sideways) and shoot: aim up a little for the drop, with some error
      want = 0; c.drawT = Math.min(0.75, c.drawT + dt);
      if (d > 34) { tx = t.x; tz = t.z; run = false; }
      if (c.coolT <= 0 && c.reactT <= 0 && c.drawT >= 0.7 && Math.abs(angDiff(c.yaw, face)) < 0.2) {
        const w = WEAPONS[0], v = w.vMax * 0.96, err = DIFFS[S.diff].aim * (t.isPlayer ? 1 : 1.3), dy = (t.y + 1.15) - (c.y + 1.45);
        const pitch = Math.atan2(dy, d) + (w.grav * d) / (2 * v * v) + (S.rng() - 0.5) * 2 * err;
        shoot(c, 0.95, face + (S.rng() - 0.5) * 2 * err, pitch); c.coolT = S.rng.range(1.2, 2.0); c.drawT = 0;
      }
    } else {
      c.drawT = 0; const w = WEAPONS[c.weapon];
      if (d > w.reach * 0.75) { tx = t.x; tz = t.z; }
      if (d < w.reach && c.coolT <= 0 && c.reactT <= 0 && c.swingT <= 0 && Math.abs(angDiff(c.yaw, face)) < 0.5) { c.swingT = w.wind + 0.22; c.swingW = c.weapon; c.pend = w.wind; c.coolT = w.cool * S.rng.range(1.25, 1.9); }
    }
  } else {
    c.drawT = 0; if (S.era === 'ww2' && c.weapon === 2) c.weapon = c.role === 'smg' ? 1 : 0;
    route();
  }
  if (tx !== null) {
    let dir = Math.atan2(tx - c.x, tz - c.z);
    if (c.detourT > 0) { c.detourT -= dt; dir += c.detour; }
    if (!t) c.yaw += clamp(angDiff(c.yaw, dir), -6 * dt, 6 * dt);
    const sp = run ? 6.4 : 4.0;
    moveBody(c, Math.sin(dir) * sp * dt, Math.cos(dir) * sp * dt); c.speed = sp; c.phase += dt * sp * 1.25;
    // not getting anywhere: go round, hop a low block, and if it keeps happening plan a fresh route
    c.stuckT += dt;
    if (c.stuckT > 0.7) { const prog = Math.hypot(c.x - c.lx, c.z - c.lz); c.lx = c.x; c.lz = c.z; c.stuckT = 0;
      if (prog < sp * 0.7 * 0.3) { c.jams = (c.jams || 0) + 1; c.detour = (S.rng() < 0.5 ? 1 : -1) * S.rng.range(1.0, 1.7); c.detourT = 0.9; if (c.onGround && c.jams % 2 === 0) { c.vy = 7.5; c.onGround = false; } if (c.jams > 4) { c.jams = 0; c.goal = null; c.goalT = 0; } }
      else c.jams = 0; }
  } else c.speed = 0;
  fallBody(c, dt);
}

// ------------------------------------------------------------------ fighter planes (1942 only)
// Two a side fly themselves: they patrol, chase enemy planes and dive on enemy soldiers. You can take one up from your camp.
const groundAt = (x, z) => Math.max(solidAt(x, z), world.waterY);
function addPlane(team, wait, human) {
  const a = { id: 1000 + S.planes.length, isPlane: true, human: !!human, team, alive: false, down: false, hp: 0, respawnT: wait, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, sp: 40, coolT: 0, fireT: 0,
    mode: 'patrol', wp: null, tgt: null, thinkT: 0, modeT: 0, dogCool: 0, kills: 0, shots: 0, downs: 0, minClear: 1e9, spin: 0, lastBy: null };
  S.planes.push(a); return a;
}
function launch(a) {
  const b = S.map.bases[a.team], ang = Math.atan2(b.x, b.z) + S.rng.range(-0.4, 0.4);
  a.x = Math.sin(ang) * 185; a.z = Math.cos(ang) * 185; a.y = S.rng.range(62, 78); a.yaw = ang + Math.PI; a.pitch = 0; a.roll = 0; a.sp = 27; a.hp = a.maxHp = PLANE_HP; a.alive = true; a.down = false; a.mode = 'patrol'; a.wp = null; a.tgt = null; a.lastBy = null;
}
function hitPlane(a, dmg, by) {
  if (!a.alive || a.down || (by && by.team === a.team)) return;
  a.hp -= dmg; a.lastBy = by; if (by && by.isPlayer) S.events.push({ t: 'hit', kill: a.hp <= 0 });
  if (a.hp <= 0) { a.down = true; a.downs++; a.spin = S.rng() < 0.5 ? 1 : -1; if (by) { by.kills++; S.kills[by.team]++; } S.events.push({ t: 'planedown', team: a.team, byTeam: by ? by.team : null, byYou: !!(by && (by.isPlayer || by.pilot)) }); }
}
// turn the nose toward a point, no faster than the plane can turn; the wings bank with the turn
function flyTo(a, tx, ty, tz, dt, rate = 1.0, lo = -0.55, hi = 0.5) {
  const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz), dyaw = clamp(angDiff(a.yaw, Math.atan2(dx, dz)), -rate * dt, rate * dt);
  a.yaw += dyaw; a.roll += (clamp(-dyaw / dt * 1.1, -1.15, 1.15) - a.roll) * Math.min(1, dt * 3.5);
  a.pitch += clamp(clamp(Math.atan2(ty - a.y, Math.max(d, 1)), lo, hi) - a.pitch, -0.9 * dt, 0.9 * dt);
}
const noseOff = (a, tx, ty, tz) => { const dx = tx - a.x, dy = ty - a.y, dz = tz - a.z, d = Math.hypot(dx, dy, dz) || 1, cp = Math.cos(a.pitch); return Math.acos(clamp((dx * Math.sin(a.yaw) * cp + dy * Math.sin(a.pitch) + dz * Math.cos(a.yaw) * cp) / d, -1, 1)); };
function crash(a) {
  a.alive = false; a.respawnT = a.human ? 1e9 : S.rng.range(16, 24); S.events.push({ t: 'boom', x: a.x, y: a.y, z: a.z }); S.booms.push({ x: a.x, y: a.y, z: a.z });
  if (a.pilot) { const p = a.pilot; p.plane = null; a.pilot = null; p.x = a.x; p.z = a.z; p.y = groundAt(a.x, a.z); p.shieldT = 0; damage(p, 999, a.lastBy && a.lastBy.team !== p.team ? a.lastBy : null); S.planes.splice(S.planes.indexOf(a), 1); }
}
function movePlane(a, dt) {
  const cp = Math.cos(a.pitch); a.x += Math.sin(a.yaw) * cp * a.sp * dt; a.y += Math.sin(a.pitch) * a.sp * dt; a.z += Math.cos(a.yaw) * cp * a.sp * dt;
  const clear = a.y - groundAt(a.x, a.z); if (!a.down && clear < a.minClear) a.minClear = clear;
  if (clear < 0.8) crash(a);
}
function planeThink(a) {
  const r = S.rng; let foe = null, fd = 170;
  for (const o of S.planes) { if (!o.alive || o.down || o.team === a.team) continue; const d = Math.hypot(o.x - a.x, o.y - a.y, o.z - a.z); if (d < fd) { fd = d; foe = o; } }
  if (foe && a.dogCool <= 0) { if (a.mode !== 'dog') a.modeT = 12; a.mode = 'dog'; a.tgt = foe; return; }
  if (a.mode === 'dog') { a.mode = 'patrol'; a.tgt = null; }
  if (a.mode === 'patrol' && a.modeT <= 0 && r() < 0.5) {   // look for soldiers to dive on: far enough off to line up, and not sheltered right under the pyramid's face
    let best = null, bs = 1e9;
    for (const o of S.chars) { if (!o.alive || o.team === a.team || o.plane || o.shieldT > 0) continue; const d = Math.hypot(o.x - a.x, o.z - a.z); if (d < 70 || d > 260) continue; const s = d + r() * 80; if (s < bs) { bs = s; best = o; } }
    if (best) { a.mode = 'strafe'; a.tgt = best; a.modeT = 9; }
  }
}
function stepPlanes(dt, inp) {
  for (let i = S.planes.length - 1; i >= 0; i--) {
    const a = S.planes[i];
    if (!a.alive) { if (!S.over) { a.respawnT -= dt; if (a.respawnT <= 0) launch(a); } continue; }
    if (a.coolT > 0) a.coolT -= dt; if (a.fireT > 0) a.fireT -= dt;
    if (a.down) { a.pitch = Math.max(-1.1, a.pitch - 0.7 * dt); a.roll += a.spin * 2.2 * dt; a.yaw += a.spin * 0.25 * dt; a.sp = Math.min(44, a.sp + 6 * dt); movePlane(a, dt); continue; }
    if (a.pilot) { movePlane(a, dt); continue; }   // flown by the player: steered in stepPilot
    if (S.over) { flyTo(a, a.x + Math.sin(a.yaw) * 100, 80, a.z + Math.cos(a.yaw) * 100, dt); movePlane(a, dt); continue; }
    a.thinkT -= dt; a.modeT -= dt; a.dogCool -= dt; if (a.mode === 'dog' && a.modeT <= 0) { a.mode = 'climb'; a.modeT = 3; a.dogCool = 7; }   // a chase that goes nowhere is broken off
    if (a.thinkT <= 0) { a.thinkT = 0.5; planeThink(a); }
    let tx, ty, tz, fire = false; const t = a.tgt;
    if (a.mode === 'dog' && t && t.alive && !t.down) {
      const d = Math.hypot(t.x - a.x, t.y - a.y, t.z - a.z), lead = d / PLANE_GUN.v, cp = Math.cos(t.pitch);
      tx = t.x + Math.sin(t.yaw) * cp * t.sp * lead; ty = t.y + Math.sin(t.pitch) * t.sp * lead; tz = t.z + Math.cos(t.yaw) * cp * t.sp * lead;
      fire = d < 140 && noseOff(a, tx, ty, tz) < DOG_CONE; if (d < 22) { ty += 25; }
    } else if (a.mode === 'strafe' && t && t.alive && !t.plane && a.modeT > 0) {
      const d = Math.hypot(t.x - a.x, t.z - a.z); tx = t.x; ty = t.y + 1; tz = t.z;
      fire = d < 150 && noseOff(a, tx, ty, tz) < 0.06;
      if (d < 34) { a.mode = 'climb'; a.modeT = 4; }
    } else if (a.mode === 'climb') {
      tx = a.x + Math.sin(a.yaw) * 150; tz = a.z + Math.cos(a.yaw) * 150; ty = 78; if (a.modeT <= 0) { a.mode = 'patrol'; a.modeT = S.rng.range(3, 7); a.wp = null; }
    } else {
      if (a.mode !== 'patrol') { a.mode = 'patrol'; a.modeT = S.rng.range(2, 5); a.wp = null; } a.tgt = null;
      if (!a.wp || Math.hypot(a.wp.x - a.x, a.wp.z - a.z) < 45) { const ang = S.rng() * TAU, rr = S.rng.range(30, 125); a.wp = { x: Math.cos(ang) * rr, z: Math.sin(ang) * rr, y: S.rng.range(58, 80) }; }
      tx = a.wp.x; ty = a.wp.y; tz = a.wp.z;
    }
    // never fly into the ground: look ahead along the nose and pull up in good time
    const cp = Math.cos(a.pitch), fx = Math.sin(a.yaw) * cp, fy = Math.sin(a.pitch), fz = Math.cos(a.yaw) * cp; let danger = false;
    for (const s of [0.5, 1.1, 1.8, 2.6]) { const L = a.sp * s; if (a.y + Math.min(fy, 0) * L - groundAt(a.x + fx * L, a.z + fz * L) < 11) { danger = true; break; } }
    if (danger) { a.pitch = Math.min(0.62, a.pitch + 1.9 * dt); a.roll *= 1 - Math.min(1, dt * 3); if (a.mode === 'strafe') { a.mode = 'climb'; a.modeT = 3; } }
    else flyTo(a, tx, Math.min(ty, 105), tz, dt, 1.0, -0.55, a.y > 112 ? -0.05 : 0.5);   // and nobody climbs out of the battle
    if (fire && a.coolT <= 0 && !danger) { fireGun(a, PLANE_GUN, a.yaw, a.pitch); a.shots++; }
    movePlane(a, dt);
  }
}
// the player and planes: F at your own camp takes a fighter up; F again brings you back to camp
function togglePlane(p) {
  if (p.plane) { const a = p.plane; a.pilot = null; p.plane = null; S.planes.splice(S.planes.indexOf(a), 1); spawn(p); return; }
  const b = S.map.bases[p.team]; if (Math.hypot(p.x - b.x, p.z - b.z) > b.r + 14) { S.events.push({ t: 'say', text: 'Planes take off from your own camp. Go back there and press F.' }); return; }
  const a = addPlane(p.team, 0, true), ang = Math.atan2(-b.x, -b.z);
  a.x = b.x - Math.sin(ang) * 45; a.z = b.z - Math.cos(ang) * 45; a.y = b.y + 50; a.yaw = ang; a.pitch = 0; a.roll = 0; a.sp = 27; a.hp = a.maxHp = PILOT_HP;   // the plane you fly is tougher than the ones that fly themselves
  a.alive = true; a.down = false; a.pilot = p; a.kills = 0;
  p.plane = a; p.aimK = 0; p.yaw = ang; p.pitch = -0.25; p.drawT = 0; p.speed = 0; S.events.push({ t: 'say', text: 'You are flying. The plane follows where you look. Click to fire, W and S for speed, F to return to camp.' });
}
function stepPilot(p, a, inp, dt) {
  if (a.down) { p.x = a.x; p.y = a.y; p.z = a.z; return; }
  const cp = Math.cos(p.pitch), out = Math.hypot(a.x, a.z) > 215;
  if (out) flyTo(a, 0, 70, 0, dt, 1.3); else flyTo(a, a.x + Math.sin(p.yaw) * cp * 300, a.y + Math.sin(p.pitch) * 300, a.z + Math.cos(p.yaw) * cp * 300, dt, 1.5, -0.95, 0.85);
  a.sp += ((inp.mz > 0 ? 36 : inp.mz < 0 ? 19 : 27) - a.sp) * Math.min(1, dt * 1.2);
  if (inp.fire && a.coolT <= 0) { fireGun(a, PLANE_GUN, a.yaw, a.pitch); a.shots++; }
  p.x = a.x; p.y = a.y; p.z = a.z; p.kills += a.kills; a.kills = 0;
}

// ------------------------------------------------------------------ control points
function stepPoints(dt) {
  for (const p of S.points) {
    p.n.blue = p.n.red = 0;
    for (const c of S.chars) if (c.alive && !c.plane && Math.abs(c.y - p.y) < 4 && (c.x - p.x) * (c.x - p.x) + (c.z - p.z) * (c.z - p.z) < p.r * p.r) p.n[c.team]++;
    const diff = p.n.blue - p.n.red, was = p.owner;
    if (diff !== 0) p.c = clamp(p.c + Math.sign(diff) * Math.min(4, Math.abs(diff)) * 0.075 * dt, -1, 1);
    else if (!p.n.blue && !p.n.red && !p.owner) p.c -= Math.sign(p.c) * Math.min(Math.abs(p.c), 0.02 * dt);
    if (p.c >= 1) p.owner = 'blue'; else if (p.c <= -1) p.owner = 'red'; else if (p.owner === 'blue' && p.c <= 0 || p.owner === 'red' && p.c >= 0) p.owner = null;
    if (p.owner !== was) S.events.push({ t: 'point', id: p.id, name: p.name, owner: p.owner, was });
  }
  for (const t of TEAMS) if (S.points.every(p => p.owner === t) && !S.over) { S.over = { winner: t }; S.events.push({ t: 'over', winner: t }); }
}

export function step(dt, inp) {
  if (!S.map) return;
  S.time += dt;
  for (const c of S.chars) {
    if (c.shieldT > 0) c.shieldT -= dt; if (c.hurtT > 0) c.hurtT -= dt;
    if (!c.alive) { c.deadT += dt; if (!S.over) { c.respawnT -= dt; if (c.respawnT <= 0) spawn(c); } continue; }
    if (S.over) { c.speed = 0; c.drawT = 0; continue; }
    if (c.isPlayer) stepPlayer(c, inp, dt); else stepNpc(c, dt);
    stepSwing(c, dt);
  }
  if (S.planes.length) stepPlanes(dt, inp);
  stepArrows(dt);
  if (!S.over) stepPoints(dt);
}
