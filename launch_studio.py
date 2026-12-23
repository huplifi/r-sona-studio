"""Start the loopback editor once. No USB access on launch."""
import json
from pathlib import Path
import subprocess
import sys
import time
from urllib.request import build_opener, ProxyHandler
import webbrowser

ROOT = Path(__file__).resolve().parent
BASE = 'http://127.0.0.1:3939'
CLIENT = build_opener(ProxyHandler({}))

def ready():
    try:
        with CLIENT.open(BASE + '/api/v1/studio', timeout=1) as response:
            return json.load(response).get('app') == 'R-Sona Studio'
    except (OSError,ValueError):
        return False

def main():
    run = ROOT / '.runtime'
    run.mkdir(exist_ok=True)
    if not ready():
        with (run / 'studio.log').open('ab') as log:
            child = subprocess.Popen(
                [sys.executable,'-m','service.app','--host','127.0.0.1','--port','3939'],
                cwd=ROOT, stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                start_new_session=sys.platform != 'win32', close_fds=True,
                creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == 'win32' else 0)
        for _ in range(90):
            if ready():
                break
            if child.poll() is not None:
                break
            time.sleep(.15)
        if not ready():
            print('Studio ei käynnistynyt. Tarkista portti 3939 ja .runtime/studio.log.', file=sys.stderr)
            return 1
    url = BASE + ('/workbench/' if '--katana' in sys.argv else '/studio/')
    if '--no-browser' not in sys.argv:
        if sys.platform == 'darwin':
            return subprocess.call(['/usr/bin/open', url])
        if webbrowser.open(url):
            return 0
    print(url)
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
