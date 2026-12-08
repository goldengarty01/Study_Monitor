/* THE DEEP (premium): 40 dives to real places under the sea, from your own island's lagoon to the bottom of the
   Mariana Trench. Loaded instead of levels.js when the game opens with ?world=deep. Same engine, same rules:
   every dive is 8 discoveries that fill up with focused study, and every zone ends aboard the research ship, where
   you upgrade your submarine. Each creature or find comes with a true fact, so you learn while you study.
   Saves keep working when dives are appended, because a level is identified by its position in the list. */
(function () {
  CW.WORLD = "deep";

  // ---------------------------------------------------------------- dive sites (real coordinates, lon/lat)
  // look picks the 3D seabed: lagoon, reef, kelp, wreck, ruins, ice, blue, twilight, vent, abyss, trench
  const P = (name, lon, lat, look, depth) => ({ name, at: [lon, lat], look, depth });
  CW.PLACES = {
    home: P("Nameless Island lagoon", -151.6, -15.6, "lagoon", 8),
    ribbon: P("Ribbon Reefs, Great Barrier Reef", 145.9, -15.5, "reef", 20),
    raja: P("Raja Ampat, Indonesia", 130.6, -0.5, "reef", 25),
    tubbataha: P("Tubbataha Reefs, Philippines", 119.9, 8.9, "reef", 30),
    andaman: P("Havelock Island, Andaman Islands", 93.0, 12.0, "reef", 25),
    hanifaru: P("Hanifaru Bay, Maldives", 73.0, 5.2, "blue", 20),
    netrani: P("Netrani Island, Karnataka", 74.32, 14.02, "reef", 25),
    dwarka: P("Sunken Dwarka, Gujarat", 68.95, 22.24, "ruins", 12),
    rasmo: P("Ras Mohammed, Red Sea", 34.25, 27.73, "reef", 30),
    thistlegorm: P("Wreck of the SS Thistlegorm", 33.92, 27.81, "wreck", 30),
    dahab: P("The Blue Hole, Dahab", 34.54, 28.57, "blue", 60),
    alexandria: P("Sunken palace, Alexandria", 29.89, 31.21, "ruins", 8),
    azores: P("The Azores", -28.0, 38.5, "blue", 50),
    sargasso: P("Sargasso Sea", -64.0, 28.0, "blue", 15),
    silverbank: P("Silver Bank, Dominican Republic", -69.9, 20.3, "reef", 20),
    belize: P("Great Blue Hole, Belize", -87.53, 17.32, "blue", 120),
    galapagos: P("Darwin Island, Galápagos", -92.0, 1.68, "reef", 30),
    socorro: P("Socorro Islands, Mexico", -110.95, 18.8, "blue", 30),
    monterey: P("Kelp forest, Monterey Bay", -121.9, 36.6, "kelp", 20),
    kona: P("Night dive off Kona, Hawaii", -156.0, 19.6, "twilight", 25),
    canyon: P("Monterey Canyon", -122.0, 36.75, "twilight", 600),
    cortez: P("Sea of Cortez, Mexico", -112.0, 27.0, "twilight", 400),
    ogasawara: P("Ogasawara Islands, Japan", 142.2, 27.1, "twilight", 900),
    epr: P("Black smokers, East Pacific Rise", -104.3, 9.8, "vent", 2500),
    fuca: P("Juan de Fuca Ridge", -129.0, 46.0, "vent", 2200),
    brine: P("Brine pool, Gulf of Mexico", -91.3, 27.7, "abyss", 1000),
    titanic: P("Wreck of the Titanic", -49.95, 41.73, "wreck", 3800),
    lostcity: P("Lost City vents, mid-Atlantic", -42.12, 30.12, "vent", 800),
    prtrench: P("Puerto Rico Trench", -66.0, 19.7, "trench", 8400),
    ccz: P("Clarion-Clipperton abyss", -125.0, 12.0, "abyss", 4500),
    kermadec: P("Kermadec Trench", -177.0, -32.0, "trench", 10000),
    mariana: P("Challenger Deep, Mariana Trench", 142.2, 11.35, "trench", 10935),
  };
  for (const id in CW.PLACES) CW.PLACES[id].id = id;

  // ---------------------------------------------------------------- submarines
  CW.LADDER = ["Snorkel and mask", "Rusty old submarine", "Mini sub", "Twin explorer sub", "Glass-dome sub", "Diesel-electric sub",
    "Research sub", "Deep research sub", "Abyss sub", "Nuclear submarine"];
  /** What each one can do (shown when you unlock it and in the Submarines list). The last one is a game fantasy:
      real nuclear submarines dive a few hundred metres; ours has a titanium hull built for the trench. */
  CW.SUBS = [
    { depth: 5, crew: 1, power: "Your own lungs", speed: "Swimming", text: "Where every diver starts." },
    { depth: 30, crew: 1, power: "Old batteries", speed: "2 knots", text: "The broken submarine Gazam found on a ledge below the island. Patched up, she dives again." },
    { depth: 100, crew: 1, power: "Batteries", speed: "3 knots", text: "Tiny and yellow, with propellers: now you steer yourself." },
    { depth: 300, crew: 2, power: "Batteries", speed: "3 knots", text: "Two seats, a robot arm and a camera. Bring a friend." },
    { depth: 500, crew: 3, power: "Batteries", speed: "3 knots", text: "A clear acrylic dome: the whole ocean around you." },
    { depth: 300, crew: 30, power: "Diesel engines + batteries", speed: "15 knots", text: "A real long-range submarine with a periscope. Diesels charge her batteries at the surface; under water she runs silent." },
    { depth: 1000, crew: 3, power: "Lithium batteries", speed: "2 knots", text: "A titanium research sub, made for the dark twilight zone." },
    { depth: 4500, crew: 3, power: "Lithium batteries", speed: "2 knots", text: "Built for the midnight zone: vents, wrecks and the Titanic." },
    { depth: 8500, crew: 2, power: "Oil-filled batteries", speed: "2 knots", text: "A thick titanium sphere inside a tall frame. Down into the abyss." },
    { depth: 11000, crew: 12, power: "Nuclear reactor", speed: "25 knots", text: "Your flagship: a nuclear reactor for power, a trench-proof titanium hull. Nothing can stop her." },
  ];
  const R = (icon, name, use) => ({ icon, name, use });
  const UPGRADES = {
    2: [R("🟡", "Yellow hull", "Easy to spot from the surface"), R("🌀", "Propeller", "Now you steer yourself"), R("🔋", "Batteries", "Silent electric power"),
      R("🪟", "Front window", "A round porthole to look through"), R("💡", "Headlights", "For caves and murky water"), R("🫧", "Air tanks", "An hour of fresh air"),
      R("🛟", "Emergency float", "Pops you up if anything goes wrong"), R("🏁", "Sea trial", "A lap around the research ship")],
    3: [R("🟠", "Bigger hull", "Room for two seats"), R("🦾", "Robot arm", "Pick up samples gently"), R("📷", "Camera", "Film everything you find"),
      R("🧭", "Sonar", "See with sound in murky water"), R("🌀", "Side thrusters", "Turn on the spot"), R("🔋", "Double batteries", "Longer dives"),
      R("📞", "Underwater phone", "Talk to the ship above"), R("🏁", "Sea trial", "Down to 300 metres and back")],
    4: [R("🫧", "Acrylic dome", "A see-through cabin, thick as a book"), R("🌀", "Four thrusters", "Hover still beside a reef"), R("💡", "LED floodlights", "True colours of the coral"),
      R("🎙️", "Hydrophone", "Listen to whales sing"), R("🧊", "Air cleaner", "Removes the air you breathe out"), R("🪑", "Third seat", "Room for a scientist"),
      R("⚖️", "Ballast tanks", "Fill with water to sink, blow with air to rise"), R("🏁", "Sea trial", "Gliding past the ship's hull")],
    5: [R("🚢", "Long steel hull", "As long as six buses"), R("🗼", "Conning tower", "The tall 'sail' on top"), R("🔭", "Periscope", "Look above the waves while hidden below"),
      R("⛽", "Diesel engines", "They run at the surface and charge the batteries"), R("🔋", "Battery room", "Under water she runs silently on batteries"), R("🌬️", "Snorkel mast", "Breathes air for the diesels just below the surface"),
      R("👩‍✈️", "A crew of 30", "Cooks, engineers and navigators"), R("🏁", "First voyage", "Across the Pacific")],
    6: [R("🛡️", "Titanium hull", "Strong enough for 1,000 metres"), R("🪟", "Thick viewport", "Glass as thick as your hand"), R("🔋", "Lithium batteries", "A whole day of diving"),
      R("🦾", "Science arm", "Gentle grip for jellyfish"), R("🧲", "Drop weights", "Let them go to float back up"), R("💡", "Red lights", "Many deep animals can't see red light"),
      R("🖥️", "Live video", "Scientists watch from the ship"), R("🏁", "Sea trial", "Down to 1,000 metres")],
    7: [R("🛡️", "Pressure sphere", "Built for 4,500 metres of water above you"), R("🧱", "Syntactic foam", "Tiny glass bubbles in resin: floats under huge pressure"), R("🌡️", "Heat shield", "Vent water is hotter than an oven"),
      R("💡", "Light towers", "Light up a whole wreck"), R("🧭", "Inertial navigation", "No GPS works under water"), R("🧪", "Suction sampler", "Like a gentle vacuum cleaner"),
      R("🧯", "Three days of air", "Just in case"), R("🏁", "Sea trial", "Down to 4,500 metres")],
    8: [R("🛡️", "Thick titanium sphere", "Pressure here would crush a car"), R("🏗️", "Tall frame", "Holds the sphere, the lights and the tanks"), R("⚖️", "Iron ballast", "Sinks you down, then drops off"),
      R("🔋", "Oil-filled batteries", "Oil doesn't squash like air"), R("🪟", "Cone windows", "Each window is a cone of thick acrylic"), R("🦾", "Strong arm", "Lift a rock from 8 km down"),
      R("🧯", "Triple safety", "Every system has a backup"), R("🏁", "Sea trial", "Down to 8,500 metres")],
    9: [R("⚛️", "Nuclear reactor", "Heats water into steam that turns the propeller"), R("🛡️", "Titanium hull", "Game fantasy: built for 11,000 metres"), R("🫧", "Oxygen maker", "Splits seawater to make air to breathe"),
      R("🚰", "Water maker", "Turns seawater into drinking water"), R("🌀", "Pump-jet propeller", "Quiet as a whisper"), R("🍲", "Galley and bunks", "Real subs can stay under for months: food runs out first"),
      R("💡", "Trench floodlights", "Light where no sun has ever been"), R("🏁", "Ready for the trench", "Next stop: the bottom of the world")],
  };

  // ---------------------------------------------------------------- the zones
  // Each zone: name, its depth band, the creature pool, its dives in order, and the sub it ends with (aboard the ship).
  CW.CHAPTERS = [
    { name: "Sunlit Reefs", band: "0–30 m", sea: "reef", stops: ["ribbon", "raja", "tubbataha"], builds: 2 },
    { name: "Indian Ocean", band: "0–30 m", sea: "indian", stops: ["andaman", "hanifaru", "netrani", "dwarka"], builds: 3 },
    { name: "Red Sea Secrets", band: "0–60 m", sea: "red", stops: ["rasmo", "thistlegorm", "dahab", "alexandria"], builds: 4 },
    { name: "Atlantic Giants", band: "0–120 m", sea: "atlantic", stops: ["azores", "sargasso", "silverbank", "belize"], builds: 5 },
    { name: "Pacific Wild", band: "0–30 m", sea: "pacific", stops: ["galapagos", "socorro", "monterey", "kona"], builds: 6 },
    { name: "The Twilight Zone", band: "200–1,000 m", sea: "twilight", stops: ["canyon", "cortez", "ogasawara"], builds: 7 },
    { name: "The Midnight Zone", band: "1,000–4,000 m", sea: "midnight", stops: ["epr", "fuca", "brine", "titanic"], builds: 8 },
    { name: "The Abyss", band: "800–8,400 m", sea: "abyss", stops: ["lostcity", "ccz", "prtrench"], builds: 9 },
    { name: "The Hadal Trenches", band: "6,000–11,000 m", sea: "abyss", stops: ["kermadec", "mariana"], builds: null },
  ];
  CW.COMING = ["Under the Arctic ice", "Lake Baikal", "The Amazon river"];

  // ---------------------------------------------------------------- what you discover (all true)
  // prop = how it appears in 3D: fish, school, turtle, ray, shark, whale, dolphin, jelly, octopus, squid, angler, eel,
  // crab, seahorse, clam, coral, kelp, worm, vent, ruin, wreck, chest, nodule, seal, glow, sponge
  const F = (icon, name, use, prop) => ({ icon, name, use, prop });
  const SEAS = {
    reef: [
      F("🐠", "Clownfish", "Slimy skin lets it live safely among stinging anemones", "fish"),
      F("🐢", "Green sea turtle", "A resting turtle can hold its breath for hours", "turtle"),
      F("🐟", "Parrotfish", "It crunches coral and poops out white sand", "fish"),
      F("🐚", "Giant clam", "Can grow over a metre wide and live 100 years", "clam"),
      F("🦈", "Blacktip reef shark", "Shy and fast; it rarely bothers divers", "shark"),
      F("🐍", "Moray eel", "It has a second set of jaws inside its throat", "eel"),
      F("🐙", "Reef octopus", "Three hearts, blue blood, and it changes colour in a blink", "octopus"),
      F("🪸", "Coral garden", "Corals are animals: tiny polyps building stone homes", "coral"),
      F("🐡", "Pufferfish", "Gulps water to blow up like a spiky ball", "fish"),
      F("🦐", "Cleaner shrimp", "Fish line up at its 'cleaning station'", "crab"),
    ],
    indian: [
      F("🦭", "Dugong", "A sea cow that grazes seagrass, cousin of the elephant", "seal"),
      F("🐋", "Whale shark", "The biggest fish on Earth, and it eats tiny plankton", "whale"),
      F("🪽", "Manta ray", "Has one of the biggest brains of any fish", "ray"),
      F("🐢", "Hawksbill turtle", "Its beak picks sponges out of the reef", "turtle"),
      F("🐬", "Spinner dolphins", "They leap and spin up to seven times in the air", "dolphin"),
      F("🐠", "Butterflyfish", "Fake eye-spots near the tail fool hungry fish", "fish"),
      F("⚓", "Ancient stone anchor", "Divers off Gujarat have found stone anchors from long-ago sailors", "ruin"),
      F("🪨", "Carved stone blocks", "Marine archaeologists study ruins under the sea off Dwarka", "ruin"),
      F("🐙", "Mimic octopus", "Pretends to be a lionfish, a sea snake or a flatfish", "octopus"),
    ],
    red: [
      F("🐟", "Anthias swarm", "Thousands of orange fish: all are born female", "school"),
      F("🦁", "Lionfish", "Its frilly fins hide venomous spines", "fish"),
      F("🐠", "Napoleon wrasse", "A huge fish with a bump on its head, as long as a person", "fish"),
      F("🏍️", "Wartime motorbikes", "The Thistlegorm sank in 1941, still full of cargo", "wreck"),
      F("🚂", "Steam locomotive", "The Thistlegorm carried railway engines on her deck", "wreck"),
      F("🗿", "Sunken sphinx", "Divers found statues from Cleopatra's time in Alexandria harbour", "ruin"),
      F("🪸", "Heat-proof corals", "Red Sea corals survive water that kills others", "coral"),
      F("🐬", "Bottlenose dolphins", "They call each other by name-like whistles", "dolphin"),
      F("💃", "Spanish dancer", "A red sea slug that swims by flapping like a dancer's skirt", "octopus"),
      F("🪽", "Blue-spotted stingray", "Bright blue spots warn of a venomous spine in its tail", "ray"),
      F("🐍", "Giant moray", "It opens and closes its mouth to breathe, not to threaten you", "eel"),
      F("🦭", "Red Sea dugong", "A few dugongs still graze the seagrass of the Red Sea", "seal"),
    ],
    atlantic: [
      F("🐋", "Sperm whale", "Dives over 1,000 metres deep to hunt squid", "whale"),
      F("🐋", "Humpback whale", "Its songs can travel for kilometres under water", "whale"),
      F("🌿", "Sargassum forest", "A floating jungle of seaweed in the middle of the ocean", "kelp"),
      F("🐍", "Baby eels", "European eels are born here, then swim all the way to Europe", "eel"),
      F("🐢", "Loggerhead turtle", "Babies drift for years in the Sargasso seaweed", "turtle"),
      F("🦈", "Caribbean reef shark", "It can rest still on the sand", "shark"),
      F("🪨", "Ice-age stalactites", "The Blue Hole was a dry cave before the sea rose", "ruin"),
      F("🪸", "Elkhorn coral", "Its branches look like the antlers of an elk", "coral"),
    ],
    pacific: [
      F("🦈", "Hammerhead school", "Hundreds gather around Darwin Island", "shark"),
      F("🦎", "Marine iguana", "The only lizard on Earth that swims in the sea", "turtle"),
      F("🦭", "Sea lion pup", "Playful, it may blow bubbles at you", "seal"),
      F("🪽", "Giant manta", "Wings as wide as a car is long", "ray"),
      F("🦦", "Sea otters", "They hold hands while they sleep so they don't drift apart", "seal"),
      F("🌿", "Giant kelp", "Can grow over half a metre in a single day", "kelp"),
      F("🐠", "Garibaldi", "A bright orange fish that guards its patch of kelp", "fish"),
      F("✨", "Glowing larvae", "At night, baby animals rise from the deep", "glow"),
    ],
    twilight: [
      F("🐟", "Lanternfish", "Make their own light; every night billions rise to the surface", "school"),
      F("👀", "Barreleye fish", "Its head is see-through, and its eyes look up inside it", "fish"),
      F("🦑", "Humboldt squid", "Flashes red and white to talk to other squid", "squid"),
      F("🦑", "Giant squid", "Has eyes as big as dinner plates", "squid"),
      F("🌈", "Comb jelly", "Rows of tiny hairs scatter light into rainbows", "jelly"),
      F("🪢", "Siphonophore", "A chain of many animals working as one; some are longer than a blue whale", "jelly"),
      F("🪞", "Hatchetfish", "Lights on its belly hide its shadow from hunters below", "fish"),
      F("🧛", "Vampire squid", "Not a vampire: it eats 'marine snow' falling from above", "squid"),
      F("🐧", "Emperor penguins", "They can dive over 500 metres deep", "seal"),
      F("🦐", "Krill swarm", "Tiny shrimp that feed whales, seals and penguins", "school"),
    ],
    midnight: [
      F("🎣", "Anglerfish", "A glowing lure on its head draws prey to its mouth", "angler"),
      F("🪱", "Giant tube worms", "No mouth and no stomach: bacteria inside make their food", "worm"),
      F("🌋", "Black smoker", "Water over 350 °C stays liquid under the crushing pressure", "vent"),
      F("🦀", "Yeti crab", "Grows bacteria on its hairy arms, then eats them", "crab"),
      F("🐙", "Dumbo octopus", "Flaps ear-like fins; it lives deeper than any other octopus", "octopus"),
      F("🐍", "Gulper eel", "Its mouth is far bigger than the rest of its body", "eel"),
      F("🧂", "Brine pool", "A lake on the sea floor, so salty it has a shoreline", "vent"),
      F("🚢", "The Titanic's bow", "She sank in 1912; bacteria are slowly eating the iron", "wreck"),
      F("🪸", "Deep cold-water coral", "Grows without sunlight, in the cold and the dark", "coral"),
    ],
    abyss: [
      F("🐟", "Snailfish", "The deepest fish ever filmed, over 8,000 metres down", "fish"),
      F("🦐", "Giant amphipod", "A shrimp-like scavenger as long as your hand", "crab"),
      F("🐷", "Sea pigs", "Sea cucumbers that walk on little legs across the mud", "worm"),
      F("⚫", "Manganese nodules", "Rocks that grow a few millimetres in a million years", "nodule"),
      F("🧫", "Xenophyophore", "A single living cell as big as your fist", "sponge"),
      F("🏺", "Glass sponge", "Its skeleton is made of glass, and shrimp live inside", "sponge"),
      F("🦵", "Tripod fish", "Stands on three long fins, facing the current", "fish"),
      F("🗜️", "Crushing pressure", "In the deepest trench it's over 1,000 times the pressure at the beach", "glow"),
      F("🌋", "White chimneys", "At Lost City, the vents are white towers as tall as a building", "vent"),
    ],
  };

  // ---------------------------------------------------------------- building the list of dives
  const toRad = d => d * Math.PI / 180;
  function km(a, b) {
    const [lo1, la1] = a.at.map(toRad), [lo2, la2] = b.at.map(toRad);
    const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }
  function rng(seed) {
    let x = seed * 9301 + 49297;
    return () => { x = (x * 9301 + 49297) % 233280; return x / 233280; };
  }
  /** Minutes per dive: the first five 1 hour, up to dive 15 an hour and a half, then 2 hours. */
  const levelMinutes = n => (n <= 5 ? 60 : n <= 15 ? 90 : 120);
  CW.levelMinutes = levelMinutes;
  function split(total, weights) {
    const sum = weights.reduce((a, b) => a + b, 0);
    const out = weights.map(w => Math.max(5, Math.round(total * w / sum)));
    out[out.length - 1] += total - out.reduce((a, b) => a + b, 0);
    return out;
  }
  const short = id => CW.PLACES[id].name.split(",")[0];

  const LEVELS = [{
    kind: "repair", chapter: 0, where: "lagoon", from: "home", to: "home", tierAfter: 1,
    title: "Repair the old submarine",
    intro: "The letter was right: the way down begins beneath this island. On a rocky ledge below the jetty lies an old, broken submarine. Fix her up, and the kingdom below is yours to explore.",
    doneTitle: "The old submarine dives again", doneText: "Patched, charged and sealed tight: time for your first real dive.",
    action: "🫧 Dive to the Great Barrier Reef",
    items: [
      { id: "bell", icon: "🧽", name: "Scrape off barnacles", minutes: 6, use: "Years of shells and seaweed come off" },
      { id: "glass", icon: "🪟", name: "New window glass", minutes: 7, use: "The old one was cracked" },
      { id: "rope", icon: "🩹", name: "Patch the hull", minutes: 7, use: "Seal every rusty hole" },
      { id: "hose", icon: "🫧", name: "Air tanks", minutes: 8, use: "Fresh air for a long dive" },
      { id: "weights", icon: "🔋", name: "Fresh batteries", minutes: 8, use: "Charged on the beach in the sun" },
      { id: "lamp", icon: "🔦", name: "Headlamp", minutes: 7, use: "It flickered when you touched it; now it shines" },
      { id: "seal", icon: "🌀", name: "Straighten the propeller", minutes: 8, use: "A bent blade won't push" },
      { id: "test", icon: "🐠", name: "Test dive", minutes: 9, use: "Clownfish wave at you through the new glass" },
    ],
  }];

  let tier = 1, from = "home";
  CW.CHAPTERS.forEach((ch, ci) => {
    ch.first = ci === 0 ? 0 : LEVELS.length;
    for (const to of ch.stops) {
      const n = LEVELS.length + 1, A = CW.PLACES[from], B = CW.PLACES[to], total = levelMinutes(n);
      const rand = rng(n * 11 + 5);
      const pool = SEAS[ch.sea].map(f => ({ f, k: rand() })).sort((a, b) => a.k - b.k).map(x => x.f);
      // a wreck dive finds its wreck first, ruins their ruins; nowhere else has wrecks or ruins. Then six different finds.
      const special = B.look === "wreck" ? "wreck" : B.look === "ruins" ? "ruin" : null;
      const finds = pool.filter(f => special && f.prop === special).slice(0, 2);
      for (const f of pool) if (finds.length < 6 && !finds.includes(f) && f.prop !== "wreck" && f.prop !== "ruin") finds.push(f);
      const mins = split(total, [0.6, 1, 1.1, 1, 1.15, 1, 1.1, 0.9]);
      const items = [
        { icon: "🫧", name: "Dive", use: `Down to ${B.depth.toLocaleString("en")} metres at ${short(to)}`, prop: "none" },
        ...finds,
        { icon: "📸", name: "Ocean log", use: `Photos and notes from ${short(to)}`, prop: "none" },
      ].map((it, i) => ({ ...it, id: `${it.prop}${i}`, minutes: mins[i] }));
      LEVELS.push({
        kind: "dive", chapter: ci, where: B.look, from, to, tierAfter: tier, km: Math.round(km(A, B)), depth: B.depth,
        title: `Dive: ${short(to)}`,
        intro: `The research ship sails ${Math.round(km(A, B)).toLocaleString("en")} km to ${B.name}. Then down you go in your ${CW.LADDER[tier].toLowerCase()}, to about ${B.depth.toLocaleString("en")} metres. Study, and the sea will show you its secrets.`,
        doneTitle: `Dive complete: ${short(to)}`, doneText: `Everything you saw is in your ocean log.`,
        action: `🚢 Back to the research ship`,
        items,
      });
      from = to;
    }
    if (ch.builds) {
      const sub = CW.LADDER[ch.builds], total = levelMinutes(LEVELS.length + 1);
      const mins = split(total, [1, 1.1, 0.9, 1, 1.1, 1, 0.9, 1]);
      LEVELS.push({
        kind: "upgrade", chapter: ci, where: "ship", from, to: from, tierAfter: ch.builds,
        title: `Build the ${sub.toLowerCase()}`,
        intro: `Aboard the research ship near ${CW.PLACES[from].name}, the engineers are ready. Your ${CW.LADDER[tier].toLowerCase()} makes way for a ${sub.toLowerCase()}: deeper, braver, better.`,
        doneTitle: `Your ${sub.toLowerCase()} is ready`, doneText: "The crane swings her over the side. The deep is waiting.",
        action: `🚀 Launch the ${sub.toLowerCase()}`,
        items: UPGRADES[ch.builds].map((r, i) => ({ ...r, id: `part${i}`, minutes: mins[i], prop: "part" })),
      });
      tier = ch.builds;
    }
    ch.last = LEVELS.length - 1;
  });
  CW.CHAPTERS[0].first = 0;

  const last = LEVELS[LEVELS.length - 1];
  Object.assign(last, {
    title: "The bottom of the world",
    doneTitle: "You reached the Challenger Deep",
    doneText: "10,935 metres down, deeper than Mount Everest is tall. Only a handful of people have ever been here.",
  });
  CW.LEVELS = CW.MISSIONS = LEVELS;

  // ---------------------------------------------------------------- words the game screens use for this world
  CW.WORDS = {
    title: "FOCUS: The Deep",
    hero: "🌊",
    lead: "Study your way down, from your lagoon to the deepest place on Earth.",
    start: "Swim down to the old submarine",
    vehicle: "submarine", vehicles: "Submarines", vehicleIcon: "🛟", ladderBtn: "🛟 Submarines",
    ladderTitle: last => `From snorkel to ${last}`,
    ladderText: "From a rusty old submarine to a nuclear submarine. Each one is built aboard the research ship at the end of a zone, and each one can go deeper, into the next zone.",
    ladderNote: i => (i ? `${CW.SUBS[i].depth.toLocaleString("en")} m · ${CW.SUBS[i].crew} crew` : ""),
    newVehicle: "New submarine",
    newVehicleText: i => { const s = CW.SUBS[i]; return `${s.text}</p><div class="sub-stats"><div><b>${s.depth.toLocaleString("en")} m</b><small>max depth</small></div><div><b>${s.crew}</b><small>crew</small></div><div><b>${s.speed}</b><small>top speed</small></div><div><b>${s.power}</b><small>power</small></div></div><p>`; },
    mapTitle: "Dive sites of the world",
    chapter: "Zone",
    atWork: kind => (kind === "dive" ? "Diving · " : kind === "upgrade" ? "Research ship · " : "Lagoon · "),
    whereNow: (L, s, pct, place) => (L.kind === "dive" && s.stage === "working"
      ? `You're diving at <b>${place(L.to)}</b>, ${pct}% of the dive done.` : `You're at <b>${place(L.kind === "dive" ? L.to : L.from)}</b>.`),
    kindIcon: L => (L.kind === "repair" ? "🛠️" : L.kind === "upgrade" ? "⚙️" : "🫧"),
    doneHero: L => (L.kind === "upgrade" ? "🚀" : L.kind === "repair" ? "🛟" : "📸"),
    listIntro: L => (L.kind === "upgrade" ? "Here's what goes into her:" : L.kind === "dive" ? "What you'll discover, one by one:" : "Here's what you'll need:"),
    finaleHero: "🌊",
    finale: (n, time) => `From a rusty old submarine below your island to a nuclear submarine at the bottom of the Mariana Trench: all ${n} dives, after <b>${time}</b> of study. New seas are on their way.`,
    restart: "Your submarines, your ocean log and all your dives will be erased, and you'll start again in the lagoon.",
    rules: (n, zones) => `
      <li><span>📚</span><div><b>Study to discover.</b> Every 5 to 15 focused minutes you meet a new creature or find, with a true fact about it.</div></li>
      <li><span>🛠️</span><div><b>Start below your island.</b> About 1 hour of study repairs the old submarine Gazam found on a rocky ledge.</div></li>
      <li><span>📱</span><div><b>Distractions cost time.</b> Phone, entertainment, eyes closed or leaving the desk add <b>+2 minutes</b> to the current discovery (at most +6).</div></li>
      <li><span>🌊</span><div><b>Then go deeper.</b> ${n} dives in ${zones} zones, from sunlit coral reefs to the Titanic, glowing vents and the Mariana Trench. Each zone ends aboard the research ship, where you build a better submarine: a mini sub, a glass-dome sub, a diesel-electric sub with a periscope... all the way to your own <b>nuclear submarine</b>.</div></li>`,
  };
})();
