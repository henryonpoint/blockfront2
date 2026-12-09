"""Shared helpers: open the game in headless Chrome with animation frames off, so the test drives every step."""
import contextlib, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from serve import start_server  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

# Animation frames off: the game's own loop never runs, so BF2.step and BF2.render are the only clock.
NO_RAF = 'window.requestAnimationFrame = function () { return 0; }; window.cancelAnimationFrame = function () {};'


@contextlib.contextmanager
def open_game(era='ancient', quality='low', width=1280, height=720, log=True):
    srv, base = start_server()
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
                                           '--autoplay-policy=no-user-gesture-required'])
        page = browser.new_page(viewport={'width': width, 'height': height})
        page.add_init_script(NO_RAF)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and errors.append('console: ' + m.text))
        page.goto(f'{base}/index.html?era={era}&q={quality}')
        page.wait_for_function('window.BF2 && window.BF2.gfx', timeout=180000)
        page.errors = errors
        try:
            yield page
        finally:
            if log and errors:
                print('page errors:', *errors[:20], sep='\n  ')
            browser.close()
            srv.shutdown()
