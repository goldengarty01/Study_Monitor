"""First-run setup: learns *your* eyes, face and phone once, saves them, and reuses them every time.

  1. Eyes   sit as you study and look at the screen; recording starts only once your face is steady.
            Then close your eyes. Works with or without glasses: both eye signals are measured and
            blended, trusting the one your glasses disturb less.
  2. Face   cover your face with your hands. It learns where your face normally is and how much of it
            your hands cover, so covering is caught fast and a hand on your chin isn't.
  3. Phone  show the front, then the back of your own phone, then empty hands / your other desk things.
            Phone views are only kept when the phone detector actually sees the phone (never just your
            hand). Afterwards, "phones" that don't look like yours (calculator, remote...) are ignored.

Saved in models/my_profile.json and models/my_phone.npz (number fingerprints only, never photos).
Press C in the monitor to run the setup again (new glasses, new room, new phone).
"""
import json
import threading
from collections import deque
from pathlib import Path
from statistics import median, pstdev

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent
PROFILE_FILE = ROOT / "models" / "my_profile.json"
PHONE_FILE = ROOT / "models" / "my_phone.npz"
MODEL_CACHE = ROOT / "models" / "st"

EYE_SAMPLES = 40                # frames of open eyes, then of closed eyes
STEADY_SECONDS = 1.2            # your face must hold still this long before eye samples are taken
STEADY_MOVE = 0.03              # "still" = the face centre moves less than this (fraction of the frame)
COVER_SECONDS = 4
PHONE_SIDE_SECONDS = 6          # front, then back
OTHER_SECONDS = 5               # empty hands / other things
CROP_EVERY = 0.25
LOOKING_DOWN_DEGREES = 20       # head tilted this far from your setup pose = reading/writing
PHONE_CROP_MARGIN = 0.25
PHONE_MARGIN = 0.03             # must look this much more like your phone than like your other things
PHONE_WORDS_PASS = 0.35         # and the image model must agree it's "a phone" rather than a look-alike
PHONE_TEXTS = ["a photo of a smartphone held in a hand", "a photo of a mobile phone screen",
               "a photo of the back of a smartphone with a camera", "a photo of a person holding a cell phone"]
OTHER_TEXTS = ["a photo of a calculator", "a photo of a tv remote control", "a photo of a wallet",
               "a photo of a power bank", "a photo of a notebook", "a photo of a computer mouse", "a photo of a pen",
               "a photo of a cup", "a photo of a book", "a photo of an empty hand", "a photo of a face"]

PROMPTS = {   # step -> (voice clip, what the banner says)
    "open": ("setup_look", "1/3  Sit like you study, look at the screen, eyes OPEN"),
    "close": ("setup_close", "1/3  Now CLOSE your eyes"),
    "cover": ("setup_cover", "2/3  COVER your face with both hands"),
    "front": ("setup_front", "3/3  Hold YOUR PHONE up, screen towards the camera"),
    "back": ("setup_back", "3/3  Turn it around: show the BACK of your phone"),
    "other": ("setup_other", "3/3  Put the phone away: show empty hands or other things"),
    "save": (None, "Saving your profile..."),
}


# ---------------------------------------------------------------- small geometry helpers
def overlap_share(a, b):
    """How much of box b is covered by box a (0..1)."""
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    area = max(1e-9, (b[2] - b[0]) * (b[3] - b[1]))
    return ix * iy / area


def angle_diff(a, b):
    return abs((a - b + 180) % 360 - 180)


def grow(box, margin):
    x1, y1, x2, y2 = box
    w, h = x2 - x1, y2 - y1
    return (x1 - w * margin, y1 - h * margin, x2 + w * margin, y2 + h * margin)


def crop(frame, box, margin=PHONE_CROP_MARGIN):
    """Cut a pixel box out of a BGR frame, widened by `margin`, as an RGB image."""
    h, w = frame.shape[:2]
    x1, y1, x2, y2 = grow(box, margin)
    x1, y1, x2, y2 = int(max(0, x1)), int(max(0, y1)), int(min(w, x2)), int(min(h, y2))
    if x2 - x1 < 12 or y2 - y1 < 12:
        return None
    return Image.fromarray(cv2.cvtColor(frame[y1:y2, x1:x2], cv2.COLOR_BGR2RGB))


