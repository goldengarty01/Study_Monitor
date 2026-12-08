/* Static game data: settings, geography, route, passengers and missions.
   Coordinates are [longitude, latitude]. */
window.TG = window.TG || {};

TG.CONFIG = {
  SIMULATOR: true,              // buttons drive the game until the Study Monitor is connected
  NM_PER_FOCUS_MIN: 5,          // nautical miles sailed per focused minute
  SLOW_NM_PER_FOCUS_MIN: 2,     // when the coal bunkers are empty
  COAL_RANGE_NM: 1800,          // a full bunker lasts this far
  DAILY_GOAL_MIN: 90,           // focused minutes per day for Galley Duty
  FOOD_PER_DAY: 18,             // % of stores eaten by 2,215 people each day
  GALLEY_FOOD: 25,
  RATIONING_BELOW: 30,
  REPAIR_MIN: 25,               // focused minutes to seal one breached compartment
  WATER_PER_HOUR: 0.05,         // a breached compartment fills in 20 real hours
  PUMP_PER_HOUR: 0.5,           // a sealed compartment drains in 2 hours
  SINK_AT_FLOODED: 5,           // the real ship could survive four flooded compartments
  LIFEBOAT_SEATS: 1178,
  START_DATE: [1912, 3, 10],    // 10 April 1912 (month is 0-based)
};

TG.PASSENGERS = { first: 325, second: 285, third: 710, crew: 895 };   // 2,215 souls
TG.CLASS_NAMES = { first: "First Class", second: "Second Class", third: "Third Class", crew: "Crew" };
TG.DEATH_WEIGHTS = { third: 0.45, crew: 0.35, second: 0.12, first: 0.08 };

// Fictional passengers. Their fate follows their class's losses.
TG.NAMED = [
  { id: "eleanor", name: "Eleanor Whitby", cls: "second", story: "Violinist, travelling to audition for a New York orchestra.",
    letter: "I played my first concert last night. Every note was for the captain who got us here." },
  { id: "tomas", name: "Tomás Ferreira, aged 9", cls: "third", story: "Crossing alone to meet his father, who left two years ago.",
    letter: "Papa was waiting at the pier with a red balloon. Thank you for bringing me to him." },
  { id: "penhallow", name: "Dr. Arthur Penhallow", cls: "second", story: "Country doctor who volunteers in the ship's hospital.",
    letter: "Not one patient lost in my care. A steady ship makes a steady hand." },
  { id: "calloway", name: "Mae & Jonah Calloway", cls: "third", story: "Newlyweds with one suitcase between them and big plans.",
    letter: "We opened our little bakery on Mulberry Street. The first loaf is named after you." },
  { id: "ashdown", name: "Lady Constance Ashdown", cls: "first", story: "Writing a novel about the sea, from the first-class lounge.",
    letter: "My novel is finished. The captain in it is rather heroic. I wonder who inspired him." },
  { id: "fergus", name: "Fergus O'Rourke", cls: "crew", story: "Stoker in Boiler Room 6. His first time at sea.",
    letter: "Shovelled coal for seven days straight and I'd do it again under you, sir." },
  { id: "ingrid", name: "Ingrid Lund", cls: "third", story: "Carrying her grandmother's sewing machine to start a tailoring shop.",
    letter: "The sewing machine survived the crossing, and so did I. Business is good!" },
  { id: "okafor", name: "Samuel Okafor", cls: "second", story: "Engineer, hired to help dig New York's subway tunnels.",
    letter: "Started work on the tunnels today. I think of the engine room every time I hear a drill." },
];

// The maiden-voyage route. Ports are where the ship stops; the rest are waypoints.
TG.ROUTE = [
  { at: [-1.40, 50.84], port: "Southampton", country: "England",
    fact: "Britain's great liner port. The Titanic sailed from here at noon on 10 April 1912." },
  { at: [-1.25, 50.55] },
  { at: [-1.62, 49.78], port: "Cherbourg", country: "France",
    fact: "The ship was too large for the harbour, so she anchored offshore and small tenders ferried passengers out." },
  { at: [-5.00, 49.50] },   // round Land's End, clear of Cornwall
  { at: [-6.80, 50.30] },
  { at: [-8.00, 51.15] },   // approach Queenstown from the open sea
  { at: [-8.30, 51.60], port: "Queenstown", country: "Ireland",
    fact: "Known today as Cobh. The last port of call before the open Atlantic." },
  { at: [-9.00, 51.20] },   // clear of Ireland's south-west headlands
  { at: [-15.0, 51.0] },
  { at: [-30.0, 48.0] },
  { at: [-47.0, 42.5] },
  { at: [-50.0, 41.6] },   // "The Corner", where westbound liners turned for New York
  { at: [-62.0, 40.6] },
  { at: [-73.8, 40.40], port: "New York", country: "United States",
    fact: "Pier 59 was waiting. For millions of immigrants, the Statue of Liberty was their first sight of a new life." },
];

