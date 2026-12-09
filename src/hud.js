// Everything written on top of the picture: health, weapons, the seven control points, messages, the takedown feed
// and a small readout of how hard the computer is working (so real numbers come back from real machines).
import { S, WEAPONS } from './sim.js';
import { gfx } from './gfx.js';

const $ = id => document.getElementById(id);
const TC = { blue: '#3f7be0', red: '#d2463b' };
let msgT = 0, hitT = 0, hurtA = 0, showStats = true; const feed = [];
export function initHud() {
  $('points').innerHTML = S.points.map(p => `<div class="pt" id="pt${p.id}"><u></u><span>${p.id}</span></div>`).join('');
  $('weapons').innerHTML = WEAPONS.map((w, i) => `<div class="wp" id="wp${i}"><small>${w.key}</small>${w.name}</div>`).join('');
  feed.length = 0; $('feed').innerHTML = '';
}
export function say(text, secs = 3) { $('msg').textContent = text; $('msg').style.opacity = 1; msgT = secs; }
export function toggleStats() { showStats = !showStats; $('stats').style.display = showStats ? '' : 'none'; }
const nameOf = c => c.isPlayer || c.pilot ? 'You' : (c.team === 'blue' ? 'Blue ' : 'Red ') + (c.isPlane ? 'fighter' : { bow: 'archer', knife: 'knifeman', scythe: 'reaper', rifle: 'rifleman', smg: 'gunner' }[c.role] || 'soldier');
const who = id => id >= 1000 ? S.planes.find(a => a.id === id) : S.chars[id];
export function hudEvents(sfx) {
  for (const e of S.events) {
    if (e.t === 'hit') { hitT = 0.18; $('cross').className = 'hud ' + (e.kill ? 'kill' : 'hit'); sfx(e.kill ? 'kill' : 'hit'); }
    else if (e.t === 'hurt') { hurtA = Math.min(1, hurtA + 0.6); sfx('hurt'); }
    else if (e.t === 'shot') sfx('bow', e); else if (e.t === 'gun') sfx(e.w, e); else if (e.t === 'ping') sfx('ping', e); else if (e.t === 'boom') sfx('boom', e); else if (e.t === 'reload') sfx('reload'); else if (e.t === 'say') say(e.text, 5);
    else if (e.t === 'planedown') { feed.push({ t: 6, html: `<span style="color:${TC[e.team]}">${e.team === 'blue' ? 'Blue' : 'Red'} fighter</span> shot down${e.byYou ? ' by you' : ''}` }); if (feed.length > 5) feed.shift(); } else if (e.t === 'swing') sfx(e.hit ? 'slash' : 'swish', e); else if (e.t === 'thud') sfx('thud', e);
    else if (e.t === 'kill') { const a = who(e.by), b = S.chars[e.who]; if (a && (a.isPlayer || b.isPlayer)) { feed.push({ t: 5, html: `<span style="color:${TC[a.team]}">${nameOf(a)}</span> took down <span style="color:${TC[b.team]}">${nameOf(b).toLowerCase()}</span>${e.head ? ' (headshot)' : ''}` }); if (feed.length > 5) feed.shift(); } }
    else if (e.t === 'point') { if (e.owner) say(`${e.owner === 'blue' ? 'Blue' : 'Red'} took ${e.name}`, 2.5); sfx('point'); }
    else if (e.t === 'over') { say(e.winner === S.player.team ? 'Victory! Your side holds all of Giza.' : 'Defeat. The other side holds all of Giza.', 999); sfx('point'); }
    else if (e.t === 'spawn') say(S.era === 'ww2' ? 'Take all 5 points. Hold the right mouse button to aim. F at your camp to fly.' : 'Take all 5 points. Bow, knife or scythe: 1, 2, 3.', 4);
  }
  S.events.length = 0;
}
export function drawHud(dt) {
  const p = S.player;
  for (const pt of S.points) { const el = $('pt' + pt.id), col = pt.c > 0 ? TC.blue : TC.red; el.style.borderColor = pt.owner ? TC[pt.owner] : '#d9cfb6'; const u = el.firstChild; u.style.height = Math.round(Math.abs(pt.c) * 100) + '%'; u.style.background = col; }
  const own = t => S.points.filter(q => q.owner === t).length;
  $('score').innerHTML = `<span class="b">Blue ${own('blue')}</span> &nbsp;points&nbsp; <span class="r">${own('red')} Red</span> &nbsp;&nbsp; Takedowns ${S.kills.blue} : ${S.kills.red}`;
  const hp = p.plane ? p.plane.hp / p.plane.maxHp * 100 : p.hp;
  $('hp').textContent = Math.max(0, Math.ceil(hp)); $('hpbar').firstChild.style.width = Math.max(0, hp) + '%'; $('hpbar').firstChild.style.background = hp > 50 ? '#46d07a' : p.hp > 25 ? '#e6b93c' : '#e2513f';
  WEAPONS.forEach((w, i) => { const el = $('wp' + i); el.className = 'wp' + (i === p.weapon && !p.plane ? ' on' : ''); if (w.kind === 'gun') { const t = `<small>${w.key}</small>${w.names ? w.names[p.team] : w.name} &nbsp;${p.reloadT > 0 && i === p.weapon ? 'reloading' : (p.ammo ? p.ammo[i] : w.mag) + ' / ' + w.mag}`; if (el._h !== t) { el.innerHTML = t; el._h = t; } } });
  const k = WEAPONS[p.weapon].kind === 'bow' ? p.drawT / WEAPONS[p.weapon].drawT : 0; $('draw').style.opacity = k > 0.02 ? 1 : 0; $('draw').firstChild.style.width = Math.round(k * 100) + '%';
  if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('msg').style.opacity = 0; }
  if (hitT > 0) { hitT -= dt; if (hitT <= 0) $('cross').className = 'hud'; }
  hurtA = Math.max(0, hurtA - dt * 1.6); $('hurt').style.opacity = Math.max(hurtA, p.alive ? Math.max(0, (35 - p.hp) / 60) : 0.6);
  $('cross').style.display = p.alive ? '' : 'none';
  $('dead').style.display = !p.alive && !S.over ? 'block' : 'none'; if (!p.alive) $('dead').textContent = `You were taken down. Back in ${Math.max(0, Math.ceil(p.respawnT))}...`;
  for (const f of feed) f.t -= dt; while (feed.length && feed[0].t <= 0) feed.shift(); const fh = feed.map(f => `<div>${f.html}</div>`).join(''); if ($('feed')._h !== fh) { $('feed').innerHTML = fh; $('feed')._h = fh; }
  if (showStats) { const s = gfx.stats; $('stats').innerHTML = `${Math.round(s.fps)} fps &nbsp; ${gfx.level}${gfx.stepped ? ' (auto)' : ''}<br>logic ${s.logicMs.toFixed(1)} ms &nbsp; draw ${s.drawMs.toFixed(1)} ms<br>${s.calls} draws &nbsp; ${(s.tris / 1000).toFixed(0)}k triangles`; }
}
