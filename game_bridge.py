"""Connects the Study Monitor to the island game, FOCUS: Castaway.

The monitor serves the game itself on http://localhost:8773 and answers /monitor with what it sees:
  - focused: are you at the desk, eyes open, no phone, nothing distracting on screen?
    The game only counts study time while this is true.
  - distractions: every alarm (phone, screen, eyes closed, face covered, away) is sent once, and the game
    adds its +2 minute penalty for it.

Both sides share one switch, the game's study session:
  - the game reports in every poll whether you're studying; the monitor pauses while you're not.
  - pressing P in the monitor sends "stop" / "start" to the game, which takes a break / starts studying.

It uses its own port, so this connected game has its own save, separate from the one run_game.bat uses
(port 8771) for development. Started by run_study.bat (study_monitor.py --game).
"""
import json
import threading
import time
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

GAME_DIR = Path(__file__).resolve().parent / "app" / "public" / "island"
PORT = 8773
KEEP = 50                       # remember this many recent distractions for the game to pick up


class Bridge:
    def __init__(self):
        self.lock = threading.Lock()
        self.focused, self.event, self.reason = False, None, "starting up"
        self.updated = 0.0
        self.distractions = []      # [{"id", "type"}]
        self.next_id = 1
        self.game_studying, self.game_seen = False, 0.0
        self.command = {"id": 0, "action": None}   # latest request for the game: "start" / "stop"

    def update(self, focused, event, reason):
        with self.lock:
            self.focused, self.event, self.reason = focused, event, reason
            self.updated = time.monotonic()

    def distraction(self, kind):
        with self.lock:
            self.distractions.append({"id": self.next_id, "type": kind})
            self.next_id += 1
            del self.distractions[:-KEEP]

    def request(self, action):
        """Ask the game to start studying or take a break (it picks this up on its next poll)."""
        with self.lock:
            self.command = {"id": self.command["id"] + 1, "action": action}

    def game_state(self):
        """(is the game open and talking to us, is it in a study session)"""
        with self.lock:
            return time.monotonic() - self.game_seen < 3, self.game_studying

    def snapshot(self, since, studying=None):
        with self.lock:
            if studying is not None:
                self.game_studying, self.game_seen = studying, time.monotonic()
            return {
                "command": self.command,
                "focused": self.focused, "event": self.event, "reason": self.reason,
                "age": round(time.monotonic() - self.updated, 2) if self.updated else 99,
                "latest": self.next_id - 1,
                "distractions": [d for d in self.distractions if d["id"] > since],
            }

    def start(self):
        bridge = self

        class Handler(SimpleHTTPRequestHandler):
            extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

            def end_headers(self):
                self.send_header("Cache-Control", "no-store")
                super().end_headers()

            def log_message(self, *args):
                pass

            def do_GET(self):
                url = urlparse(self.path)
                if url.path != "/monitor":
                    return super().do_GET()
                query = parse_qs(url.query)
                try:
                    since = int(query.get("since", ["0"])[0])
                except ValueError:
                    since = 0
                studying = query["studying"][0] == "1" if "studying" in query else None
                body = json.dumps(bridge.snapshot(since, studying)).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        try:
            server = ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=str(GAME_DIR)))
        except OSError:
            print(f"Port {PORT} is busy (is another Study Monitor running?). The game won't be connected.")
            return False
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://localhost:{PORT}/?monitor=1"
        print(f"Game connected: {url}")
        webbrowser.open(url)
        return True
