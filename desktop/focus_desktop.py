"""FOCUS Desktop: the FOCUS website's eyes on the whole computer (Windows).

A web page can only see its own tab. This small tray app tells the FOCUS website what is in front on the
computer, in any browser and any program (games, video players, chat apps), and closes it when the website
asks after 10 ignored warnings.

What it looks at: which app is in front and its window title. Nothing else: it never reads files, never takes
screenshots, never logs keys, and sends nothing over the internet. It only answers the FOCUS website, on this
computer (http://127.0.0.1:47823).

  GET  /status    -> what's in front: app, title, verdict (focus / distraction / study / neutral / unknown), reason
  POST /session   <- {"studying": true|false}   (Start studying / Take a break on the website)
  POST /close     <- {"hwnd": ..., "title": ...} close exactly that window or browser tab, if it's still in front

Run it: run_desktop.bat (development) or the packaged "FOCUS Desktop.exe" (build_desktop.bat).
"""
import ctypes
import json
import os
import re
import sys
import threading
import webbrowser
import winreg
from ctypes import wintypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

VERSION = "1.0.0"
PORT = 47823
SITE = "http://localhost:8780"
# Only these websites may ask (add the real address when the site goes online)
ALLOWED_ORIGINS = {"http://localhost:8780", "http://127.0.0.1:8780"}
ALLOWED_ORIGINS |= {o.strip() for o in os.environ.get("FOCUS_ORIGINS", "").split(",") if o.strip()}   # e.g. testing
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"