// Rough 1912-chart coastlines, drawn as filled land.
TG.COASTS = [
  // Southampton Water is carved into the south coast so the ship starts afloat.
  { name: "Great Britain", pts: [[-5.7, 50.0], [-3.5, 50.3], [-2.4, 50.6], [-1.6, 50.72], [-1.47, 50.95], [-1.33, 50.95],
    [-1.25, 50.8], [-0.8, 50.75], [0.3, 50.75], [1.4, 51.2], [1.7, 52.6], [0.3, 53.4], [-0.2, 54.5],
    [-1.6, 55.6], [-2.1, 57.1], [-1.8, 57.6], [-3.1, 58.6], [-5.0, 58.6], [-5.7, 57.0], [-6.2, 56.3], [-5.0, 55.0], [-3.0, 54.9],
    [-3.2, 53.4], [-4.6, 53.3], [-4.2, 52.3], [-5.3, 51.8], [-3.0, 51.4], [-4.5, 51.0]] },
  { name: "Ireland", pts: [[-6.0, 52.2], [-6.2, 53.3], [-6.0, 54.0], [-5.5, 54.6], [-6.2, 55.2], [-7.5, 55.3], [-8.5, 54.6],
    [-10.0, 54.2], [-9.9, 53.4], [-9.4, 52.6], [-10.4, 52.0], [-9.6, 51.5], [-8.2, 51.7], [-6.4, 52.2]] },
  { name: "Europe", pts: [[1.6, 50.9], [1.6, 50.2], [0.2, 49.7], [-1.3, 49.6], [-1.9, 49.7], [-1.6, 48.6], [-3.5, 48.8],
    [-4.7, 48.4], [-4.2, 47.8], [-2.5, 47.3], [-1.2, 46.2], [-1.3, 44.5], [-1.8, 43.4], [-5.0, 43.5], [-9.3, 43.0],
    [-8.9, 41.0], [-9.5, 38.7], [-8.9, 37.0], [-6.3, 36.5], [-6.0, 35.0], [5, 35], [5, 51.6], [4.0, 51.4], [2.5, 51.1]] },
  { name: "Newfoundland", pts: [[-52.7, 47.6], [-53.6, 46.6], [-55.9, 47.0], [-59.4, 47.6], [-58.0, 49.0], [-57.0, 51.4],
    [-55.6, 51.6], [-55.4, 49.5], [-53.5, 49.2]] },
  { name: "North America", pts: [[-80, 35], [-75.5, 35.2], [-76.0, 37.0], [-75.0, 38.5], [-74.0, 40.5], [-72.0, 41.0],
    [-70.0, 41.6], [-70.6, 42.6], [-70.2, 43.7], [-67.0, 44.8], [-66.0, 43.8], [-63.5, 44.6], [-60.0, 45.8], [-61.5, 46.2],
    [-64.5, 46.4], [-64.8, 47.8], [-66.0, 49.2], [-62.0, 50.2], [-60.0, 50.2], [-57.0, 51.5], [-56.0, 52.5], [-56.5, 54.0],
    [-60.0, 55.5], [-61.5, 57.0], [-63.0, 58.5], [-64.5, 61], [-80, 61]] },
  { name: "Greenland", pts: [[-50, 62], [-48, 60.8], [-44.5, 59.9], [-42.5, 60.6], [-41, 62]] },
];

TG.MAP_LABELS = [
  { at: [-36, 53.6], text: "NORTH  ATLANTIC  OCEAN", cls: "ocean" },
  { at: [-1.6, 54.4], text: "GREAT BRITAIN", cls: "land small", rot: -70 },
  { at: [-8.1, 53.5], text: "IRELAND", cls: "land small" },
  { at: [1.5, 47.0], text: "FRANCE", cls: "land" },
  { at: [-56.6, 48.6], text: "NEWFOUNDLAND", cls: "land small", rot: -45 },
  { at: [-72, 50], text: "CANADA", cls: "land" },
  { at: [-74.5, 43.2], text: "UNITED STATES", cls: "land small" },
  { at: [-45.5, 60.7], text: "GREENLAND", cls: "land small" },
  { at: [-6, 37], text: "SPAIN & PORTUGAL", cls: "land small" },
];