# ---------------------------------------------------------------- what the setup learned
class Profile:
    def __init__(self, data):
        self.data = data
        self.smoothed = 0.0

    @classmethod
    def load(cls):
        try:
            data = json.loads(PROFILE_FILE.read_text())
            return cls(data) if {"eyes", "face"} <= data.keys() else None
        except (OSError, ValueError):
            return None

    def save(self):
        PROFILE_FILE.parent.mkdir(exist_ok=True)
        PROFILE_FILE.write_text(json.dumps(self.data, indent=2))

    # ---- eyes
    @property
    def threshold(self):
        return self.data["eyes"]["threshold"]

    def raw_closedness(self, metrics):
        signals = self.data["eyes"]["signals"]
        total = sum(s["weight"] for s in signals.values())
        return sum(s["weight"] * (metrics[n] - s["open"]) / s["gap"] for n, s in signals.items()) / total

    def closedness(self, metrics):
        """0 = like your open eyes, 1 = like your closed eyes. Lightly smoothed."""
        self.smoothed = 0.5 * self.smoothed + 0.5 * self.raw_closedness(metrics)
        return self.smoothed

    def looking_down(self, pitch):
        base = self.data["eyes"].get("pitch")
        return pitch is not None and base is not None and angle_diff(pitch, base) > LOOKING_DOWN_DEGREES

    # ---- face
    def covered(self, face_box, face_visible, hands, recent_hands, person_top):
        """Hands over your face. `face_box` is where your face was last seen (or its setup position)."""
        face = self.data["face"]
        ref = face_box or face["box"]
        if sum(overlap_share(hand, ref) for hand in hands) >= face["cover_share"]:
            return True
        # Hands often hide from the hand detector when they're on the face. So: face gone, your head
        # still where it normally is (not bent over notes), and a hand was just near the face.
        home_top = face.get("person_top")
        head_home = person_top is not None and home_top is not None and abs(person_top - home_top) < 0.08
        hand_near = any(overlap_share(hand, grow(ref, 0.5)) > 0.1 for hand in recent_hands)
        return not face_visible and head_home and hand_near


# ---------------------------------------------------------------- your phone
class PhoneMatcher:
    """Recognises your phone (front or back) from image fingerprints made during setup."""

    def __init__(self):
        from sentence_transformers import SentenceTransformer   # heavy: only load when needed
        self.model = SentenceTransformer("clip-ViT-B-32", cache_folder=str(MODEL_CACHE))
        self.lock = threading.Lock()
        self.mine = self.others = None
        self.floor = 0.0
        self.words = self.model.encode(PHONE_TEXTS + OTHER_TEXTS, normalize_embeddings=True)
        if PHONE_FILE.exists():
            data = np.load(PHONE_FILE)
            self.mine, self.others, self.floor = data["mine"], data["others"], float(data["floor"])

    @property
    def ready(self):
        return self.mine is not None and len(self.mine) > 0

    def embed(self, images):
        with self.lock:
            return self.model.encode(images, normalize_embeddings=True, batch_size=16)

    def build(self, mine_images, other_images):
        self.mine = self.embed(mine_images)
        self.others = self.embed(other_images) if other_images else np.zeros((0, self.mine.shape[1]), np.float32)
        # A loose floor (only used if there are no "other things" to compare against)
        own = [np.sort(np.delete(self.mine, i, 0) @ e)[-3:].mean() for i, e in enumerate(self.mine)] if len(self.mine) > 3 else [0.8]
        self.floor = float(min(0.8, np.percentile(own, 10) * 0.9))
        PHONE_FILE.parent.mkdir(exist_ok=True)
        np.savez(PHONE_FILE, mine=self.mine, others=self.others, floor=self.floor)

    def match(self, image):
        """(is it your phone?, how much more it looks like your phone than like your other things)"""
        e = self.embed([image])[0]
        logits = 100 * self.words @ e
        p = np.exp(logits - logits.max())
        looks_like_a_phone = p[:len(PHONE_TEXTS)].sum() / p.sum() >= PHONE_WORDS_PASS
        mine = float(np.sort(self.mine @ e)[-3:].mean())
        if not len(self.others):
            return looks_like_a_phone and mine >= self.floor, mine - self.floor
        others = float(np.sort(self.others @ e)[-3:].mean())
        return looks_like_a_phone and mine - others > PHONE_MARGIN, mine - others


