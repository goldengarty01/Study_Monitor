"""Screen watcher: judges whether the window you're using is study material, fully offline.

Every few seconds it looks at the window in front:
  - its title (YouTube video names, document file names, page titles),
  - the text on it, read with Windows' built-in OCR,
  - what it looks like, with a local CLIP image model,
and scores each signal from -1 (entertainment) to +1 (study). Only a clearly
negative total counts as a distraction; anything in between stays quiet.

Screenshots are processed in memory only and never written to disk.
"""
import asyncio
import ctypes
import re
import threading
import time
from ctypes import wintypes
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import ImageGrab
from sentence_transformers import SentenceTransformer
from winrt.windows.graphics.imaging import BitmapAlphaMode, BitmapPixelFormat, SoftwareBitmap
from winrt.windows.media.ocr import OcrEngine
from winrt.windows.storage.streams import DataWriter

# ---------------------------------------------------------------- settings
CHECK_EVERY_SECONDS = 4
STUDY_ABOVE = 0.15              # total score above this = study
DISTRACTION_BELOW = -0.25       # below this = distraction; in between = unsure, no alarm
TEXT_SCALE = 0.12               # similarity gap that counts as fully study / fully fun

MODEL_CACHE = Path(__file__).resolve().parent / "models" / "st"

STUDY_APPS = {
    "code.exe", "pycharm64.exe", "idea64.exe", "windowsterminal.exe", "cmd.exe", "powershell.exe",
    "notepad++.exe", "obsidian.exe", "onenote.exe", "anki.exe", "matlab.exe", "rstudio.exe",
}
IGNORED_APPS = {   # desktop, taskbar, start menu etc.: no opinion, keep the previous judgment
    "explorer.exe", "taskmgr.exe", "searchhost.exe", "startmenuexperiencehost.exe",
    "shellexperiencehost.exe", "lockapp.exe", "snippingtool.exe",
}
BLOCKED_APPS = {
    "spotify.exe", "steam.exe", "epicgameslauncher.exe", "discord.exe", "whatsapp.exe",
    "telegram.exe", "riotclientservices.exe", "leagueclient.exe", "robloxplayerbeta.exe",
}
BROWSERS = {"chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "vivaldi.exe"}
ALLOWED_TITLES = ["focus: castaway"]   # the study game itself: looking at your island is fine
BLOCKED_SITES = [  # matched against the window title
    "netflix", "prime video", "hotstar", "jiocinema", "disney+", "instagram", "facebook",
    "tiktok", "twitch", "spotify", "youtube music", "whatsapp", "snapchat", "reddit", "9gag",
]

# Examples the text model compares titles and on-screen text against.
STUDY_TEXTS = [
    "lecture on physics", "chemistry class notes", "mathematics tutorial solving equations",
    "biology chapter explanation", "programming tutorial and documentation", "history lesson",
    "exam preparation practice questions with solutions", "textbook chapter with definitions and examples",
    "research paper abstract introduction methods results", "how to solve problems step by step",
    "economics course lecture slides", "grammar lesson for learning a language",
    "derivation of the formula", "online course module quiz", "study notes summary of the topic",
]
FUN_TEXTS = [
    "official music video song", "movie trailer", "full movie in hd", "funny memes compilation",
    "gaming gameplay walkthrough", "celebrity gossip news", "vlog of my day", "tv series episode",
    "cricket match highlights", "football highlights", "romantic song lyrics", "online shopping deals",
    "comedy sketch prank video", "social media feed posts likes comments", "lofi beats to relax",
    "anime episode", "reaction video", "top 10 funniest moments",
]

# Descriptions the image model compares the screenshot against.
STUDY_IMAGES = [
    "a screenshot of a lecture video", "a screenshot of presentation slides", "a page of a textbook",
    "a screenshot of a document with paragraphs of text", "a diagram from a science textbook",
    "math equations on a whiteboard", "a screenshot of source code in an editor",
    "handwritten study notes", "a teacher explaining at a blackboard", "a chart or graph",
]
FUN_IMAGES = [
    "a scene from a movie", "a music video", "a screenshot of a video game", "a social media feed",
    "a funny meme", "a cartoon or anime", "a selfie photo of a person", "a vacation photo",
    "a photo of food", "a sports match", "a photo of a celebrity", "an online shopping website",
]

# Trailing " - App name" parts of window titles, stripped before judging the title.
APP_SUFFIX = re.compile(
    r"\s+[-–—|]\s+(google chrome|microsoft\W*edge|mozilla firefox|brave|opera|personal|youtube|"
    r"powerpoint|word|excel|adobe acrobat.*|acrobat reader.*|photos|vlc media player|"
    r"and \d+ more pages?)\s*$",
    re.IGNORECASE,
)

try:   # real pixel coordinates on scaled (125%, 150%) displays
    ctypes.windll.shcore.SetProcessDpiAwareness(2)
except OSError:
    pass


@dataclass
class Judgment:
    verdict: str        # "study", "distraction" or "unsure"
    score: float
    app: str
    title: str
    reason: str
    hwnd: int = 0
    pid: int = 0


def window_title(hwnd):
    title = ctypes.create_unicode_buffer(512)
    ctypes.windll.user32.GetWindowTextW(hwnd, title, 512)
    return title.value


def foreground_window():
    user32, kernel32 = ctypes.windll.user32, ctypes.windll.kernel32
    hwnd = user32.GetForegroundWindow()

    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    exe = ""
    handle = kernel32.OpenProcess(0x1000, False, pid.value)   # PROCESS_QUERY_LIMITED_INFORMATION
    if handle:
        path, size = ctypes.create_unicode_buffer(512), wintypes.DWORD(512)
        if kernel32.QueryFullProcessImageNameW(handle, 0, path, ctypes.byref(size)):
            exe = path.value.rsplit("\\", 1)[-1].lower()
        kernel32.CloseHandle(handle)

    rect = wintypes.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(rect))
    return hwnd, pid.value, window_title(hwnd), exe, (rect.left, rect.top, rect.right, rect.bottom)


