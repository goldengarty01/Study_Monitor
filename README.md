# Study Monitor

Watches you through the webcam while you study and yells at you when you slack off.

## First run: one-minute setup

The first time you start it, a voice walks you through three steps, and the result is saved
(`models/my_profile.json`, `models/my_phone.npz`: number fingerprints only, never photos). After that it
starts straight away. Press **C** to redo it (new glasses, new room, new phone).

1. **Eyes:** sit as you study and look at the screen; it waits until your face is steady, then records your
   open eyes, then your closed eyes. With or without glasses: it blends two eye signals, trusting the one
   your glasses disturb less, and sets your personal "closed" line.
2. **Face** (skipped while the face-covering check is turned off): cover your face with both hands for 4 s. It learns where your face normally is and how much
   your hands cover it.
3. **Phone:** show the front of your own phone, then the back (6 s each), then put it away and show empty
   hands or hold your calculator/remote (5 s). Only views where the phone detector really sees your phone
   are kept (never just your hand). Afterwards, detected "phones" that don't look like yours are ignored.
   If the detector couldn't see your phone well enough, this step is skipped and the general detector is used.

| You do this | It says |
|---|---|
| Close your eyes (about 1.5 s; 5 s if your head is clearly down over a book) | WAKE UP AND STUDY! |
| Cover your face with your hands (about 1.5 s). **Turned off for now:** `FACE_COVERED_CHECK = False` in `study_monitor.py` | DON'T COVER YOUR FACE! |
| Hold a phone in your hand (about 1.5 s) | PUT THE PHONE AWAY! |
| Leave the desk (10 s with no face and nobody in view) | WHERE DID YOU GO? |
| Open something that isn't study (song, movie, game, social media, random photos) | CLOSE IT, THAT'S NOT STUDY! |

## Avoiding false alarms

- **Votes, not single frames:** a problem must fill most of a time window, so flickering detections can't add up.
- **Reading mode:** with your head tilted clearly down (20°+ from how you sat during setup), lowered
  eyelids are expected; the eyes check waits 5 seconds instead of ~1.5. The HUD shows "reading mode".
- **Presence:** bending over your notes hides your face, but you're still in view, so it isn't "away".
  A hand on your chin or a cup at your mouth isn't "covering your face".
- **Log:** `logs/monitor_log.csv` lists every alarm with the numbers behind it (no images), so you can see
  what went wrong.

## Screen watching (fully offline)