# ---------------------------------------------------------------- the setup itself
class Setup:
    def __init__(self, voice, load_sound):
        self.voice = voice
        self.sounds = {step: load_sound(clip) for step, (clip, _) in PROMPTS.items() if clip}
        self.sounds["done"] = load_sound("setup_done")
        self.sounds["retry"] = load_sound("setup_retry")
        self.active = False
        self.result = None          # (Profile, PhoneMatcher or None) once saved
        self.message = ""

    def start(self, with_phone=True, with_cover=True):
        self.steps = ["open", "close"] + (["cover"] if with_cover else []) + (["front", "back", "other"] if with_phone else []) + ["save"]
        self.i = 0
        self.retried = False
        self.d = {"open": [], "close": [], "pitch": [], "face": [], "person_top": [], "cover": [],
                  "front": [], "back": [], "other": []}
        self.active = True
        self.result = None
        self._enter()

    @property
    def step(self):
        return self.steps[self.i]

    def _enter(self, clip=None):
        self.voice.stop()
        sound = self.sounds.get(clip or self.step)
        if sound:
            self.voice.play(sound)
        self.quiet_since = None
        self.started = None
        self.next_crop = 0.0
        self.track = deque()
        if self.step == "save":
            threading.Thread(target=self._save, daemon=True).start()

    def _next(self):
        self.i += 1
        self._enter()

    def _listening(self, now):
        """True once the spoken instruction has finished and you've had a moment to react."""
        if self.voice.get_busy():
            self.quiet_since = None
            return False
        self.quiet_since = self.quiet_since or now
        return now - self.quiet_since >= 0.7

    def feed(self, now, frame, face_visible, metrics, pitch, face_box, hands_px, hands, phones_px, person_top):
        """Advance the setup with one frame. Returns the line to show under the banner."""
        step = self.step
        if step == "save":
            return "Learning your eyes, face and phone..."
        if not self._listening(now):
            return "Listen..."
        self.started = self.started or now

        if step == "open":
            if not face_visible:
                self.track.clear()
                return "Can't see your face yet - sit where you normally study"
            cx, cy = (face_box[0] + face_box[2]) / 2, (face_box[1] + face_box[3]) / 2
            self.track.append((now, cx, cy))
            while now - self.track[0][0] > STEADY_SECONDS:
                self.track.popleft()
            span = now - self.track[0][0]
            moved = max(abs(x - cx) + abs(y - cy) for _, x, y in self.track)
            if span < STEADY_SECONDS * 0.9 or moved > STEADY_MOVE:
                return "Hold still for a moment..."
            self.d["open"].append(metrics)
            self.d["face"].append(face_box)
            if pitch is not None:
                self.d["pitch"].append(pitch)
            if person_top is not None:
                self.d["person_top"].append(person_top)
            if len(self.d["open"]) >= EYE_SAMPLES:
                self._next()
            return f"Eyes open: {len(self.d['open'])}/{EYE_SAMPLES}"

        if step == "close":
            if face_visible:
                self.d["close"].append(metrics)
            if len(self.d["close"]) >= EYE_SAMPLES:
                if self._eyes_poor() and not self.retried:
                    self.retried = True
                    self.d["open"], self.d["close"] = [], []
                    self.i = self.steps.index("open")
                    self._enter("retry")
                    return "Your glasses may reflect light: tilt the screen or turn a lamp, then again"
                self._next()
            return f"Eyes closed: {len(self.d['close'])}/{EYE_SAMPLES}"

        left = {"cover": COVER_SECONDS, "front": PHONE_SIDE_SECONDS, "back": PHONE_SIDE_SECONDS, "other": OTHER_SECONDS}[step] - (now - self.started)
        if step == "cover":
            home = self._home_face()
            self.d["cover"].append((face_visible, sum(overlap_share(h, home) for h in hands), bool(hands)))
        elif now >= self.next_crop:
            self.next_crop = now + CROP_EVERY
            # Your phone: only what the phone detector itself sees (a hand alone would teach it "hand").
            # Other things: whatever it mistakes for a phone, else your hands.
            sources = phones_px if step != "other" else (phones_px or hands_px)
            if sources:
                image = crop(frame, max(sources, key=lambda b: (b[2] - b[0]) * (b[3] - b[1])))
                if image is not None:
                    self.d[step].append(image)
        if left <= 0:
            self._next()
        return f"{max(0, left):.0f} s"

    def _home_face(self):
        boxes = self.d["face"]
        return tuple(median(b[k] for b in boxes) for k in range(4))

    def _eye_signals(self):
        signals = {}
        for name in self.d["open"][0]:
            opened = [s[name] for s in self.d["open"]]
            closed = [s[name] for s in self.d["close"]]
            gap = median(closed) - median(opened)
            separation = abs(gap) / (pstdev(opened) + pstdev(closed) + 1e-6)
            signals[name] = {"open": median(opened), "gap": gap if abs(gap) > 1e-6 else 1e-6, "separation": round(separation, 2)}
        return signals

    def _eyes_poor(self):
        return max(s["separation"] for s in self._eye_signals().values()) < 1.0

    def _save(self):
        try:
            signals = self._eye_signals()
            best = max(s["separation"] for s in signals.values())
            for s in signals.values():   # blend the signals that work for you; glasses-spoiled ones get no say
                s["weight"] = s["separation"] ** 2 if s["separation"] >= 0.8 or s["separation"] == best else 0.0
            profile = Profile({"eyes": {"signals": signals, "threshold": 0.5,
                                        "pitch": median(self.d["pitch"]) if self.d["pitch"] else None}})
            opened = sorted(profile.raw_closedness(m) for m in self.d["open"])
            closed = sorted(profile.raw_closedness(m) for m in self.d["close"])
            # The "closed" line goes where your open and closed eyes overlap least
            profile.data["eyes"]["threshold"] = round(min(0.7, max(0.3, (opened[int(len(opened) * 0.9)] + closed[int(len(closed) * 0.1)]) / 2)), 3)

            covers = self.d["cover"]
            with_hands = [share for _, share, seen in covers if seen]
            cover_share = 0.3
            if covers and len(with_hands) >= len(covers) * 0.3:
                cover_share = min(0.6, max(0.2, median(with_hands) * 0.5))
            profile.data["face"] = {
                "box": self._home_face(), "cover_share": round(cover_share, 3),
                "person_top": median(self.d["person_top"]) if self.d["person_top"] else None,
                "face_hidden_when_covered": round(sum(not v for v, _, _ in covers) / max(1, len(covers)), 2),
            }
            profile.save()

            matcher = None
            mine = self.d["front"] + self.d["back"]
            if len(mine) >= 6:
                matcher = PhoneMatcher()
                matcher.build(mine, self.d["other"])
            used = ", ".join(f"{n} x{s['weight']:.1f} (separation {s['separation']})" for n, s in signals.items())
            self.message = (f"Setup saved. Eyes: {used}, closed above {profile.threshold:.2f}. "
                            f"Face: covering = hands over {cover_share:.0%} of it. "
                            + (f"Phone: {len(mine)} views of yours, {len(self.d['other'])} of other things."
                               if matcher else f"Phone: the detector saw it only {len(mine)} times, so your phone wasn't learned; "
                                 "using the general detector (press C to try again in better light)."))
            self.result = (profile, matcher)
        except Exception as error:   # never leave the monitor stuck in setup
            self.message = f"Setup failed ({error}). Press C to try again."
            self.result = (None, None)
        self.active = False
        self.voice.stop()
        if self.sounds.get("done") and self.result[0]:
            self.voice.play(self.sounds["done"])

    def banner(self):
        return PROMPTS[self.step][1]
