#!/usr/bin/env python3
"""Take a picture of the game in headless Chrome, on Low quality only.

python3 test/shot.py out.png [--era ancient|ww2] [--seconds 5] [--at A|B|C|D|E|blue|red] [--yaw 0] [--pitch 0] [--menu]

The software renderer crashes on Medium and High, and whenever the whole island is in view, so this stays on Low
and in first person by default. --menu takes the start screen instead (whole island: may crash).
The picture is read with renderer.domElement.toDataURL() straight after a render.
These pictures are only a rough check. Real looks and frame rate are checked in Chrome on High.
"""
import argparse, base64
from browser import open_game


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out')
    ap.add_argument('--era', default='ancient', choices=['ancient', 'ww2'])
    ap.add_argument('--seconds', type=float, default=5, help='game time to run before the picture')
    ap.add_argument('--at', default=None, help='move the player to a control point id or camp first')
    ap.add_argument('--yaw', type=float, default=None)
    ap.add_argument('--pitch', type=float, default=None)
    ap.add_argument('--menu', action='store_true')
    a = ap.parse_args()
    with open_game(a.era, 'low') as page:
        if not a.menu:
            page.evaluate("BF2.begin('blue')")
            page.evaluate('''([at, yaw, pitch]) => { const B = window.BF2, S = B.S, p = S.player;
              if (at) { const s = S.points.find(q => q.id === at) || B.map.bases[at]; if (s) { p.x = s.x; p.z = s.z; p.y = B.world.solidAt(p.x, p.z); p.vy = 0; p.onGround = true; } }
              if (yaw !== null) p.yaw = yaw; if (pitch !== null) p.pitch = pitch; }''', [a.at, a.yaw, a.pitch])
            page.evaluate('s => { for (let i = 0; i < Math.round(s * 30); i++) window.BF2.step(1 / 30); }', a.seconds)
        url = page.evaluate('''() => { const B = window.BF2; for (let i = 0; i < 5; i++) B.render(1 / 30);
          return B.gfx.renderer.domElement.toDataURL('image/png'); }''')
        with open(a.out, 'wb') as f:
            f.write(base64.b64decode(url.split(',', 1)[1]))
        print('wrote', a.out, '| time', page.evaluate('BF2.S.time'), '| errors', len(page.errors))


if __name__ == '__main__':
    main()