// Ocean spots for decorative wave marks.
TG.WAVES = [[-25, 55], [-12, 46], [-40, 52], [-55, 38], [-20, 40], [-65, 37.5], [-33, 41.5], [-48, 55], [-14, 56.5],
  [-60, 44], [-28, 50.5], [-42, 37.5], [-8, 41], [-52, 51.5]];

// ---------------------------------------------------------------- the story
// All crew, passengers and ships are fictional. Dates, the coal strike, the bunker fire, the missing
// binoculars, the swamped wireless room and the iceberg's position are historical.
TG.CAPTAIN = "Captain Harland";
TG.FATE = { at: [-50.23, 41.77], label: "41°46'N 50°14'W" };   // where the real ship struck the iceberg
TG.READINESS_NEEDED = 70;      // bridge readiness that lets the ship swing clear
TG.NIGHT_MINUTES = 160;        // the real ship took 2 hours 40 minutes to sink
TG.WARNING_ZONE_NM = 750;      // Chapter 3 begins this far before the iceberg

TG.CHAPTERS = [
  null,
  { title: "Departure", goal: "Reach Queenstown, the last port before the open Atlantic.",
    text: [
      "Southampton, April 1912. A coal strike has emptied half the bunkers in England, and every lump aboard was scraped from other ships.",
      "You are the ship's newest Fourth Officer. {captain} has put you in charge of her daily running: coal, stores, crew and passengers.",
      "Late last night the wireless room copied a message nobody can trace: “ICE. 41°46'N. SUNDAY NIGHT. DO NOT HURRY.” The senior officers laughed. You kept the slip of paper.",
    ] },
  { title: "The Open Atlantic", goal: "Cross the ocean and keep the ship in good order.",
    text: [
      "Ireland fades astern. Ahead lie two thousand miles of open ocean.",
      "The passengers settle in, and the ship's small troubles begin. Keep the wireless operators sharp: after every session, honest self-checks on what you studied keep them at their keys.",
    ] },
  { title: "Warning Signs", goal: "Raise bridge readiness to 70% before the ice field.",
    text: [
      "Sunday is coming. Ships to the west are reporting ice across the lanes.",
      "Every warning that reaches the bridge clearly makes the ship safer, but only if the wireless room is sharp enough to copy it. Lookouts, wireless, morale and speed together make your bridge readiness.",
    ] },
  { title: "The Night", goal: "Save as many souls as you can.",
    text: ["Sunday 14 April, 11:40 PM. A clear, moonless night, the sea as flat as glass."] },
  { title: "Dawn", goal: "Bring her safely into New York.",
    text: ["Morning comes. Whatever happened in the night, the voyage is not over yet."] },
];

// Ice warnings by wireless, by distance before the iceberg. They arrive clearly only if Wireless is 40% or more.
TG.WARNINGS = [
  { before: 700, ship: "S.S. Calderon", text: "Bergs, growlers and field ice reported in 42°N, from 49° to 51°W." },
  { before: 540, ship: "S.S. Amberly", text: "Large icebergs sighted in 41°51'N, 49°52'W. Steamers advised to keep south." },
  { before: 380, ship: "S.S. Hartwell", text: "Passed three large bergs this afternoon. Heavy pack ice to the north." },
  { before: 220, ship: "S.S. Brenton", text: "Much heavy pack ice and great number of large icebergs. Also field ice. Weather clear." },
  { before: 90, ship: "S.S. Ostrava", text: "We are stopped and surrounded by ice. Say, old man, we are stopped and surrounded by ice." },
];