# ---------------------------------------------------------------- what counts as what
BROWSERS = {"chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "vivaldi.exe", "arc.exe"}
STUDY_APPS = {
    "code.exe", "pycharm64.exe", "idea64.exe", "windowsterminal.exe", "cmd.exe", "powershell.exe", "notepad.exe",
    "notepad++.exe", "obsidian.exe", "onenote.exe", "anki.exe", "matlab.exe", "rstudio.exe", "winword.exe",
    "excel.exe", "powerpnt.exe", "acrord32.exe", "acrobat.exe", "sumatrapdf.exe", "geogebra.exe", "zotero.exe",
}
NEUTRAL_APPS = {   # the desktop, taskbar, settings, ourselves: no opinion
    "explorer.exe", "taskmgr.exe", "searchhost.exe", "startmenuexperiencehost.exe", "shellexperiencehost.exe",
    "lockapp.exe", "snippingtool.exe", "systemsettings.exe", "applicationframehost.exe", "focus desktop.exe",
    "python.exe", "pythonw.exe",
}
DISTRACTING_APPS = {
    "spotify.exe", "steam.exe", "steamwebhelper.exe", "epicgameslauncher.exe", "discord.exe", "whatsapp.exe",
    "telegram.exe", "riotclientservices.exe", "leagueclient.exe", "valorant.exe", "robloxplayerbeta.exe",
    "minecraft.exe", "minecraftlauncher.exe", "vlc.exe", "potplayermini64.exe", "netflix.exe", "instagram.exe",
    "battle.net.exe", "origin.exe", "eadesktop.exe", "ubisoftconnect.exe", "gta5.exe", "fortnitelauncher.exe",
    "fortniteclient-win64-shipping.exe", "pubg.exe", "cs2.exe", "dota2.exe", "genshinimpact.exe", "bgmi.exe",
}
GAME_FOLDERS = ("\\steamapps\\common\\", "\\epic games\\", "\\riot games\\", "\\xboxgames\\", "\\windowsapps\\microsoft.minecraft",
                "\\games\\", "\\roblox\\", "\\ubisoft\\", "\\ea games\\", "\\rockstar games\\")
DISTRACTING_SITES = [   # names that appear in browser tab titles
    "netflix", "prime video", "hotstar", "jiocinema", "disney+", "instagram", "facebook", "tiktok", "twitch",
    "spotify", "youtube music", "whatsapp", "snapchat", "reddit", "9gag", "crunchyroll", "zee5", "sonyliv",
    "mx player", "amazon.in", "flipkart", "myntra", "meesho", " / x", "twitter",
]
STUDY_SITES = [
    "wikipedia", "khan academy", "coursera", "edx", "udemy", "nptel", "byju", "unacademy", "physics wallah",
    "google docs", "google drive", "google classroom", "notion", "overleaf", "github", "stack overflow",
    "w3schools", "geeksforgeeks", "leetcode", "desmos", "wolframalpha", "chatgpt", "claude", "google scholar",
]
FUN_WORDS = [
    "music video", "official video", "official audio", "lyric", "lyrics", "song", "songs", "full movie", "movie",
    "trailer", "teaser", "episode", "web series", "gameplay", "walkthrough", "funny", "comedy", "prank", "meme",
    "vlog", "reaction", "highlights", "ipl", "match", "shorts", "remix", "dance", "lofi", "live stream", "anime",
    "cartoon", "roast", "challenge", "unboxing", "bigg boss", "podcast", "season",
]
STUDY_WORDS = [
    "lecture", "tutorial", "class", "course", "chapter", "lesson", "explained", "explanation", "solution",
    "solved", "exam", "jee", "neet", "upsc", "ssc", "gate", "cbse", "ncert", "revision", "one shot", "notes",
    "physics", "chemistry", "biology", "maths", "math", "calculus", "algebra", "geometry", "integration",
    "derivative", "equation", "theorem", "programming", "coding", "python", "javascript", "java", "c++",
    "data structures", "algorithm", "economics", "history", "geography", "grammar", "how to solve", "mcq",
]


def word_re(w):
    return re.compile(r"(^|[^a-z0-9])" + re.escape(w.strip()) + r"([^a-z0-9]|$)")


FUN_RE = [(w, word_re(w)) for w in FUN_WORDS]
STUDY_RE = [(w, word_re(w)) for w in STUDY_WORDS]


def first_word(text, patterns):
    return next((w for w, r in patterns if r.search(text)), None)


def judge(exe, path, title):
    """(verdict, reason) for the app in front."""
    t, p = (title or "").lower(), (path or "").lower()
    if exe in NEUTRAL_APPS or not exe:
        return "neutral", exe or "nothing in front"
    if exe in BROWSERS and t.startswith("focus:"):   # our pages: "FOCUS: Castaway", "FOCUS: My page"...
        return "focus", "the FOCUS website"
    if exe in DISTRACTING_APPS:
        return "distraction", exe
    if any(folder in p for folder in GAME_FOLDERS):
        return "distraction", "a game"
    if exe in STUDY_APPS:
        return "study", exe
    if exe in BROWSERS:
        site = next((s for s in DISTRACTING_SITES if s in t), None)
        if site:
            return "distraction", site.strip(" /")
        if "youtube" in t and "shorts" in t:
            return "distraction", "YouTube Shorts"
    study, fun = first_word(t, STUDY_RE), first_word(t, FUN_RE)
    if fun and not study:
        return "distraction", f'"{fun}" in the title'
    if study and not fun:
        return "study", f'"{study}" in the title'
    site = next((s for s in STUDY_SITES if s in t), None) if exe in BROWSERS else None
    if site:
        return "study", site
    return "unknown", "mixed title" if (fun and study) else exe


# ---------------------------------------------------------------- Windows
user32, kernel32 = ctypes.windll.user32, ctypes.windll.kernel32


def window_title(hwnd):
    buf = ctypes.create_unicode_buffer(512)
    user32.GetWindowTextW(hwnd, buf, 512)
    return buf.value


def front():
    """The window in front: handle, process id, title, exe name, full exe path."""
    hwnd = user32.GetForegroundWindow()
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    path = ""
    handle = kernel32.OpenProcess(0x1000, False, pid.value)   # PROCESS_QUERY_LIMITED_INFORMATION
    if handle:
        buf, size = ctypes.create_unicode_buffer(1024), wintypes.DWORD(1024)
        if kernel32.QueryFullProcessImageNameW(handle, 0, buf, ctypes.byref(size)):
            path = buf.value
        kernel32.CloseHandle(handle)
    exe = path.rsplit("\\", 1)[-1].lower()
    return hwnd, pid.value, window_title(hwnd), exe, path


def close_window(hwnd, title):
    """Close exactly that window (or, in a browser, that tab) if it's still in front. Returns what was done."""
    now_hwnd, pid, now_title, exe, path = front()
    if now_hwnd != hwnd or now_title != title:
        return None, "you already switched away"
    verdict, _ = judge(exe, path, now_title)
    if verdict in ("focus", "neutral", "study"):
        return None, "that one is protected"
    if exe in BROWSERS:
        # Ctrl+W closes just this tab, so the study tabs survive
        VK_CONTROL, VK_W, KEYUP = 0x11, 0x57, 0x0002
        user32.keybd_event(VK_CONTROL, 0, 0, 0)
        user32.keybd_event(VK_W, 0, 0, 0)
        user32.keybd_event(VK_W, 0, KEYUP, 0)
        user32.keybd_event(VK_CONTROL, 0, KEYUP, 0)
        return "closed the tab", None
    if exe in DISTRACTING_APPS or verdict == "distraction":
        # Many of these just hide in the tray when their window closes, so end the program
        handle = kernel32.OpenProcess(0x0001, False, pid)   # PROCESS_TERMINATE
        if handle:
            kernel32.TerminateProcess(handle, 1)
            kernel32.CloseHandle(handle)
            return f"quit {exe}", None
    user32.PostMessageW(hwnd, 0x0010, 0, 0)   # WM_CLOSE, like clicking X
    return "closed the window", None


# ---------------------------------------------------------------- start with Windows
def launch_command():
    if getattr(sys, "frozen", False):
        return f'"{sys.executable}"'
    pythonw = os.path.join(os.path.dirname(sys.executable), "pythonw.exe")
    return f'"{pythonw}" "{os.path.abspath(__file__)}"'


def starts_with_windows():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as k:
            winreg.QueryValueEx(k, "FOCUS Desktop")
            return True
    except OSError:
        return False


def set_start_with_windows(on):
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as k:
        if on:
            winreg.SetValueEx(k, "FOCUS Desktop", 0, winreg.REG_SZ, launch_command())
        else:
            try:
                winreg.DeleteValue(k, "FOCUS Desktop")
            except OSError:
                pass


# ---------------------------------------------------------------- the link to the website
state = {"studying": False, "last": None}


class Handler(BaseHTTPRequestHandler):
    def _origin_ok(self):
        origin = self.headers.get("Origin")
        return origin is None or origin in ALLOWED_ORIGINS   # no Origin: a local tool, not a website

    def _cors(self):
        origin = self.headers.get("Origin")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Private-Network", "true")   # lets an online site reach this computer

    def _send(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _body(self):
        try:
            return json.loads(self.rfile.read(min(int(self.headers.get("Content-Length") or 0), 10000)) or b"{}")
        except ValueError:
            return {}

    def do_OPTIONS(self):
        self.send_response(204 if self._origin_ok() else 403)
        self._cors()
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def do_GET(self):
        if not self._origin_ok():
            return self._send(403, {"error": "not allowed"})
        if self.path.split("?")[0] != "/status":
            return self._send(404, {"error": "not found"})
        hwnd, pid, title, exe, path = front()
        verdict, reason = judge(exe, path, title)
        state["last"] = f"{verdict}: {title[:50] or exe}"
        self._send(200, {"app": "focus-desktop", "version": VERSION, "studying": state["studying"],
                         "front": {"hwnd": hwnd, "exe": exe, "title": title, "verdict": verdict, "reason": reason}})

    def do_POST(self):
        if not self._origin_ok():
            return self._send(403, {"error": "not allowed"})
        body = self._body()
        route = self.path.split("?")[0]
        if route == "/session":
            state["studying"] = bool(body.get("studying"))
            return self._send(200, {"ok": True})
        if route == "/close":
            done, why = close_window(int(body.get("hwnd") or 0), str(body.get("title") or ""))
            return self._send(200, {"closed": bool(done), "action": done, "why": why})
        self._send(404, {"error": "not found"})

    def log_message(self, *args):
        pass


# ---------------------------------------------------------------- the tray icon
def icon_image():
    from PIL import Image, ImageDraw
    img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((2, 2, 62, 62), fill=(43, 182, 115))
    d.rectangle((22, 16, 30, 48), fill="white")
    d.rectangle((22, 16, 44, 23), fill="white")
    d.rectangle((22, 29, 40, 36), fill="white")
    return img


def message(text, title="FOCUS Desktop"):
    user32.MessageBoxW(0, text, title, 0x40)


def main():
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        message("FOCUS Desktop is already running (look for the green F in the taskbar corner).")
        return
    threading.Thread(target=server.serve_forever, daemon=True).start()

    if "--no-tray" in sys.argv:   # for testing: just serve until stopped
        threading.Event().wait()
        return

    import pystray
    item = pystray.MenuItem

    def status_text(_):
        mode = "Watching (studying)" if state["studying"] else "Ready (not studying)"
        return f"{mode}: {state['last']}" if state["last"] else mode

    def toggle_start(icon, _):
        set_start_with_windows(not starts_with_windows())

    def quit_app(icon, _):
        icon.stop()
        server.shutdown()

    icon = pystray.Icon("focus-desktop", icon_image(), "FOCUS Desktop", menu=pystray.Menu(
        item(status_text, None, enabled=False),
        item("Open FOCUS", lambda icon, _: webbrowser.open(SITE), default=True),
        item("Start with Windows", toggle_start, checked=lambda _: starts_with_windows()),
        item("Quit", quit_app),
    ))
    if not starts_with_windows():
        set_start_with_windows(True)   # it's meant to always be there while you study; untick in the menu to stop
    icon.run()


if __name__ == "__main__":
    main()
