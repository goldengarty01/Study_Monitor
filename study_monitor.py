"""Study Monitor: watches you through the webcam and yells at you when you slack off.

Triggers (each alarm keeps repeating until you fix it, then stops right away):
  phone         a phone in your hand                    -> "PUT THE PHONE AWAY!"
  eyes_closed   eyes shut for a while                   -> "WAKE UP AND STUDY!"
  face_covered  hands covering your face                -> "DON'T COVER YOUR FACE!"
  away          nobody at the desk                      -> "WHERE DID YOU GO?"
  screen        entertainment on your screen            -> "CLOSE IT, THAT'S NOT STUDY!"

How it avoids false alarms:
  - Votes, not single frames: a problem has to fill most of a time window, so flickery detections can't add up.
  - Reading mode: looking down at a book or notes makes eyelids look closed, so with your head down
    the eyes check waits much longer.
  - Presence: "away" needs both no face AND no person in view (bending over your notes isn't away).
  - Covering: a hand on your chin or a cup at your mouth isn't covering your face.

First run: a one-minute setup (personal_setup.py) learns your eyes (glasses or not), your face and your
own phone, and saves them, so every later start is instant. C runs it again.

Connected to the island game (run_study.bat = study_monitor.py --game): the game only counts study time
while you're focused here, and every alarm costs +2 minutes in the game. See game_bridge.py.

Keys (with the window focused): P / Space = pause/resume, C = redo setup, Q / Esc = quit.

Frames are processed in memory only and never written to disk. logs/monitor_log.csv records only
times, alarms and the numbers behind them (no images), so wrong alarms can be looked into.
"""
import csv
import ctypes
import json
import math
import sys
import threading
import time
import urllib.request
from collections import deque
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
import pygame
from mediapipe.tasks.python import BaseOptions, vision
from ultralytics import YOLO

from game_bridge import Bridge
from personal_setup import PHONE_FILE, Profile, Setup
from screen_watch import ScreenWatcher, close_distraction

# ---------------------------------------------------------------- settings
CAMERA_INDEX = 0
CAPTURE_WIDTH, CAPTURE_HEIGHT = 1280, 720   # your webcam also does 1920x1080, but it's slower

# Each check: how long a window it looks at, what share of that window must show the problem,
# and how long the problem must be gone before the alarm stops.
#                  window s  share  release s
VOTES = {
    "phone":        (1.0,     0.50,  1.5),   # sound within ~1.5 s of picking up a phone
    "eyes_closed":  (1.5,     0.70,  0.6),   # head up: about 1.5 s of closed eyes (a blink is < 0.4 s)
    "eyes_reading": (5.0,     0.80,  0.6),   # head clearly down over a book: lids look half closed, so wait longer
    "face_covered": (1.5,     0.70,  1.0),
    "away":         (10.0,    0.90,  1.0),
    "screen":       (8.0,     0.75,  0.5),   # screen checks come every ~4 s, so two must agree
}
PHONE_CONFIDENCE = 0.45         # YOLO confidence a phone needs
PHONE_SURE_CONFIDENCE = 0.60    # this sure = trusted as is; below it, it must also be in a hand and look like your phone
HAND_MEMORY_SECONDS = 1.0       # a hand seen this recently still counts (hands holding a phone flicker)

FACE_COVERED_CHECK = False      # "DON'T COVER YOUR FACE!" alarm: turned off for now (set True to bring it back)
SCREEN_WATCH = True             # judge what's on your screen too (settings in screen_watch.py)
CLOSE_AFTER_REMINDERS = 10      # ignore the screen alarm this many times and it closes the thing itself

PHONE_MODEL = "yolo11n.pt"
PHONE_IMGSZ = 640
PHONE_NEEDS_HAND = True         # only count a phone that's in your hand, not things lying around
PHONE_MIN_AREA, PHONE_MAX_AREA = 0.003, 0.35   # fraction of the frame; rejects specks and big objects
PERSON_CONFIDENCE = 0.40