def close_distraction(judgment):
    """Close what the judgment was about. Returns what was done, or None if it's no longer in front."""
    user32 = ctypes.windll.user32
    # Only act on exactly what was judged: same window, same title (e.g. same browser tab).
    if user32.GetForegroundWindow() != judgment.hwnd or window_title(judgment.hwnd) != judgment.title:
        return None

    if judgment.app in BROWSERS:
        # Ctrl+W closes just this tab, so your study tabs survive.
        VK_CONTROL, VK_W, KEYUP = 0x11, 0x57, 0x0002
        user32.keybd_event(VK_CONTROL, 0, 0, 0)
        user32.keybd_event(VK_W, 0, 0, 0)
        user32.keybd_event(VK_W, 0, KEYUP, 0)
        user32.keybd_event(VK_CONTROL, 0, KEYUP, 0)
        return "closed the tab"
    if judgment.app in BLOCKED_APPS:
        # These usually just hide in the tray when closed, so end the process.
        kernel32 = ctypes.windll.kernel32
        handle = kernel32.OpenProcess(0x0001, False, judgment.pid)   # PROCESS_TERMINATE
        if handle:
            kernel32.TerminateProcess(handle, 1)
            kernel32.CloseHandle(handle)
            return f"quit {judgment.app}"
    user32.PostMessageW(judgment.hwnd, 0x0010, 0, 0)   # WM_CLOSE, same as clicking X
    return "closed the window"


def clean_title(title):
    title = re.sub(r"^\(\d+\)\s*", "", title)   # YouTube's "(3) " notification count
    while (stripped := APP_SUFFIX.sub("", title)) != title:
        title = stripped
    return title


def text_chunks(text, words_per_chunk=80, max_chunks=4):
    words = text.split()
    chunks = [" ".join(words[i:i + words_per_chunk]) for i in range(0, len(words), words_per_chunk)]
    if len(chunks) > max_chunks:   # spread across the page instead of just the top (menus, toolbars)
        chunks = [chunks[i] for i in np.linspace(0, len(chunks) - 1, max_chunks).astype(int)]
    return chunks


def top_mean(sims, k=3):
    return np.sort(sims, axis=1)[:, -k:].mean(axis=1)


