"""Serves a game folder on http://localhost and opens it in the browser.

    serve_game.py           -> the Castaway island game (app/public/island/), for game development
    serve_game.py deep      -> The Deep, the premium underwater world (same folder, ?world=deep), for development
    serve_game.py game      -> the older Titanic game (game/)

The 3D scenes use JavaScript modules, which browsers refuse to load from a plain
file:// page, so the games need this tiny local server. Nothing is reachable from
outside this computer (it binds to 127.0.0.1 only).
"""
import http.server
import socketserver
import sys
import webbrowser
from functools import partial
from pathlib import Path

ROOT = Path(__file__).resolve().parent
GAME = sys.argv[1] if len(sys.argv) > 1 else "island"
GAME_DIR = ROOT / {"island": "app/public/island", "deep": "app/public/island"}.get(GAME, GAME)
# A fixed port per game: browsers keep saved progress per address, so the port must never change.
# (The Deep has its own port, so its test save never mixes with the island's.)
PORT = {"island": 8771, "deep": 8774, "game": 8765}.get(GAME, 8772)
PAGE = "?world=deep" if GAME == "deep" else ""


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows' registry sometimes maps .js to text/plain, which breaks module scripts.
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".mjs": "text/javascript"}

    def end_headers(self):
        # Never let the browser keep an old copy: after an update, a refresh must load the new code.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):   # keep the console quiet
        pass



def main():
    handler = partial(Handler, directory=str(GAME_DIR))
    url = f"http://localhost:{PORT}/{PAGE}"
    try:
        server = socketserver.ThreadingTCPServer(("127.0.0.1", PORT), handler)
    except OSError:
        print(f"The game is already running at {url}; opening it.")
        webbrowser.open(url)
        return

    print(f"Game running at {url}  (close this window to stop it)")
    webbrowser.open(url)
    with server:
        server.serve_forever()


if __name__ == "__main__":
    main()
