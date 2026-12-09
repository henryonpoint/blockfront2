#!/usr/bin/env python3
"""Local web server for Blockfront 2 tests.

Serves the repo folder, with three.js 0.170.0 served from a local copy instead of cdn.jsdelivr.net, so tests
do not depend on the network once the copy is fetched. The copy is fetched once with `npm pack` into
test/.cache/three (not committed).

Run on its own to play locally:  python3 test/serve.py [port]   then open http://localhost:8017/
Test scripts import it:          from serve import start_server
"""
import functools, http.server, os, socketserver, subprocess, sys, tarfile, threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'test', '.cache')
THREE_VER = '0.170.0'
THREE_DIR = os.path.join(CACHE, 'three')
CDN = f'https://cdn.jsdelivr.net/npm/three@{THREE_VER}/'
LOCAL = '/__three/'


def ensure_three():
    """Fetch three@0.170.0 from npm once and unpack it into test/.cache/three."""
    if os.path.exists(os.path.join(THREE_DIR, 'build', 'three.module.min.js')):
        return THREE_DIR
    os.makedirs(CACHE, exist_ok=True)
    print(f'fetching three@{THREE_VER} from npm (once)...', flush=True)
    subprocess.run(['npm', 'pack', f'three@{THREE_VER}', '--silent'], cwd=CACHE, check=True, stdout=subprocess.DEVNULL)
    tgz = os.path.join(CACHE, f'three-{THREE_VER}.tgz')
    with tarfile.open(tgz) as t:
        t.extractall(CACHE, filter='data')
    os.replace(os.path.join(CACHE, 'package'), THREE_DIR)
    os.remove(tgz)
    return THREE_DIR


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def translate_path(self, path):
        p = path.split('?', 1)[0].split('#', 1)[0]
        if p.startswith(LOCAL):
            rel = os.path.normpath(p[len(LOCAL):]).lstrip('/\\')
            if rel.startswith('..'):
                return os.path.join(ROOT, '__nope__')
            return os.path.join(THREE_DIR, rel)
        return super().translate_path(path)

    def do_GET(self):
        p = self.path.split('?', 1)[0]
        if p in ('/', '/index.html'):
            # same page, with the import map pointed at the local three.js
            with open(os.path.join(ROOT, 'index.html'), 'rb') as f:
                body = f.read().replace(CDN.encode(), LOCAL.encode())
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def start_server(port=0):
    """Start the server on a background thread. Returns (server, base_url). port=0 picks a free port."""
    ensure_three()
    Handler.extensions_map.update({'.js': 'text/javascript', '.mjs': 'text/javascript'})
    srv = Server(('127.0.0.1', port), functools.partial(Handler, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_address[1]}'


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8017
    srv, url = start_server(port)
    print(f'Blockfront 2 at {url}/  (three.js served locally). Ctrl+C to stop.', flush=True)
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        srv.shutdown()