class ScreenWatcher(threading.Thread):
    def __init__(self, ignore_title):
        super().__init__(daemon=True)
        self.ignore_title = ignore_title
        self.lock = threading.Lock()
        self.judgment = None
        self.running = True
        self.paused = False

        print("Loading screen models ...")
        self.ocr = OcrEngine.try_create_from_user_profile_languages()
        self.text_model = SentenceTransformer("all-MiniLM-L6-v2", cache_folder=str(MODEL_CACHE))
        self.image_model = SentenceTransformer("clip-ViT-B-32", cache_folder=str(MODEL_CACHE))
        self.study_text = self.text_model.encode(STUDY_TEXTS, normalize_embeddings=True)
        self.fun_text = self.text_model.encode(FUN_TEXTS, normalize_embeddings=True)
        self.image_prompts = self.image_model.encode(STUDY_IMAGES + FUN_IMAGES, normalize_embeddings=True)

    def latest(self):
        with self.lock:
            return self.judgment

    def clear(self):
        with self.lock:
            self.judgment = None

    def run(self):
        loop = asyncio.new_event_loop()   # the OCR engine is async
        while self.running:
            if not self.paused:
                try:
                    judgment = self.check(loop)
                except Exception as error:   # a window closing mid-check etc. shouldn't kill the thread
                    print(f"Screen check skipped: {error}")
                    judgment = None
                if judgment:
                    with self.lock:
                        changed = self.judgment is None or (self.judgment.verdict, self.judgment.title) != (
                            judgment.verdict, judgment.title)
                        self.judgment = judgment
                    if changed:
                        print(f"Screen: {judgment.verdict:<11} {judgment.score:+.2f}  [{judgment.app}] "
                              f"{judgment.title[:70]}  ({judgment.reason})")
            time.sleep(CHECK_EVERY_SECONDS)

    def check(self, loop):
        hwnd, pid, title, exe, rect = foreground_window()
        if not title or exe in IGNORED_APPS or title == self.ignore_title or rect[0] <= -32000:
            return None   # nothing to judge (desktop, minimized, our own window): keep the last verdict

        lowered = title.lower()
        if any(a in lowered for a in ALLOWED_TITLES):
            return Judgment("study", 1.0, exe, title, "the study game", hwnd, pid)
        if exe in BLOCKED_APPS:
            return Judgment("distraction", -1.0, exe, title, "blocked app", hwnd, pid)
        if site := next((s for s in BLOCKED_SITES if s in lowered), None):
            return Judgment("distraction", -1.0, exe, title, f"blocked site: {site}", hwnd, pid)
        if exe in STUDY_APPS:
            return Judgment("study", 1.0, exe, title, "study app", hwnd, pid)

        shot = ImageGrab.grab(bbox=rect, all_screens=True)
        text = self.read_text(shot, loop)
        title_score = self.text_score([clean_title(title)])
        body_score = self.text_score(text_chunks(text)) if len(text) >= 200 else 0.0
        image_score = self.image_score(shot)

        if "youtube" in lowered:
            # The video title says the most; the page text is mostly the recommendations sidebar.
            weights = (0.65, 0.05, 0.30)
        elif len(text) >= 200:
            weights = (0.30, 0.50, 0.20)   # documents, articles, slides
        else:
            weights = (0.45, 0.00, 0.55)   # pictures, videos, mostly-visual pages
        score = float(np.dot(weights, (title_score, body_score, image_score)))

        verdict = "study" if score > STUDY_ABOVE else "distraction" if score < DISTRACTION_BELOW else "unsure"
        reason = f"title {title_score:+.2f}, text {body_score:+.2f}, image {image_score:+.2f}"
        return Judgment(verdict, score, exe, title, reason, hwnd, pid)

    def read_text(self, shot, loop):
        rgba = shot.convert("RGBA")
        writer = DataWriter()
        writer.write_bytes(rgba.tobytes())
        bitmap = SoftwareBitmap.create_copy_from_buffer(
            writer.detach_buffer(), BitmapPixelFormat.RGBA8, rgba.width, rgba.height, BitmapAlphaMode.PREMULTIPLIED)
        return loop.run_until_complete(self.ocr.recognize_async(bitmap)).text

    def text_score(self, texts):
        if not texts or not any(t.strip() for t in texts):
            return 0.0
        emb = self.text_model.encode(texts, normalize_embeddings=True)
        gap = top_mean(emb @ self.study_text.T) - top_mean(emb @ self.fun_text.T)
        return float(np.clip(gap.mean() / TEXT_SCALE, -1, 1))

    def image_score(self, shot):
        emb = self.image_model.encode([shot.convert("RGB")], normalize_embeddings=True)
        logits = 100 * emb @ self.image_prompts.T
        probs = np.exp(logits - logits.max())
        probs /= probs.sum()
        study = probs[0, :len(STUDY_IMAGES)].sum()
        return float(2 * study - 1)
