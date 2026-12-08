/* The journey: 65 levels around the world and back home, built from data so more can be appended later.

   Ten chapters of five levels. Most levels are voyages from one port to the next; the fifth level of
   each chapter is a shipyard where you build a better boat. From a wreck on a nameless island to a
   cruise ship in Miami, then through Panama and across the Pacific home to a flagship. To add levels, append places to a new chapter in CHAPTERS (and, if it ends in a
   new boat, a recipe in RECIPES and a name in LADDER). Saves keep working because a level is identified
   by its position in the list. */
(function () {
  // ---------------------------------------------------------------- places (real coordinates, lon/lat)
  // style picks how the place looks in 3D: camp, village, reef, volcanic, town, city, desert, med, caribbean
  const P = (name, lon, lat, style) => ({ name, at: [lon, lat], style });
  CW.PLACES = {
    home: P("Nameless Island", -151.6, -15.6, "camp"),   // fictional, in the South Pacific
    atoll: P("Palm Atoll", -149.9, -17.2, "village"),     // fictional
    moorea: P("Moorea", -149.83, -17.53, "volcanic"),
    papeete: P("Papeete, Tahiti", -149.57, -17.54, "town"),
    raro: P("Rarotonga", -159.78, -21.23, "volcanic"),
    niue: P("Niue", -169.87, -19.05, "reef"),
    tonga: P("Nukuʻalofa, Tonga", -175.2, -21.14, "village"),
    suva: P("Suva, Fiji", 178.44, -18.14, "town"),
    vila: P("Port Vila, Vanuatu", 168.32, -17.73, "town"),
    noumea: P("Nouméa, New Caledonia", 166.45, -22.27, "town"),
    lordhowe: P("Lord Howe Island", 159.08, -31.55, "volcanic"),
    sydney: P("Sydney", 151.21, -33.86, "city"),
    brisbane: P("Brisbane", 153.03, -27.47, "city"),
    cairns: P("Cairns, Great Barrier Reef", 145.77, -16.92, "town"),
    darwin: P("Darwin", 130.84, -12.46, "town"),
    bali: P("Bali", 115.2, -8.65, "volcanic"),
    jakarta: P("Jakarta", 106.85, -6.2, "city"),
    singapore: P("Singapore", 103.82, 1.26, "city"),
    phuket: P("Phuket", 98.39, 7.88, "town"),
    colombo: P("Colombo, Sri Lanka", 79.85, 6.93, "city"),
    male: P("Malé, Maldives", 73.51, 4.18, "reef"),
    kochi: P("Kochi, India", 76.26, 9.97, "town"),
    mumbai: P("Mumbai", 72.84, 18.94, "city"),
    muscat: P("Muscat, Oman", 58.59, 23.61, "desert"),
    aden: P("Aden, Yemen", 45.03, 12.79, "desert"),
    jeddah: P("Jeddah", 39.17, 21.49, "desert"),
    suez: P("Port Said, Suez Canal", 32.3, 31.26, "desert"),
    piraeus: P("Athens (Piraeus)", 23.64, 37.94, "med"),
    valletta: P("Valletta, Malta", 14.51, 35.9, "med"),
    naples: P("Naples", 14.27, 40.84, "med"),
    marseille: P("Marseille", 5.37, 43.3, "med"),
    barcelona: P("Barcelona", 2.17, 41.38, "med"),
    gibraltar: P("Gibraltar", -5.35, 36.14, "med"),
    lisbon: P("Lisbon", -9.14, 38.71, "med"),
    laspalmas: P("Las Palmas, Canary Islands", -15.42, 28.13, "desert"),
    mindelo: P("Mindelo, Cape Verde", -24.99, 16.89, "desert"),
    bridgetown: P("Bridgetown, Barbados", -59.62, 13.1, "caribbean"),
    kingston: P("Kingston, Jamaica", -76.79, 17.97, "caribbean"),
    havana: P("Havana, Cuba", -82.36, 23.13, "caribbean"),
    nassau: P("Nassau, Bahamas", -77.35, 25.06, "caribbean"),
    miami: P("Miami", -80.19, 25.77, "city"),
    cayman: P("George Town, Cayman Islands", -81.38, 19.29, "caribbean"),
    cartagena: P("Cartagena, Colombia", -75.55, 10.4, "town"),
    colon: P("Colón, Panama Canal", -79.9, 9.36, "city"),
    panama: P("Panama City", -79.52, 8.95, "city"),
    galapagos: P("Galápagos Islands", -90.31, -0.74, "volcanic"),
    callao: P("Lima (Callao), Peru", -77.15, -12.05, "city"),
    easter: P("Easter Island", -109.43, -27.15, "volcanic"),
    pitcairn: P("Pitcairn Island", -130.1, -25.07, "volcanic"),
    mangareva: P("Mangareva, Gambier Islands", -134.97, -23.12, "reef"),
    nukuhiva: P("Nuku Hiva, Marquesas", -140.1, -8.91, "volcanic"),
    honolulu: P("Honolulu, Hawaii", -157.86, 21.3, "city"),
    kiritimati: P("Kiritimati (Christmas Island)", -157.4, 1.87, "reef"),
  };
  for (const id in CW.PLACES) CW.PLACES[id].id = id;

  // ---------------------------------------------------------------- boats
  CW.LADDER = ["Broken boat", "Leaf-sail boat", "Raft", "Outrigger canoe", "Sailboat", "Fishing boat", "Schooner",
    "Steam launch", "Yacht", "Ferry", "Ocean liner", "Cruise ship", "Expedition ship", "Flagship"];

  // What each shipyard level builds (index = the boat's place in the ladder)
  const R = (icon, name, use) => ({ icon, name, use });
  const RECIPES = {
    3: [R("🌳", "Breadfruit log", "Hollow it out for a hull"), R("🪓", "Carved hull", "Shaped with a stone adze"), R("🛶", "Outrigger float", "Keeps her steady in the swell"),
      R("🪢", "Coconut lashings", "Bind the float to the hull"), R("🌿", "Pandanus sail", "A crab-claw sail, woven by hand"), R("🏏", "Paddles", "For the calm days"),
      R("🎨", "Carvings", "The village's lucky patterns"), R("🌺", "Launch blessing", "Flowers and a song for the sea")],
    4: [R("🪵", "Hardwood keel", "The backbone of the boat"), R("🪚", "Hull planks", "Steamed and bent into shape"), R("🔩", "Copper nails", "Thousands of them"),
      R("🌲", "Tall mast", "From a Fijian kauri tree"), R("⛵", "Canvas sails", "A mainsail and a jib"), R("🪢", "Rigging", "Stays, sheets and halyards"),
      R("🧭", "Compass", "Never lost again"), R("🎨", "Fresh paint", "White hull, blue stripe")],
    5: [R("🛠️", "Sturdy hull", "Built for rough water"), R("⚙️", "Diesel engine", "No more waiting for wind"), R("🏠", "Wheelhouse", "A dry place to steer from"),
      R("🕸️", "Fishing nets", "Feed yourself on the long legs"), R("🧊", "Ice hold", "Keeps the catch fresh"), R("💡", "Deck lights", "For night fishing"),
      R("📻", "Radio", "Weather reports and company"), R("🎨", "Paint job", "Bright blue, easy to spot")],
    6: [R("🪵", "Long keel", "Fifteen metres of timber"), R("🪚", "Planking", "Caulked and tarred"), R("🌲", "Foremast", "The first of two masts"),
      R("🌲", "Mainmast", "Taller than the foremast"), R("⛵", "Gaff sails", "Four sails, lots of speed"), R("🪢", "Rigging", "Miles of rope"),
      R("⚓", "Anchor & chain", "Iron, from a Bali forge"), R("🐉", "Figurehead", "A carved dragon for the bow")],
    7: [R("🔥", "Boiler", "Where the steam is made"), R("⚙️", "Steam engine", "Pistons and a flywheel"), R("🏭", "Funnel", "Red with a black top"),
      R("🪵", "Teak deck", "Smooth under bare feet"), R("🔔", "Brass fittings", "Polished till they shine"), R("☸️", "Ship's wheel", "Proper steering at last"),
      R("🪨", "Coal bunker", "Fuel for the crossing"), R("📯", "Steam whistle", "Announce yourself in every port")],
    8: [R("🛥️", "Sleek hull", "Fast and light"), R("⚙️", "Twin engines", "Cruising speed: quick"), R("🛋️", "Saloon", "Sofas and big windows"),
      R("🛏️", "Cabins", "Real beds below deck"), R("🧭", "Navigation suite", "Charts on a screen"), R("🛟", "Life rafts", "Safety first"),
      R("✨", "Polish", "Gleaming white"), R("🍾", "Christening", "A splash of juice on the bow")],
    9: [R("🚢", "Steel hull", "Big enough for cars"), R("⚙️", "Diesel engines", "Four of them"), R("🚗", "Car deck", "Room for fifty cars"),
      R("💺", "Passenger lounges", "Seats for hundreds"), R("🪟", "Panorama windows", "Sea views all round"), R("🛟", "Lifeboats", "Bright orange, on davits"),
      R("📡", "Radar mast", "Sees through fog"), R("🎫", "First passengers", "Your first paying guests")],
    10: [R("🚢", "Long steel hull", "Two hundred metres of ship"), R("⚙️", "Steam turbines", "Built for the Atlantic"), R("🏭", "Four funnels", "Red, with black tops"),
      R("🛏️", "Staterooms", "Wood panels and brass"), R("🍽️", "Grand dining room", "Chandeliers and white tablecloths"), R("🎻", "Ballroom", "An orchestra on board"),
      R("🛟", "Lifeboats", "Enough for everyone"), R("🎉", "Maiden voyage", "Crowds wave from the quay")],
    11: [R("🚢", "Mega hull", "A floating town"), R("⚙️", "Pod propulsion", "Quiet and smooth"), R("🏊", "Pool deck", "Sun loungers in rows"),
      R("🎢", "Water slide", "Twisting over the side"), R("🎭", "Theatre", "Shows every night"), R("🍽️", "Restaurants", "Food from every port you visited"),
      R("🛏️", "A thousand cabins", "Balconies over the sea"), R("🎆", "Launch party", "Fireworks over Miami")],
    12: [R("🧊", "Ice-strong hull", "Ready for any sea"), R("⚙️", "Hybrid engines", "Quiet near the wildlife"), R("🚁", "Helipad", "A helicopter for scouting"),
      R("🛶", "Zodiac boats", "For landing on wild beaches"), R("🔭", "Observation lounge", "Glass all the way round"), R("🧪", "Science lab", "Study the sea as you sail it"),
      R("🧥", "Warm cabins", "For the cold Humboldt current"), R("🧭", "Expedition charts", "Islands most people never see")],
    13: [R("🚢", "Giant hull", "The biggest ship you'll ever build"), R("☀️", "Solar panels", "Clean power from the sun"), R("⚙️", "Silent engines", "No smoke over your island"),
      R("🌳", "Rooftop jungle", "Palms like the ones on your beach"), R("🎡", "Ferris wheel", "Views over the whole Pacific"), R("🏟️", "Grand atrium", "Twelve decks high"),
      R("🏝️", "Castaway museum", "Your old leaf-sail boat, on display"), R("🎆", "Homecoming party", "The whole Pacific is invited")],
  };

  // ---------------------------------------------------------------- chapters
  // Each chapter: a name, its sea (picks what you find on the way), voyages in order, and the boat its shipyard builds.
  CW.CHAPTERS = [
    { name: "Castaway", sea: "pacific", stops: ["atoll", "moorea", "papeete"], builds: 3 },
    { name: "Polynesian Crossing", sea: "pacific", stops: ["raro", "niue", "tonga", "suva"], builds: 4 },
    { name: "The Coral Sea", sea: "coral", stops: ["vila", "noumea", "lordhowe", "sydney"], builds: 5 },
    { name: "Reef & Spice Islands", sea: "coral", stops: ["brisbane", "cairns", "darwin", "bali"], builds: 6 },
    { name: "Straits of Asia", sea: "asia", stops: ["jakarta", "singapore", "phuket", "colombo"], builds: 7 },
    { name: "Monsoon Seas", sea: "indian", stops: ["male", "kochi", "mumbai", "muscat"], builds: 8 },
    { name: "Red Sea & Suez", sea: "red", stops: ["aden", "jeddah", "suez", "piraeus"], builds: 9 },
    { name: "The Mediterranean", sea: "med", stops: ["valletta", "naples", "marseille", "barcelona"], builds: 10 },
    { name: "Atlantic Crossing", sea: "atlantic", stops: ["gibraltar", "lisbon", "laspalmas", "mindelo", "bridgetown"], builds: null },
    { name: "Caribbean Dreams", sea: "caribbean", stops: ["kingston", "havana", "nassau", "miami"], builds: 11 },
    { name: "Panama Passage", sea: "caribbean", stops: ["cayman", "cartagena", "colon", "panama"], builds: 12 },
    { name: "The Enchanted Isles", sea: "eastpacific", stops: ["galapagos", "callao", "easter", "pitcairn", "mangareva"], builds: null },
    { name: "Homeward Bound", sea: "homeward", stops: ["nukuhiva", "honolulu", "kiritimati", "home"], builds: 13 },
  ];
  // Shown as what's coming after the last level
  CW.COMING = ["Japan & the Far East", "The Arctic", "The Amazon"];

  // ---------------------------------------------------------------- what you find at sea
  // prop = how it appears in 3D: a floating thing (logs, crate, barrel, bottle, net, buoy, chest, amphora, sack),
  // an animal swimming alongside (dolphin, whale, turtle, fish, bird) or weather (rain, wind)
  const F = (icon, name, use, prop) => ({ icon, name, use, prop });
  const SEAS = {
    any: [
      F("🪵", "Driftwood", "Firewood and spare planks", "logs"), F("🌧️", "Rain squall", "Fill every water skin", "rain"),
      F("📦", "Floating crate", "Tins of food inside", "crate"), F("🍾", "Message in a bottle", "Another map fragment", "bottle"),
      F("🐬", "Dolphins", "They race the bow for a mile", "dolphin"), F("💨", "Trade wind", "The sails fill, you fly", "wind"),
      F("🛢️", "Lost barrel", "Fresh water, still sealed", "barrel"), F("🐟", "Flying fish", "Breakfast lands on deck", "fish"),
      F("🕊️", "Seabirds", "Land can't be far", "bird"), F("🟠", "Drifting buoy", "A good-luck charm", "buoy"),
    ],
    pacific: [
      F("🥥", "Coconut raft", "A tangle of fresh coconuts", "logs"), F("🐢", "Sea turtle", "She swims beside you for a while", "turtle"),
      F("🐚", "Pearl shell", "Polished by the sea", "chest"), F("🧺", "Woven basket", "Lost from a canoe", "sack"),
      F("🐋", "Humpback whale", "A spout on the horizon, then a tail", "whale"),
    ],
    coral: [
      F("🐢", "Green turtle", "Heading for the reef too", "turtle"), F("🗺️", "Reef chart", "Shows the safe channels", "bottle"),
      F("🐋", "Whale pod", "Migrating north", "whale"), F("🪸", "Coral sand", "Ballast for the boat", "sack"),
      F("🦈", "Reef sharks", "Keep your hands inside", "fish"),
    ],
    asia: [
      F("🌶️", "Spice sack", "Cloves and nutmeg, still dry", "sack"), F("🏮", "Paper lantern", "Floated from a festival", "buoy"),
      F("🧶", "Silk bundle", "Wrapped in oilcloth", "crate"), F("🐬", "Spinner dolphins", "Twisting in the air", "dolphin"),
      F("🌊", "Monsoon swell", "Long, rolling waves", "wind"),
    ],
    indian: [
      F("🍵", "Tea chest", "From a cargo ship", "crate"), F("🌬️", "Monsoon wind", "Steady and strong behind you", "wind"),
      F("🐋", "Blue whale", "The biggest animal on Earth", "whale"), F("🥭", "Mango crate", "Ripe and sweet", "crate"),
      F("🐢", "Olive ridley turtles", "Hundreds of them", "turtle"),
    ],
    red: [
      F("🏜️", "Desert wind", "Hot air from the dunes", "wind"), F("🪔", "Brass lamp", "Washed off a dhow", "chest"),
      F("🧭", "Canal pilot", "Shows you the way through", "buoy"), F("🐠", "Reef fish", "Every colour there is", "fish"),
      F("🌴", "Date sack", "Sweet energy for the crossing", "sack"),
    ],
    med: [
      F("🏺", "Ancient amphora", "Two thousand years old", "amphora"), F("🫒", "Olive oil jar", "For cooking on board", "amphora"),
      F("🍋", "Lemon crate", "From a Sicilian orchard", "crate"), F("🐬", "Bottlenose dolphins", "Playing in your wake", "dolphin"),
      F("🌬️", "Mistral", "A cold, fast northern wind", "wind"),
    ],
    atlantic: [
      F("🌊", "Gulf stream", "A current that carries you west", "wind"), F("🐋", "Sperm whale", "A slow, deep breath beside you", "whale"),
      F("🧊", "Cold-water fish", "A big catch", "fish"), F("🛟", "Old life ring", "From a ship named Hope", "buoy"),
      F("🐦", "Storm petrels", "Dancing on the waves", "bird"),
    ],
    eastpacific: [
      F("🦭", "Sea lions", "They follow you, hoping for fish", "dolphin"), F("🐧", "Galápagos penguins", "The only penguins near the equator", "bird"),
      F("🐋", "Blue whale", "The biggest animal that ever lived", "whale"), F("🌊", "Humboldt current", "Cold water pushing you north", "wind"),
      F("🗿", "Carved stone", "A tiny moai, lost from a canoe", "chest"),
    ],
    homeward: [
      F("🌺", "Flower lei", "Floated from a Hawaiian beach", "sack"), F("🏄", "Lost surfboard", "Still waxed", "logs"),
      F("🐋", "Humpback mother and calf", "Heading south, like you", "whale"), F("🐢", "Honu", "A Hawaiian green turtle", "turtle"),
      F("🥥", "Coconut drift", "It tastes like home", "logs"),
    ],
    caribbean: [
      F("💰", "Treasure chest", "Gold coins, maybe real", "chest"), F("🗺️", "Pirate map", "X marks a beach in Jamaica", "bottle"),
      F("🍍", "Pineapple crate", "Sweet cargo", "crate"), F("🐢", "Hawksbill turtle", "Rare and beautiful", "turtle"),
      F("🦩", "Flamingos", "A pink flock overhead", "bird"),
    ],
  };

  // ---------------------------------------------------------------- building the level list
  const toRad = d => d * Math.PI / 180;
  function km(a, b) {
    const [lo1, la1] = a.at.map(toRad), [lo2, la2] = b.at.map(toRad);
    const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }
  /** A small seeded random, so every player gets the same levels. */
  function rng(seed) {
    let x = seed * 9301 + 49297;
    return () => { x = (x * 9301 + 49297) % 233280; return x / 233280; };
  }
  const round5 = m => Math.round(m / 5) * 5;
  /** How long a level takes, in minutes: levels 1-7 one hour, 8-20 two hours, then two to two and a half
      hours (longer for longer crossings). `n` is the level number, `dist` the distance in km (0 in a shipyard). */
  function levelMinutes(n, dist) {
    if (n <= 7) return 60;
    if (n <= 20) return 120;
    return Math.min(150, Math.max(120, round5(60 + dist / 25)));
  }
  CW.levelMinutes = levelMinutes;
  /** Split a total into 8 whole-minute steps with a gentle rhythm (short start, long landfall). */
  function split(total, weights) {
    const sum = weights.reduce((a, b) => a + b, 0);
    const out = weights.map(w => Math.max(5, Math.round(total * w / sum)));
    out[out.length - 1] += total - out.reduce((a, b) => a + b, 0);
    return out;
  }

  const LEVELS = [
    {
      kind: "repair", chapter: 0, where: "home", from: "home", to: "home", tierAfter: 1,
      title: "Repair the boat",
      intro: "You climb out of the barrel onto a quiet beach. An old boat lies wrecked on the sand, with a hole in the hull, cracked planks and no sail. Fix her, and you can sail away. Everything you need is somewhere on this island.",
      doneTitle: "Your boat is ready", doneText: "Patched, floated, rigged and sealed: the wreck is a leaf-sail boat.",
      action: "⛵ Set sail for Palm Atoll",
      items: [
        { id: "cardboard", icon: "📦", name: "Cardboard", minutes: 5, use: "Patch the hole in the hull" },
        { id: "bottles", icon: "🧴", name: "Plastic bottles", minutes: 6, use: "Tie them on as floats" },
        { id: "bamboo", icon: "🎋", name: "Bamboo stem", minutes: 8, use: "Raise a new mast" },
        { id: "leaves", icon: "🍃", name: "Banana leaves", minutes: 8, use: "Weave a sail" },
        { id: "rope", icon: "🪢", name: "Coconut rope", minutes: 7, use: "Lash the rigging" },
        { id: "sap", icon: "🍯", name: "Tree sap", minutes: 8, use: "Seal the cracks" },
        { id: "oar", icon: "🛶", name: "Bamboo oar", minutes: 8, use: "Something to steer with" },
        { id: "supplies", icon: "🥥", name: "Coconuts & water", minutes: 10, use: "Supplies for the voyage" },
      ],
    },
    {
      kind: "voyage", chapter: 0, where: "sea", from: "home", to: "atoll", tierAfter: 2, raft: true,
      title: "Voyage to Palm Atoll",
      intro: "Your island shrinks behind you. Palm Atoll is an hour of sailing away, and the sea carries all sorts of things. Salvage what floats by: on the atoll it will become a proper raft.",
      doneTitle: "Land ho! Palm Atoll", doneText: "Villagers wave from the beach. Everything you salvaged is ready to become a raft.",
      action: "🛠️ Go ashore and build the raft",
      items: [
        { id: "logs1", icon: "🪵", name: "Driftwood logs", minutes: 6, use: "The first logs of a raft", prop: "logs" },
        { id: "fishing", icon: "🎣", name: "Fishing line", minutes: 6, use: "Catch food on the way", prop: "fishing" },
        { id: "rain", icon: "🌧️", name: "Rainwater", minutes: 7, use: "A squall passes: fill the water skins", prop: "rain" },
        { id: "logs2", icon: "🪵", name: "More driftwood", minutes: 8, use: "The raft's deck", prop: "logs" },
        { id: "net", icon: "🕸️", name: "Old fishing net", minutes: 7, use: "Lash the logs together", prop: "net" },
        { id: "bottle", icon: "🍾", name: "Message in a bottle", minutes: 6, use: "A map fragment: there is more out there", prop: "bottle" },
        { id: "tarp", icon: "⛺", name: "Tarp from a crate", minutes: 9, use: "A big sail for the raft", prop: "tarp" },
        { id: "landfall", icon: "🏝️", name: "Landfall", minutes: 11, use: "Bring her into Palm Atoll", prop: "none" },
      ],
    },
  ];

  let tier = 2, from = "atoll";
  CW.CHAPTERS.forEach((ch, ci) => {
    ch.first = ci === 0 ? 0 : LEVELS.length;
    const stops = ci === 0 ? ch.stops.slice(1) : ch.stops;   // chapter 1 starts with the two hand-made levels
    for (const to of stops) {
      const n = LEVELS.length + 1, A = CW.PLACES[from], B = CW.PLACES[to], dist = km(A, B);
      const total = levelMinutes(n, dist);
      const rand = rng(n * 7 + 3);
      const pool = [...SEAS[ch.sea], ...SEAS.any].map(f => ({ f, k: rand() }));
      pool.sort((a, b) => a.k - b.k);
      // six finds, no two of the same kind of prop in a row
      const finds = [];
      for (const { f } of pool) if (finds.length < 6 && !finds.some(x => x.name === f.name || x.icon === f.icon) && (!finds.length || finds[finds.length - 1].prop !== f.prop)) finds.push(f);
      const mins = split(total, [0.6, 1, 1.1, 1, 1.15, 1, 1.1, 1.05]);
      const city = ["city", "town", "med", "caribbean", "desert"].includes(B.style);
      const items = [
        { icon: "⚓", name: "Cast off", use: `Leave ${A.name.split(",")[0]} behind`, prop: "none" },
        ...finds,
        { icon: city ? "🏙️" : "🏝️", name: "Landfall", use: `Bring her into ${B.name.split(",")[0]}`, prop: "none" },
      ].map((it, i) => ({ ...it, id: `${it.prop}${i}`, minutes: mins[i] }));
      LEVELS.push({
        kind: "voyage", chapter: ci, where: "sea", from, to, tierAfter: tier, km: Math.round(dist),
        title: `Voyage to ${B.name.split(",")[0]}`,
        intro: `${Math.round(dist).toLocaleString("en")} km of open water from ${A.name} to ${B.name}, on your ${CW.LADDER[tier].toLowerCase()}. Keep your eyes on the horizon: the sea always brings something.`,
        doneTitle: `Land ho! ${B.name}`, doneText: `You tie up in ${B.name}.`,
        action: `⚓ Go ashore in ${B.name.split(",")[0]}`,
        items,
      });
      from = to;
    }
    if (ch.builds) {
      const boat = CW.LADDER[ch.builds], place = CW.PLACES[from], total = levelMinutes(LEVELS.length + 1, 0) + (LEVELS.length + 1 > 20 ? (ch.builds - 7) * 5 : 0);
      const mins = split(total, [1, 1.1, 0.9, 1, 1.1, 1, 0.9, 1]);
      LEVELS.push({
        kind: "shipyard", chapter: ci, where: "port", from, to: from, tierAfter: ch.builds,
        title: `Build the ${boat.toLowerCase()}`,
        intro: `The shipyard of ${place.name} has a free slipway. With enough study, your ${CW.LADDER[tier].toLowerCase()} makes way for a ${boat.toLowerCase()}. Piece by piece, she takes shape.`,
        doneTitle: `Your ${boat.toLowerCase()} is ready`, doneText: `The whole harbour of ${place.name} comes out to see her.`,
        action: `🚀 Launch the ${boat.toLowerCase()}`,
        items: RECIPES[ch.builds].map((r, i) => ({ ...r, id: `part${i}`, minutes: mins[i], prop: "part" })),
      });
      tier = ch.builds;
    }
    ch.last = LEVELS.length - 1;
  });
  CW.CHAPTERS[0].first = 0;

  // The voyage that brings you home gets its own story
  const homecoming = LEVELS.find(l => l.kind === "voyage" && l.to === "home");
  if (homecoming) {
    Object.assign(homecoming, {
      title: "Homecoming",
      intro: `${homecoming.km.toLocaleString("en")} km to the island where it all began. You left on a patched wreck with a leaf for a sail; you come back around the whole world later. Someone has built a dock on your beach...`,
      doneTitle: "Home at last: Nameless Island",
      doneText: "Your old camp is a village now: the people of Palm Atoll moved in and kept your fire burning. They've saved a spot on the beach for the biggest ship yet.",
      action: "🏝️ Step onto your own beach",
    });
  }
  CW.LEVELS = CW.MISSIONS = LEVELS;
})();