Every 4 seconds it looks at the window you're using and scores three things from -1 (fun) to +1 (study):
its **title** (YouTube video name, file name, page title), the **text** on it (Windows' built-in OCR), and what
it **looks like** (a local CLIP image model). It only alarms when the total is clearly negative twice in a row;
when unsure, it stays quiet. Each verdict is printed in the terminal with its scores, so you can see why.

Instant rules in `screen_watch.py`: `BLOCKED_SITES` / `BLOCKED_APPS` (Netflix, Instagram, Spotify, games, ...)
always fail, `STUDY_APPS` (VS Code, terminal, OneNote, Anki, ...) always pass. Add your own there.
Minimizing the camera window doesn't help: an alarm pops it back up.

Ignore the screen alarm 10 times in a row (`CLOSE_AFTER_REMINDERS`) and it closes the distraction itself:
the browser **tab** (Ctrl+W, other tabs survive), blocked apps like Spotify/Steam/Discord are quit, anything
else gets a normal close (like clicking X, so unsaved-work prompts still appear). It only acts if that exact
window and title are still in front.
Turn screen watching off with `SCREEN_WATCH = False` in `study_monitor.py`.

## The FOCUS website (`run_app.bat`, http://localhost:8780)

The website is **React** (Vite + React 19 + React Router, JavaScript) in `app/`. `run_app.bat` installs the
packages the first time, then runs `npm run dev`. `npm run build` (in `app/`) makes the whole static website,
game included, in `app/dist/`. Supabase settings: `app/.env.local` (copy `app/.env.example`).
- **React pages** (`app/src/pages/`): landing, sign up / log in / forgot password, your page (streak, minutes,
  weekly board), parent approval, privacy.
- **The island game** stays plain HTML/JS in `app/public/island/` (the 3D scene and camera loop don't gain from
  React) and is served at `/island/`. It has its own copy of the Supabase library; its settings file
  (`/island/js/config.js`) is made from `.env.local` by `app/vite.config.js`, so your keys live in one place.

### Accounts, the camera and your progress

Sign-up and login for everyone, built on **Supabase** (accounts, emailed codes, database). Set it up once:
follow `supabase/SETUP.md`, then put your project URL and publishable key in `app/.env.local`.
- **Sign up:** name, email, password, date of birth → a 6-digit code by email confirms the account.
- **Under 18:** a parent's email is required. After the code, the parent gets an email, opens the parent page
  (`/parent.html`), confirms they're 18+ and the parent/guardian, and approves. Until then the account stays
  locked. Every decision is recorded (`consent_log`), as India's DPDP Act requires.
- **Log in, forgot password** (code by email), **log out**, and your page (`/home.html`).
- **Study on the island** (`/island/?webcam=1`): the game with the **webcam monitor running in the browser**
  (`app/public/island/js/webcam.js`, MediaPipe face/hand/object models in `app/public/island/vendor/mediapipe`, nothing installed, no
  video uploaded). First use: a 20-second camera setup (eyes open, eyes closed), saved in the browser.
  "Start studying" switches the camera checks on, "Take a break" off. Study time counts only while it sees
  you focused; eyes closed (about 1.5 s, 5 s when reading), a phone in your hand (about 1.5 s) or leaving the
  desk (10 s) sound an alarm and cost +2 minutes. Studying in another tab keeps working (checks are timed by a
  background thread).
- **Screen watching (optional):** "🖥️ Watch my screen too" asks the browser to share your screen. While you work
  outside the game page, a picture of it is judged every 4 s by an image model (CLIP via transformers.js, ~90 MB
  the first time, then cached); entertainment twice in a row = alarm and +2 minutes. Pictures only: no window
  titles, and it can't close tabs.
- **FOCUS Desktop** (`desktop/focus_desktop.py`, Windows tray app): the website's eyes on the whole computer. It
  tells the game which app, game or browser tab is in front (any browser, Steam/Epic games, VLC, WhatsApp…) and
  judges it by app and window title; it closes the distraction after 10 ignored screen warnings. It never reads
  files, takes no screenshots and sends nothing anywhere; it only answers the FOCUS website on this computer
  (`http://127.0.0.1:47823`). The game requires it (a "Start FOCUS Desktop" card with a download button).
  - `run_desktop.bat`: run it while developing. `build_desktop.bat`: pack it into `FOCUS-Desktop.exe` and put it
    on the website (`app/public/download/`, served at `/download/FOCUS-Desktop.exe`).
  - It adds itself to "start with Windows" on first run (untick in its tray menu). When the site goes online,
    add the real address to `ALLOWED_ORIGINS` in `focus_desktop.py` (or the `FOCUS_ORIGINS` setting).
- **Your progress in your account** (`supabase/schema_2_progress.sql`, `app/public/island/js/cloud.js`): the island is saved
  to your account (continue on any computer); focused minutes go to the server (`add_focus`, which never accepts
  more time than really passed); **streak** = days in a row with 30+ focused minutes; **weekly board** on your page
  with the top 10 (short names) and the top 2 as champions, plus last week's champions.
- **Security:** Row Level Security: people read only their own profile; consent, age and plan can't be
  changed from the browser.
- Files: `app/` (the website), `supabase/schema.sql` + `schema_2_progress.sql`, `supabase/email-templates/`,
  `supabase/SETUP.md`. The privacy notice (`/privacy`) is a draft for a lawyer to review.

## Study for real: `run_study.bat` (monitor + game, connected)

Double-click `run_study.bat`. The webcam monitor starts and opens the island game at http://localhost:8773.
- Study time only counts while the monitor sees you **focused**: at the desk, eyes open, no phone, nothing
  distracting on screen. The game's top bar shows it (📷 Focused / 📷 Phone in your hand / 📷 Monitor offline),
  and the work card says "Not counting" and why.
- Every alarm (phone, screen, eyes closed, face covered, away) costs **+2 minutes** on the current item.
- **One switch for both:** "Start studying" in the game switches the webcam checks on, "Take a break" pauses
  them. P in the webcam window does the same the other way round (takes a break / starts studying in the game).
  While you're not studying, the webcam stays quiet. (The first-run setup always runs.)
- If the monitor is closed, the game stops counting. The test controls are hidden.
- This game has **its own save**, separate from `run_game.bat`'s. The game tab itself never counts as a
  screen distraction.

## FOCUS: Castaway (the study game)

For working on the game alone, double-click `run_game.bat` (keep its window open; the game opens at
http://localhost:8771 with its own development save and the 🧪 test controls).

**Around the world in 65 levels** (about 129 hours of study), in 13 chapters, sailing west from a nameless
island in the South Pacific through Tahiti, Fiji, Sydney, Bali, Singapore, Mumbai, Suez, the Mediterranean,
across the Atlantic to Miami, through the Panama Canal, past Galápagos, Easter Island and Hawaii, and home again. Levels 1 to 7 take **1 hour** each, levels 8 to 20 take **2 hours**, and from level 21 on 2 to 2½ hours (longer crossings take longer). Every level is 8 steps. A distraction adds
**+2 minutes** to the current step (at most +6); you never lose anything, and progress is saved between sessions.

- **Level 1, Repair the boat:** collect cardboard, bottles, bamboo... on the beach; each lands on the wreck.
- **Level 2, Voyage to Palm Atoll:** salvage what floats by; it becomes a raft towed behind you.
- **Voyages** (most levels): your boat crosses the sea as you study.
  Each sea has its own finds (crates, amphorae, treasure chests...), animals swim alongside (dolphins, whales,
  turtles), and weather passes (rain squalls, trade winds).
- **Shipyards** (the last level of most chapters): the next boat appears on the slipway, part by part, from
  blueprint to solid. Raft → outrigger canoe → sailboat → fishing boat → schooner → steam launch → yacht →
  ferry → ocean liner → cruise ship → expedition ship → flagship (built on your own island, level 65).

Every port is built in 3D in its own style: villages, reefs, volcanic islands, towns, cities with towers and
cranes, desert harbours with forts, Mediterranean ports with cypresses, Caribbean bays. The world map (bold land
and sea) shows the whole route; the minimap zooms in on where you are.

**Adding levels:** the journey is data in `app/public/island/js/levels.js`: add places to `CW.PLACES` and a chapter to
`CW.CHAPTERS` (and a recipe and a ladder name if it builds a new boat). The 3D ports, voyages and map follow
automatically, and existing saves carry on into the new levels. Ideas for later chapters: Japan & the Far East, the Arctic, the Amazon.

Code: `engine.js` (rules), `levels.js` (the journey), `world.js` (ports and islands), `models.js` (everything
3D), `scene.js` (camera, sea, animation), `worldmap.js`, `ui.js`, `audio.js`. three.js is bundled in
`app/public/island/vendor`. The 🧪 test controls stand in for the webcam monitor, which will send the same events
(`session_start`, `focus_seconds`, `phone`, `screen`, `eyes_closed`, `away`, `session_end`).

## FOCUS: The Last Voyage (earlier Titanic game, kept for later)

Run it with `run_titanic.bat` (http://localhost:8765).

**The story.** You are a young Fourth Officer. On the first night the wireless room copies a message nobody
can trace: "ICE. 41°46'N. SUNDAY NIGHT. DO NOT HURRY." Five chapters follow the voyage: Departure, The Open
Atlantic, Warning Signs, The Night, Dawn. In *Change history* mode (recommended) your preparation can avoid the
iceberg; in *Historical mode* the collision always happens and the goal is to save as many as you can.

- **Planner and check-ins:** ringing FULL AHEAD asks what you're studying; afterwards you answer two honest
  questions (did you finish your goal, could you explain it without notes). Check-ins power the **Wireless**.
- **Ice warnings** arrive in Chapter 3, clearly only if Wireless is 40% or more; the first clear one asks
  whether to **slow down** (costs extra study time, adds readiness).
- **Bridge readiness** (lookouts, wireless, morale, warnings heard, speed, binoculars) decides Sunday night:
  70%+ swings clear, 50-69% is a survivable glancing blow, below 50% she is struck.
- **The Night:** a special emergency study session. Every focused minute loads the lifeboats; each distraction
  costs 5 minutes; its clock only runs while you study.
- **Break-time scenes:** after a session a passenger may ask for a word; their choices pay off on the night.
- **Four endings** (Safe Crossing, Survivors, Rescue, Tragedy) and a voyage archive in the Captain's Cabin.
  All characters and ships are fictional; dates and incidents follow the real 1912 voyage.

Double-click `run_titanic.bat`. It starts a small local server (`serve_game.py game`, only reachable from this PC)
and opens the game in your browser; keep that window open while playing. You captain the R.M.S. Titanic from
Southampton to New York with 2,215 souls aboard; the ship only sails while you study.

The main screen is a 3D world built from the sea chart (three.js, bundled in `game/vendor`, works offline):
the coastlines become land with hills, each port has a town, lighthouse and sign, and the ship sails the real
route as you study while the camera follows it. Drag to orbit, scroll to zoom (all the way out over the map),
or use the Overview / On deck / The bow / Sky view buttons. The sea chart is a mini-map with minimise and
maximise buttons; the gauges and voyage progress sit in the instrument strip below the scene; "Damage control"
opens the hull diagram with its 16 watertight compartments.

Atmosphere: synthesised sound (sea, wind, rain, gulls, horn, bell, thunder; toggle with the Sound button),
weather that changes along the route (clouds, rain, Grand Banks fog, storms with lightning), northern lights,
dolphins, whales, gulls and passing steamers, and a cinematic camera that cuts between shots while you study.
Big moments get cutscenes: departures with tugs and waving crowds, arrivals, slow-motion iceberg near-misses,
and the Statue of Liberty with fireworks in New York.

Rewards: every session ends with a report card (up to 3 stars, coins, XP). Coins buy shipyard upgrades that
change the rules (binoculars, faster boilers, bigger bunkers, lifeboats for everyone...) and paint jobs. Ranks
go from Cadet to Admiral of the Fleet, a study streak counts days with 25+ focused minutes, and there are
12 achievements. All of it lives in the Captain's Cabin below the scene.

For now a **simulator panel** at the bottom stands in for the webcam monitor (it can also force the weather). Later the Study Monitor will send
the same events (`session_start`, `focus_minute`, `phone`, `screen`, `eyes_closed`, `away`, `session_end`)
through `TG.handle()` in `game/js/engine.js`. Game settings live at the top of `game/js/data.js`.
Progress is saved in the browser.

## Run

Double-click `run.bat`, or:

```
.venv\Scripts\python.exe study_monitor.py
```

A voice walks you through calibration: eyes **open** first, then eyes **closed** until it says "done".
This learns your eyes with your glasses on. Redo it with **C** if your lighting or seat changes.

Every alarm keeps repeating until you fix the problem (put the phone out of view, open your eyes, ...)
and stops as soon as you do.

Keys (click the window first): **P / Space** pause/resume, **C** redo setup, **Q / Esc** quit.

The video is captured at 1280x720 and shown as the camera sees it.

## Use your own audio

Drop a file into `sounds/` named after the event: `eyes_closed`, `face_covered`, `phone`, `away`.
`.mp3` or `.ogg` take priority over the default `.wav`, so e.g. `sounds/eyes_closed.mp3` just works.
The calibration prompts (`calib_open`, `calib_close`, `calib_done`) can be replaced the same way.

## Tuning

All settings are at the top of `study_monitor.py`.

Phone detection only counts a phone that is **in your hand**, phone-sized, and seen for a full second.
Rejected guesses show as thin gray boxes labelled `ignored: no hand` / `ignored: size`, so you can see what it's filtering.
Still too many false alarms? Raise `PHONE_CONFIDENCE` (e.g. 0.55). Missing your real phone? Lower it (e.g. 0.35).

## Setup from scratch

```
py -3.14 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Models download into `models/` on first run. Frames are processed in memory only and never saved.
