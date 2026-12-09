#!/usr/bin/env python3
"""Battle test: start a battle and step it with no drawing, then report what happened.

python3 test/battle.py [--era ancient|ww2] [--minutes 4] [--team blue|red] [--per-team 12] [--seed N]

Reports takedowns, control point owners, plane state (1942) and any NaN in soldier or plane positions,
every 30 game seconds and at the end. In 1942 it also counts fighters lost to planes, to soldiers and
to the ground, and their average life in the air. Exits 1 on a NaN, a page error or a crash.
"""
import argparse, json, sys
from browser import open_game

STEP_CHUNK = '''([n, dt]) => {
  const B = window.BF2, S = B.S; let nan = null;
  // plane losses by cause: watch each plane change state between steps
  const L = window.__planeLoss = window.__planeLoss || { byPlane: 0, bySoldier: 0, ground: 0, upT: 0, seen: new Map() };
  for (let i = 0; i < n && !S.over; i++) {
    B.step(dt);
    for (const a of S.planes) {
      const was = L.seen.get(a) || 'off', now = !a.alive ? 'off' : a.down ? 'down' : 'up';
      if (was === 'up' && now === 'down') { if (a.lastBy && a.lastBy.isPlane) L.byPlane++; else L.bySoldier++; }
      if (was === 'up' && now === 'off') L.ground++;
      if (now === 'up' && !a.pilot) L.upT += dt;
      L.seen.set(a, now);
    }
  }
  const bad = v => typeof v !== 'number' || !isFinite(v);
  for (const c of S.chars) if (bad(c.x) || bad(c.y) || bad(c.z) || bad(c.hp)) { nan = nan || ('soldier ' + c.team + ' ' + c.role); }
  for (const a of S.planes) if (bad(a.x) || bad(a.y) || bad(a.z) || bad(a.hp)) { nan = nan || ('plane ' + a.team); }
  return {
    t: +S.time.toFixed(1), kills: S.kills, over: S.over, nan,
    alive: { blue: S.chars.filter(c => c.team === 'blue' && c.alive).length, red: S.chars.filter(c => c.team === 'red' && c.alive).length },
    losses: { byPlane: L.byPlane, bySoldier: L.bySoldier, ground: L.ground, upT: L.upT },
    points: S.points.map(p => p.id + ':' + (p.owner || '-')).join(' '),
    planes: S.planes.map(a => ({ team: a.team, alive: a.alive, down: !!a.down, hp: Math.round(a.hp), y: Math.round(a.y), kills: a.kills, downs: a.downs, pilot: !!a.pilot })),
  };
}'''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--era', default='ancient', choices=['ancient', 'ww2'])
    ap.add_argument('--minutes', type=float, default=4)
    ap.add_argument('--team', default='blue', choices=['blue', 'red'])
    ap.add_argument('--per-team', type=int, default=12)
    ap.add_argument('--seed', type=int, default=None, help='reseed the battle after it starts (the game always uses 20260)')
    a = ap.parse_args()
    dt, report_every = 1 / 30, 30
    with open_game(a.era) as page:
        # the menu buttons set the battle size; begin() reads it, so press the matching button first
        page.evaluate('n => { const b = document.querySelector(`#menu button[data-n="${n}"]`); if (b) b.click(); }', a.per_team)
        page.evaluate('t => window.BF2.begin(t)', a.team)
        if a.seed is not None:   # same generator as util.js makeRng, new seed
            page.evaluate('''seed => { let s = seed >>> 0; const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s);
              t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
              r.range = (a, b) => a + (b - a) * r(); r.pick = arr => arr[Math.floor(r() * arr.length)]; window.BF2.S.rng = r; }''', a.seed)
        print(f'battle: {page.evaluate("BF2.era")}, {a.per_team} a side, playing {a.team}, {a.minutes} min at 1/30 s steps')
        steps_left, r, fail = int(a.minutes * 60 / dt), None, False
        while steps_left > 0:
            n = min(steps_left, int(report_every / dt))
            r = page.evaluate(STEP_CHUNK, [n, dt]); steps_left -= n
            pl = ''
            if r['planes']:
                pl = ' planes ' + ', '.join(f"{p['team'][0]}{'+' if p['alive'] and not p['down'] else 'x'}{p['hp']}@{p['y']}m" for p in r['planes'])
            if r['planes']:
                lo = r['losses']; pl += f"  lost: {lo['byPlane']} to planes, {lo['bySoldier']} to soldiers, {lo['ground']} into ground, average life {lo['upT'] / max(1, lo['byPlane'] + lo['bySoldier'] + lo['ground']):.0f}s"
            print(f"t={r['t']:>6}s  takedowns B{r['kills']['blue']} R{r['kills']['red']}  alive B{r['alive']['blue']} R{r['alive']['red']}  points {r['points']}{pl}", flush=True)
            if r['nan']:
                print('NaN found:', r['nan']); fail = True; break
            if r['over']:
                print('battle over, winner:', r['over']['winner']); break
        print('final:', json.dumps(r))
        if page.errors:
            fail = True
    sys.exit(1 if fail else 0)


if __name__ == '__main__':
    main()