// Short passenger scenes, one shown in the break after a study session. Choices pay off later.
TG.SCENES = [
  { id: "tomas_letter", chapter: 1, who: "tomas", title: "A boy on the stairs",
    text: "Young Tomás is crying on the third-class stairs. He has lost the letter with his father's address in New York.",
    choices: [
      { label: "Help him search the corridors", effect: { morale: 4 }, flag: "tomasHelped",
        result: "You find it under a bunk in the after section. Tomás now knows every corridor in third class, and he won't forget who helped him." },
      { label: "Send him to the purser's office", effect: {},
        result: "The purser is busy. Tomás waits alone in a queue of adults." },
    ] },
  { id: "bunker_fire", chapter: 1, who: "fergus", title: "Smoke in Bunker No. 6",
    text: "Fergus O'Rourke comes up from the stokehold black with soot. The coal in Bunker 6 has been smouldering since Belfast, and it is heating the bulkhead next to it.",
    choices: [
      { label: "Empty the bunker and put it out properly (−10% coal)", effect: { coal: -10 }, flag: "bunkerFixed",
        result: "It takes all night, but the fire is out and the bulkhead is sound." },
      { label: "Keep steaming and keep it quiet", effect: {}, flag: "bunkerHidden",
        result: "The fire smoulders on. The steel of that bulkhead is weakening, and nobody writes it down." },
    ] },
  { id: "doctor", chapter: 2, who: "penhallow", title: "The ship's doctor asks a favour",
    text: "Dr. Penhallow wants a spare storeroom turned into a proper sick bay, with blankets and medical supplies set aside.",
    choices: [
      { label: "Give him the storeroom (−5% food)", effect: { food: -5, health: 10 }, flag: "hospital",
        result: "By evening there are cots, blankets and a red cross painted on the door." },
      { label: "Stores are too tight", effect: {},
        result: "He nods politely and goes back to treating patients in the corridor." },
    ] },
  { id: "violin", chapter: 2, who: "eleanor", title: "Music below decks",
    text: "Eleanor Whitby offers to play for the third-class passengers tonight. A first-class gentleman offers to pay handsomely if she plays for his party instead.",
    choices: [
      { label: "Let her play for third class", effect: { morale: 12 }, flag: "concert",
        result: "The general room is packed. People who arrived as strangers leave as neighbours." },
      { label: "First class is paying", effect: { coins: 25 },
        result: "The party is a success. Down below, it is a quiet evening." },
    ] },
  { id: "binoculars", chapter: 3, who: "okafor", title: "The missing binoculars",
    text: "Samuel Okafor points something out: the lookouts in the crow's nest have no binoculars. The key to their locker went ashore at Southampton with an officer who left the ship.",
    choices: [
      { label: "Force the locker open (+20 lookout)", effect: { lookout: 20 }, flag: "binoculars",
        result: "Ten minutes with a crowbar, and the lookouts have their glasses." },
      { label: "Regulations are regulations", effect: {},
        result: "The lookouts will have to rely on their own eyes tonight." },
    ] },
  { id: "messages", chapter: 3, who: "ashdown", title: "The wireless queue",
    text: "Lady Ashdown wants forty telegrams sent to New York tonight. The wireless operators are already buried under passengers' messages.",
    choices: [
      { label: "Ice warnings come first; her messages can wait (+15 wireless)", effect: { wireless: 15, morale: -4 }, flag: "wirelessFirst",
        result: "She is furious. The operators are grateful, and they keep one ear free for the ice reports." },
      { label: "Of course, madam", effect: { wireless: -15, coins: 30 },
        result: "She tips generously. The operators fall further behind." },
    ] },
];

// How the scene choices help on the night
TG.NIGHT_HELP = [
  { flag: "tomasHelped", saved: 40, text: "Tomás knew every corridor in third class and led whole families up to the boat deck." },
  { flag: "hospital", saved: 30, text: "Dr. Penhallow's sick bay had blankets ready; fewer people froze in the boats." },
  { flag: "concert", saved: 20, text: "The third-class passengers trusted each other. They moved calmly, together." },
];

TG.ENDINGS = {
  safe: { title: "The Safe Crossing", text: "The R.M.S. Titanic steams past the Statue of Liberty a little late and completely unremarkable. Nobody will ever write a book about this voyage. That is the greatest compliment a captain can receive. You changed history." },
  survivors: { title: "The Survivors", text: "The ship is gone, but your preparation was not wasted. Boat after boat pulled away full, and far more people lived than history remembers." },
  rescue: { title: "The Rescue", text: "Your wireless operators stayed at their keys to the very end, and their distress calls were heard clearly. The rescue ship arrived hours sooner than history records, pulling people from the water who would otherwise have been lost." },
  tragedy: { title: "The Tragedy", text: "Too few boats got away in time. The sea was calm, the night was cold, and the rescue came too late for most. The memorial wall will remember them. The next voyage can be different." },
};

// Captain's ranks by experience (1 XP per focused minute, plus bonuses for good sessions)
TG.RANKS = [[0, "Cadet"], [120, "Fourth Officer"], [360, "Third Officer"], [900, "Second Officer"],
  [1800, "First Officer"], [3600, "Captain"], [7200, "Commodore"], [15000, "Admiral of the Fleet"]];

