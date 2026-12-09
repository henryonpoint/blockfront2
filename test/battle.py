#!/usr/bin/env python3
"""Battle test: start a battle and step it with no drawing, then report what happened.

python3 test/battle.py [--era ancient|ww2] [--minutes 4] [--team blue|red] [--per-team 12]

Reports takedowns, control point owners, plane state (1942) and any NaN in soldier or plane positions,
every 30 game seconds and at the end. Exits 1 on a NaN, a page error or a crash.
"""
import argparse, json, sys
from browser import open_game

STEP_CHUNK = '''([n, dt]) => {
  const B = window.BF2, S = B.S; let nan = null;
  for (let i = 0; i < n && !S.over; i++) B.step(dt);
  const bad = v => typeof v !== 'number' || !isFinite(v);
  for (const c of S.chars) if (bad(c.x) || bad(c.y) || bad(c.z) || bad(c.hp)) { nan = nan || ('soldier ' + c.team + ' ' + c.role); }
  for (const a of S.planes) if (bad(a.x) || bad(a.y) || bad(a.z) || bad(a.hp)) { nan = nan || ('plane ' + a.team); }
  return {
    t: +S.time.toFixed(1), kills: S.kills, over: S.over, nan,
    alive: { blue: S.chars.filter(c => c.team === 'blue' && c.alive).length, red: S.chars.filter(c => c.team === 'red' && c.alive).length },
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
    a = ap.parse_args()
    dt, report_every = 1 / 30, 30
    with open_game(a.era) as page:
        # the menu buttons set the battle size; begin() reads it, so press the matching button first
        page.evaluate('n => { const b = document.querySelector(`#menu button[data-n="${n}"]`); if (b) b.click(); }', a.per_team)
        page.evaluate('t => window.BF2.begin(t)', a.team)
        print(f'battle: {page.evaluate("BF2.era")}, {a.per_team} a side, playing {a.team}, {a.minutes} min at 1/30 s steps')
        steps_left, r, fail = int(a.minutes * 60 / dt), None, False
        while steps_left > 0:
            n = min(steps_left, int(report_every / dt))
            r = page.evaluate(STEP_CHUNK, [n, dt]); steps_left -= n
            pl = ''
            if r['planes']:
                pl = ' planes ' + ', '.join(f"{p['team'][0]}{'+' if p['alive'] and not p['down'] else 'x'}{p['hp']}@{p['y']}m" for p in r['planes'])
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