REPEAT_GAP_SECONDS = 0.4        # pause between repeats of an alarm clip

COCO_PERSON, COCO_CELL_PHONE = 0, 67
EVENT_PRIORITY = ["phone", "screen", "eyes_closed", "face_covered", "away"]

# Face-mesh landmark ids around each eye: corner, top, top, corner, bottom, bottom.
LEFT_EYE = (33, 160, 158, 133, 153, 144)
RIGHT_EYE = (362, 385, 387, 263, 373, 380)

ROOT = Path(__file__).resolve().parent
MODELS = ROOT / "models"
SOUNDS = ROOT / "sounds"
LOG_FILE = ROOT / "logs" / "monitor_log.csv"

MODEL_URLS = {
    "face_landmarker.task": "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
    "hand_landmarker.task": "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
}

# What the game shows when it stops counting your time
GAME_REASONS = {
    "phone": "Phone in your hand", "screen": "Something distracting on screen", "eyes_closed": "Eyes closed",
    "face_covered": "Face covered", "away": "You left the desk",
}

EVENTS = {
    "eyes_closed": "WAKE UP AND STUDY!",
    "face_covered": "DON'T COVER YOUR FACE!",
    "phone": "PUT THE PHONE AWAY!",
    "away": "WHERE DID YOU GO?",
    "screen": "CLOSE IT, THAT'S NOT STUDY!",
}


# ---------------------------------------------------------------- helpers
def model_path(name):
    path = MODELS / name
    if not path.exists():
        print(f"Downloading {name} ...")
        MODELS.mkdir(exist_ok=True)
        urllib.request.urlretrieve(MODEL_URLS[name], path)
    return str(path)


def find_sound(name):
    # Your own clip wins: drop sounds/<name>.mp3 or .ogg next to the default .wav.
    for ext in (".mp3", ".ogg", ".wav"):
        path = SOUNDS / f"{name}{ext}"
        if path.exists():
            return path
    return None


def load_sound(name):
    path = find_sound(name)
    return pygame.mixer.Sound(str(path)) if path else None


def open_camera():
    for backend in (cv2.CAP_DSHOW, cv2.CAP_ANY):
        cap = cv2.VideoCapture(CAMERA_INDEX, backend)
        if cap.isOpened():
            # MJPG lets the webcam send HD at full frame rate over USB.
            cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, CAPTURE_WIDTH)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, CAPTURE_HEIGHT)
            return cap
    raise SystemExit("Could not open the webcam. Is another app using it?")