// Shipyard upgrades bought with coins. They carry over to every future voyage.
TG.UPGRADES = [
  { id: "binoculars", icon: "🔭", name: "Binoculars for the crow's nest", price: 300, desc: "Lookouts spot icebergs far more often." },
  { id: "boilers", icon: "⚙️", name: "Improved boilers", price: 500, desc: "6 nm per focused minute instead of 5." },
  { id: "bunkers", icon: "🔥", name: "Larger coal bunkers", price: 300, desc: "A full bunker lasts 2,400 nm instead of 1,800." },
  { id: "coldstore", icon: "🧊", name: "Cold storage rooms", price: 250, desc: "Food lasts longer: 13% eaten a day instead of 18%." },
  { id: "bulkheads", icon: "🛠️", name: "Taller bulkheads", price: 600, desc: "She stays afloat with 6 flooded compartments instead of 5." },
  { id: "lifeboats1", icon: "🚣", name: "More lifeboats", price: 400, desc: "Seats for 1,800 instead of 1,178." },
  { id: "lifeboats2", icon: "🛟", name: "Lifeboats for everyone", price: 600, requires: "lifeboats1", desc: "A seat for every one of the 2,215 souls." },
];

// Paint jobs for the 3D ship
TG.LIVERIES = {
  hull: [
    { id: "black", name: "Classic black", price: 0, color: 0x1f1c1a },
    { id: "white", name: "Ivory white", price: 150, color: 0xe6e0d2 },
    { id: "grey", name: "Battleship grey", price: 150, color: 0x6f7579 },
    { id: "navy", name: "Midnight blue", price: 150, color: 0x1d2c4a },
  ],
  funnel: [
    { id: "buff", name: "Classic buff", price: 0, color: 0xc8963e, top: 0x1a1715 },
    { id: "red", name: "Liverpool red", price: 150, color: 0xb8452e, top: 0x1a1715 },
    { id: "black", name: "Coal black", price: 150, color: 0x2a2622, top: 0x111111 },
    { id: "ivory", name: "Ivory & red", price: 150, color: 0xf2eee4, top: 0xa3352a },
  ],
};

TG.ACHIEVEMENTS = [
  { id: "first_session", icon: "⚓", name: "Weigh Anchor", desc: "Finish your first study session." },
  { id: "deep_50", icon: "⏱️", name: "Steady at the Helm", desc: "Study 50 minutes in one session." },
  { id: "no_phone_50", icon: "📵", name: "Eyes on the Horizon", desc: "50 minutes in one session without your phone." },
  { id: "overdrive", icon: "🚂", name: "Full Steam", desc: "Study 90 minutes in one session." },
  { id: "port", icon: "🗺️", name: "Port of Call", desc: "Reach your first port." },
  { id: "dodge_3", icon: "🧊", name: "Iceberg Dodger", desc: "Spot 3 icebergs in time." },
  { id: "crossing", icon: "🗽", name: "New World", desc: "Complete a crossing to New York." },
  { id: "perfect", icon: "🏅", name: "Not a Soul Lost", desc: "Complete a crossing with everyone alive." },
  { id: "streak_3", icon: "🔥", name: "Three Days Running", desc: "Study 3 days in a row." },
  { id: "streak_7", icon: "🌟", name: "A Week at Sea", desc: "Study 7 days in a row." },
  { id: "miles_1000", icon: "🧭", name: "Thousand-Mile Captain", desc: "Sail 1,000 nautical miles in total." },
  { id: "shopper", icon: "🛒", name: "Refit", desc: "Buy your first upgrade or paint job." },
  { id: "history", icon: "📜", name: "History Rewritten", desc: "Swing clear of the iceberg on Sunday night." },
  { id: "every_boat", icon: "🚣", name: "Every Boat Away", desc: "Launch every lifeboat during The Night." },
  { id: "honest", icon: "📡", name: "Sharp Operators", desc: "Hear all five ice warnings clearly." },
];
TG.ACHIEVEMENT_COINS = 25;

TG.MISSIONS = {
  galley: { icon: "🍞", title: "Galley Duty", desc: "Reach today's goal of focused study", reward: "+25% food", penalty: "No fresh stores today" },
  coal: { icon: "🔥", title: "Coal Loading", desc: "One unbroken 50-minute session", reward: "+20% coal", penalty: "−5 morale" },
  lookout: { icon: "🔭", title: "Lookout Watch", desc: "45 focused minutes in a row without touching your phone", reward: "+25 lookout", penalty: "−10 lookout" },
  hull: { icon: "🔧", title: "Hull Inspection", desc: "A 30-minute session with zero screen alarms", reward: "Seals a breach (or +10 morale)", penalty: "−5 morale" },
  overdrive: { icon: "⚙️", title: "Engine Room Overdrive", desc: "One 90-minute deep-work session", reward: "+50 nm bonus", penalty: "−5 morale" },
  medical: { icon: "🏥", title: "Medical Rounds", desc: "Two sessions of 25+ minutes, with a break between", reward: "+15 health", penalty: "−10 health" },
  ballroom: { icon: "🎻", title: "Ballroom Night", desc: "Beat yesterday's focus total", reward: "+15 morale", penalty: "−8 morale" },
};