def boxes_overlap(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def expand_box(box, margin):
    x1, y1, x2, y2 = box
    w, h = x2 - x1, y2 - y1
    return (x1 - w * margin, y1 - h * margin, x2 + w * margin, y2 + h * margin)


def landmark_box(landmarks):
    xs = [p.x for p in landmarks]
    ys = [p.y for p in landmarks]
    return (min(xs), min(ys), max(xs), max(ys))


def phone_rejection(box, w, h, hand_boxes, need_hand=PHONE_NEEDS_HAND):
    """Why a YOLO 'phone' doesn't count, or None if it does."""
    x1, y1, x2, y2 = box
    area = (x2 - x1) * (y2 - y1) / (w * h)
    if not PHONE_MIN_AREA <= area <= PHONE_MAX_AREA:
        return "size"
    norm = (x1 / w, y1 / h, x2 / w, y2 / h)
    if need_hand and not any(boxes_overlap(expand_box(norm, 0.3), hand) for hand in hand_boxes):
        return "no hand"
    return None


def restore_window(title):
    """Un-minimize our window without stealing focus, so you can't just hide it."""
    user32 = ctypes.windll.user32
    hwnd = user32.FindWindowW(None, title)
    if hwnd and user32.IsIconic(hwnd):
        user32.ShowWindow(hwnd, 4)   # SW_SHOWNOACTIVATE


def eye_aspect_ratio(landmarks, ids, w, h):
    # Eyelid gap divided by eye width: roughly 0.25-0.35 open, under 0.15 closed.
    p = [np.array((landmarks[i].x * w, landmarks[i].y * h)) for i in ids]
    vertical = np.linalg.norm(p[1] - p[5]) + np.linalg.norm(p[2] - p[4])
    return vertical / (2 * np.linalg.norm(p[0] - p[3]) + 1e-6)


def face_signals(face_res, w, h):
    """Eye signals (glasses can confuse one more than the other), head pitch and downward gaze."""
    lms = face_res.face_landmarks[0]
    scores = {c.category_name: c.score for c in face_res.face_blendshapes[0]}
    pitch = None
    if face_res.facial_transformation_matrixes:
        m = np.asarray(face_res.facial_transformation_matrixes[0]).reshape(4, 4)
        pitch = math.degrees(math.atan2(m[2, 1], m[2, 2]))
    return {
        "blink": (scores["eyeBlinkLeft"] + scores["eyeBlinkRight"]) / 2,
        "ear": (eye_aspect_ratio(lms, LEFT_EYE, w, h) + eye_aspect_ratio(lms, RIGHT_EYE, w, h)) / 2,
    }, pitch, (scores["eyeLookDownLeft"] + scores["eyeLookDownRight"]) / 2


class Vote:
    """Turns noisy per-frame yes/no into a steady alarm: it fires only when the problem fills most of
    a recent time window, and stops once the problem has been gone for `release` seconds."""

    def __init__(self, window, share, release):
        self.window, self.share, self.release = window, share, release
        self.samples = deque()
        self.reset()

    def reset(self):
        self.samples.clear()
        self.active = False
        self.clear_since = None

    def ratio(self):
        return sum(s for _, s in self.samples) / len(self.samples) if self.samples else 0.0

    def update(self, seen, now):
        self.samples.append((now, seen))
        while self.samples and now - self.samples[0][0] > self.window:
            self.samples.popleft()
        if not self.active:
            covered = now - self.samples[0][0] >= self.window * 0.9
            if covered and self.ratio() >= self.share:
                self.active = True
                self.clear_since = None
        elif seen:
            self.clear_since = None
        else:
            self.clear_since = self.clear_since or now
            if now - self.clear_since >= self.release:
                self.reset()
        return self.active


class EventLog:
    """One line per alarm and its end, with the numbers behind it. No images."""

    def __init__(self):
        LOG_FILE.parent.mkdir(exist_ok=True)
        new = not LOG_FILE.exists()
        self.file = open(LOG_FILE, "a", newline="", encoding="utf-8")
        self.writer = csv.writer(self.file)
        if new:
            self.writer.writerow(["time", "what", "check", "details"])

    def write(self, what, check, details=""):
        self.writer.writerow([time.strftime("%Y-%m-%d %H:%M:%S"), what, check, details])
        self.file.flush()

    def close(self):
        self.file.close()


class Alarm:
    """Loops the clip for the current problem until it's fixed, then stops immediately."""

    def __init__(self):
        self.channel = pygame.mixer.Channel(0)
        self.sounds = {}
        for event in EVENTS:
            path = find_sound(event)
            if path:
                self.sounds[event] = pygame.mixer.Sound(str(path))
                print(f"  {event:<13} -> {path.name}")
            else:
                print(f"  {event:<13} -> (no sound file, banner only)")
        self.current = None
        self.next_play = 0.0
        self.reminders = 0              # how many times the current alarm has been played

    def update(self, event, now):
        if event != self.current:
            self.channel.stop()
            self.current = event
            self.next_play = now
            self.reminders = 0
            if event:
                print(f"[{time.strftime('%H:%M:%S')}] {EVENTS[event]}")
        if event not in self.sounds:
            return
        if self.channel.get_busy():
            self.next_play = now + REPEAT_GAP_SECONDS
        elif now >= self.next_play:
            self.channel.play(self.sounds[event])
            self.reminders += 1

    def finished_reminder(self, count):
        """True once the clip has played `count` times and the last one has finished."""
        return self.reminders >= count and not self.channel.get_busy()


class ObjectDetector(threading.Thread):
    """Runs YOLO on the newest frame in the background so the video stays smooth.
    Reports people, and phones as (box, confidence, is it yours?, source, match gap). With your phone
    learned in setup, YOLO "phones" that don't look like yours (calculator, remote...) are ignored.
    It never adds phones of its own: only YOLO finds them."""

    def __init__(self, model):
        super().__init__(daemon=True)
        self.model = model
        self.matcher = None
        self.lock = threading.Lock()
        self.frame = None
        self.phones, self.people = [], []
        self.running = True

    def submit(self, frame):
        with self.lock:
            self.frame = frame

    def clear(self):
        with self.lock:
            self.frame, self.phones, self.people = None, [], []

    def latest(self):
        with self.lock:
            return self.phones, self.people

    def run(self):
        if PHONE_FILE.exists():
            try:
                from personal_setup import PhoneMatcher
                self.matcher = PhoneMatcher()
            except Exception as error:
                print(f"Couldn't load your phone ({error}); using the general detector.")
        while self.running:
            with self.lock:
                frame, self.frame = self.frame, None
            if frame is None:
                time.sleep(0.01)
                continue
            # Let all 80 classes compete with class-agnostic NMS, so a remote, calculator or
            # book gets labelled as what it most resembles instead of as a weak "phone".
            result = self.model(frame, conf=min(PERSON_CONFIDENCE, PHONE_CONFIDENCE), imgsz=PHONE_IMGSZ, agnostic_nms=True, verbose=False)[0]
            phones, people = [], []
            for box, cls, score in zip(result.boxes.xyxy.int().tolist(), result.boxes.cls.int().tolist(), result.boxes.conf.tolist()):
                if cls == COCO_CELL_PHONE and score >= PHONE_CONFIDENCE:
                    phones.append((box, score, True, "detector", None))
                elif cls == COCO_PERSON and score >= PERSON_CONFIDENCE:
                    people.append(box)
            matcher = self.matcher
            if matcher and matcher.ready:
                from personal_setup import crop
                for i, (box, score, _, source, _) in enumerate(phones):
                    image = crop(frame, box)
                    ok, gap = matcher.match(image) if image else (False, None)
                    phones[i] = (box, score, ok, source, gap)
            with self.lock:
                self.phones, self.people = phones, people


# ---------------------------------------------------------------- drawing
def draw_banner(frame, text, color=(0, 0, 200), text_color=(255, 255, 255)):
    h, w = frame.shape[:2]
    overlay = frame.copy()
    cv2.rectangle(overlay, (0, h // 2 - h // 7), (w, h // 2 + h // 7), color, -1)
    cv2.addWeighted(overlay, 0.75, frame, 0.25, 0, frame)

    font, thickness = cv2.FONT_HERSHEY_DUPLEX, max(3, w // 300)
    scale = 3.0 * w / 1280
    while scale > 0.5 and cv2.getTextSize(text, font, scale, thickness)[0][0] > w - 40:
        scale -= 0.1
    (tw, th), _ = cv2.getTextSize(text, font, scale, thickness)
    cv2.putText(frame, text, ((w - tw) // 2, (h + th) // 2), font, scale, text_color, thickness, cv2.LINE_AA)


def draw_hud(frame, lines):
    """Info lines on a dark see-through panel: crisp even when the window is shrunk (no outline to blur)."""
    if not lines:
        return
    s = frame.shape[1] / 1280
    font, scale, thick = cv2.FONT_HERSHEY_SIMPLEX, 0.8 * s, max(2, round(2 * s))
    line_h = int(36 * s)
    pad = int(12 * s)
    width = max(cv2.getTextSize(line, font, scale, thick)[0][0] for line in lines)
    x2, y2 = min(frame.shape[1], pad * 2 + width), pad + line_h * len(lines) + pad // 2
    panel = frame[0:y2, 0:x2]
    cv2.addWeighted(panel, 0.35, np.zeros_like(panel), 0.65, 0, panel)
    for i, line in enumerate(lines):
        color = (255, 255, 255) if line.startswith("[") else (120, 255, 140)   # key help in white
        cv2.putText(frame, line, (pad, pad + line_h * (i + 1) - int(10 * s)), font, scale, color, thick, cv2.LINE_AA)


# ---------------------------------------------------------------- main loop
def main():
    print("Loading models ...")
    face_model = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=model_path("face_landmarker.task")),
        running_mode=vision.RunningMode.VIDEO,
        output_face_blendshapes=True,
        output_facial_transformation_matrixes=True,
    ))
    hand_model = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=model_path("hand_landmarker.task")),
        running_mode=vision.RunningMode.VIDEO,
        num_hands=2,
    ))
    objects = ObjectDetector(YOLO(str(MODELS / PHONE_MODEL)))
    objects.start()
    window = "Study Monitor"
    screen = ScreenWatcher(ignore_title=window) if SCREEN_WATCH else None
    if screen:
        screen.start()
    log = EventLog()
    bridge = Bridge() if "--game" in sys.argv else None
    if bridge and not bridge.start():
        bridge = None

    pygame.mixer.init()
    print("Sounds:")
    alarm = Alarm()
    voice = pygame.mixer.Channel(1)
    setup = Setup(voice, load_sound)
    profile = Profile.load()
    closing_sound = load_sound("closing")
    cap = open_camera()

    cv2.namedWindow(window, cv2.WINDOW_NORMAL)
    cv2.resizeWindow(window, 960, 540)

    votes = {name: Vote(*args) for name, args in VOTES.items()}

    t0 = time.monotonic()
    last_ts = -1
    paused = False
    waiting = None                  # (studying we asked the game for, until when) after pressing P

    def set_paused(value):
        nonlocal paused
        if value == paused:
            return
        paused = value
        for vote in votes.values():
            vote.reset()
        objects.clear()
        alarm.update(None, time.monotonic())
        if screen:
            screen.paused = paused
            screen.clear()
        print("Paused." if paused else "Resumed.")
    on_top = False
    last_face_box, last_face_at = None, -1e9
    phone_boxes, ignored_boxes = [], []
    notice, notice_until = None, 0.0
    logged = None                   # last alarm written to the log
    recent_hands = []               # (time, box): hands seen in the last moment
    judgment = None
    details = {}

    if profile:
        print("Loaded your setup (eyes, face, phone). Press C to redo it.")
    else:
        setup.start(with_cover=FACE_COVERED_CHECK)
        print("First run: follow the voice through the one-minute setup.")
    while True:
        ok, frame = cap.read()
        if not ok:
            print("Lost the camera feed.")
            break
        frame = cv2.flip(frame, 1)
        now = time.monotonic()
        h, w = frame.shape[:2]
        hud = []
        event = None
        present = False

        # Connected: the game's study session is the switch (setup always runs, so it can finish)
        if bridge:
            game_open, studying = bridge.game_state()
            if waiting and (studying == waiting[0] or now > waiting[1]):
                waiting = None
            if game_open and not waiting and paused == studying:
                set_paused(not studying)

        if paused and not setup.active:
            hud.append("PAUSED - press Start studying in the game, or P here" if bridge else "PAUSED - press P to resume")
        else:
            # MediaPipe VIDEO mode needs strictly increasing timestamps.
            ts = max(int((now - t0) * 1000), last_ts + 1)
            last_ts = ts
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            candidates, people = objects.latest()
            person_there = bool(people)
            person_top = min(p[1] for p in people) / h if people else None
            present = person_there

            # ---- hands (every frame: covering your face and holding your phone both need them)
            hand_res = hand_model.detect_for_video(mp_image, ts)
            hand_boxes = [landmark_box(hand) for hand in hand_res.hand_landmarks]
            hands_px = [(x1 * w, y1 * h, x2 * w, y2 * h) for x1, y1, x2, y2 in hand_boxes]
            recent_hands.extend((now, box) for box in hand_boxes)
            recent_hands[:] = [(t_, b) for t_, b in recent_hands if now - t_ <= HAND_MEMORY_SECONDS]
            objects.submit(frame)

            # ---- face + eyes
            face_res = face_model.detect_for_video(mp_image, ts)
            face_visible = bool(face_res.face_landmarks)
            present = present or face_visible
            eyes_closed = reading = hands_on_face = False
            closedness = None

            metrics = pitch = face_box = None
            if face_visible:
                face_box = landmark_box(face_res.face_landmarks[0])
                last_face_box, last_face_at = face_box, now
                metrics, pitch, _ = face_signals(face_res, w, h)

            if setup.active:
                hud.append(setup.feed(now, frame, face_visible, metrics, pitch, face_box, hands_px, hand_boxes,
                                      [c[0] for c in candidates], person_top))
            elif profile:
                if face_visible:
                    closedness = profile.closedness(metrics)
                    eyes_closed = closedness > profile.threshold
                    reading = profile.looking_down(pitch)
                    hud.append(f"Eyes: {'CLOSED' if eyes_closed else 'open'} ({closedness:.2f} / {profile.threshold:.2f})"
                               f"{'  - head down: reading mode' if reading else ''}")
                else:
                    hud.append("Face: not visible" + (" (you're still in view)" if person_there else ""))
                recent_face = last_face_box if now - last_face_at < 3 else None
                hands_on_face = profile.covered(recent_face, face_visible, hand_boxes, [b for _, b in recent_hands], person_top)

            # ---- phone (candidates arrive from the background thread)
            phone_boxes, ignored_boxes = [], []
            for box, score, yours, source, gap in candidates:
                # A sure detection is trusted (a hand wrapped round a phone hides it from the hand
                # detector, and a playing video changes how the phone looks). Unsure ones, where
                # look-alikes such as calculators show up, must also be in a hand and look like yours.
                sure = score >= PHONE_SURE_CONFIDENCE
                reason = phone_rejection(box, w, h, [b for _, b in recent_hands], need_hand=PHONE_NEEDS_HAND and not sure)
                if not reason and not yours and not sure:
                    reason = "not your phone"
                if reason:
                    ignored_boxes.append((box, reason))
                else:
                    phone_boxes.append((box, score, source))

            # ---- screen (judgments arrive from the background thread every few seconds)
            judgment = screen.latest() if screen else None
            if judgment:
                hud.append(f"Screen: {judgment.verdict} ({judgment.score:+.2f}) {judgment.app}")

            seen = {
                "phone": bool(phone_boxes),
                "eyes_closed": eyes_closed and not reading,
                "eyes_reading": eyes_closed and reading,
                "face_covered": hands_on_face and FACE_COVERED_CHECK,
                "away": not face_visible and not person_there and not hands_on_face,
                "screen": judgment is not None and judgment.verdict == "distraction",
            }
            for name, vote in votes.items():
                vote.update(seen[name], now)
            active = {name: votes[name].active for name in EVENT_PRIORITY}
            active["eyes_closed"] = votes["eyes_closed"].active or votes["eyes_reading"].active
            details = {
                "closedness": None if closedness is None else round(closedness, 2), "reading": reading,
                "phone": [f"{src} {s:.2f}" if s is not None else src for _, s, src in phone_boxes] or None,
                "face": face_visible, "person": person_there,
                "screen": f"{judgment.verdict} {judgment.score:+.2f} {judgment.title[:50]}" if judgment else None,
            }

            if profile and not setup.active:
                event = next((name for name in EVENT_PRIORITY if active[name]), None)
            if phone_boxes:
                hud.append(f"Phone: SEEN ({', '.join(details['phone'])})")

        # ---- setup finished (it saves in the background)
        if setup.result:
            new_profile, matcher = setup.result
            setup.result = None
            print(setup.message)
            log.write("setup", "saved" if new_profile else "failed", setup.message)
            if new_profile:
                profile = new_profile
                if matcher:
                    objects.matcher = matcher
                notice = "ALL SET! I KNOW YOUR EYES, FACE AND PHONE."
            else:
                notice = "SETUP FAILED - PRESS C TO TRY AGAIN"
            notice_until = now + 4
            for vote in votes.values():
                vote.reset()

        alarm.update(event, now)
        if event != logged:
            if event:
                log.write("alarm", event, json.dumps(details))
                if bridge:
                    bridge.distraction(event)   # the game adds its +2 minute penalty
            if logged:
                log.write("end", logged)
            logged = event

        if bridge:
            if paused:
                bridge.update(False, None, "Monitor paused")
            elif setup.active or not profile:
                bridge.update(False, None, "Monitor is setting up")
            elif event:
                bridge.update(False, event, GAME_REASONS[event])
            elif not present:
                bridge.update(False, None, "No one at the desk")
            else:
                bridge.update(True, None, "Focused")

        # Ignored the screen alarm too many times: close the distraction ourselves.
        if (event == "screen" and judgment and judgment.verdict == "distraction"
                and alarm.finished_reminder(CLOSE_AFTER_REMINDERS)):
            action = close_distraction(judgment)
            if action:
                print(f"[{time.strftime('%H:%M:%S')}] Ignored {CLOSE_AFTER_REMINDERS} reminders, {action}: {judgment.title[:70]}")
                notice, notice_until = "YOU DIDN'T LISTEN. CLOSED IT!", now + 4
                if closing_sound:
                    voice.play(closing_sound)
            screen.clear()
            votes["screen"].reset()
            alarm.update(None, now)
            event = None

        # Everything below is for your eyes only; detection above used the raw frame.
        display = frame.copy()
        for (x1, y1, x2, y2), reason in ignored_boxes:
            cv2.rectangle(display, (x1, y1), (x2, y2), (150, 150, 150), 1)
            cv2.putText(display, f"ignored: {reason}", (x1, max(20, y1 - 8)),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.6, (150, 150, 150), 1, cv2.LINE_AA)
        for (x1, y1, x2, y2), score, source in phone_boxes:
            cv2.rectangle(display, (x1, y1), (x2, y2), (0, 0, 255), 3)
            label = f"PHONE {score:.2f}" if score is not None else "YOUR PHONE"
            cv2.putText(display, label, (x1, max(20, y1 - 8)), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 0, 255), 2)

        hud.append("[P] pause  [C] redo setup  [Q] quit")
        draw_hud(display, hud)

        # Jump in front of other windows while yelling, then step back.
        if event == "screen":
            draw_banner(display, f"{EVENTS[event]} ({alarm.reminders}/{CLOSE_AFTER_REMINDERS})")
        elif event:
            draw_banner(display, EVENTS[event])
        elif setup.active:
            draw_banner(display, setup.banner(), color=(170, 90, 20))
        elif now < notice_until:
            draw_banner(display, notice)
        if bool(event) != on_top:
            on_top = bool(event)
            cv2.setWindowProperty(window, cv2.WND_PROP_TOPMOST, 1 if on_top else 0)
        if event:
            restore_window(window)

        cv2.imshow(window, display)
        key = cv2.waitKey(1) & 0xFF
        if key in (ord("q"), 27) or cv2.getWindowProperty(window, cv2.WND_PROP_VISIBLE) < 1:
            break
        if key in (ord("p"), ord(" ")):
            set_paused(not paused)
            phone_boxes, ignored_boxes = [], []
            if bridge and bridge.game_state()[0]:
                # Take the game along: P = take a break / start studying there too
                bridge.request("stop" if paused else "start")
                waiting = (not paused, now + 3)
        if key == ord("c") and not (setup.active and setup.step == "save"):
            setup.start(with_cover=FACE_COVERED_CHECK)
            alarm.update(None, now)
            print("Setup: follow the voice ...")

    objects.running = False
    if screen:
        screen.running = False
    log.close()
    cap.release()
    cv2.destroyAllWindows()
    face_model.close()
    hand_model.close()
    pygame.mixer.quit()


if __name__ == "__main__":
    main()
