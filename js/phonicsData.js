'use strict';
// ============================================================
// PHONICS DATA — js/phonicsData.js
// ------------------------------------------------------------
// CAMPAIGN = the main game mode.
//   6 Worlds × 5 stages = 30 stages, sequenced by the
//   science-of-reading progression children master phonics with:
//
//     World 1 · Rice Paddy Valley  → Phonemic Awareness & Letter Sounds
//     World 2 · Bamboo Dojo Forest → CVC Blending & Segmenting
//     World 3 · Cherry Blossom Temple → Digraphs & Consonant Blends
//     World 4 · Ancient Rice Ruins → Long Vowels (Magic-e & Vowel Teams)
//     World 5 · Mountain Terraces  → Sight Words & Word Families
//     World 6 · Volcanic Peak      → Multisyllabic Words & Mastery
//
//   Each stage tags a `skill` (what it teaches) and `activities`
//   (which mini-game types the boss battle uses):
//     first | last | middle | missing  → phonemic awareness (isolate a sound)
//     letter-sound                      → grapheme→phoneme letter sounds
//     rhyme                             → rhyming (phonemic awareness)
//     segment-it                        → segmenting & blending
//     sight-word                        → whole-word sight recognition
//   `challengeEvery` controls how often a mini-game round appears
//   (1 = every round is a mini-game; great for sight-word stages).
// ============================================================

const PHONICS_DATA = {};
// Classic scripts share lexical bindings. The combat modules read the window property.
if (typeof window !== "undefined") window.PHONICS_DATA = PHONICS_DATA;

// ── World themes (reuse the 6 existing art sets) ──────────────
// dmg / blendTime / bossHp / bossAttack / runnerSpeed are the
// world's *base* values; stages ramp difficulty within the world.
const _WORLDS_META = [
  {
    id:1, name:"Rice Paddy Valley", icon:"🌾",
    skill:"Listening to Sounds",
    desc:"Listen for first, last and middle sounds and rhyming words. Learn letters before the next world.",
    bg:"stage-1-rice-paddy", bossFile:"stage-1-rex", minionFile:"stage-1-tri",
    bossName:"Rex the Rapscallion",
    sentences: ['I see a cat.', 'The sun is up.', 'A dog and a pig.'], storyMode:'listen',
    skyColor:["#87CEEB","#c5e8f8"], groundColor:"#5a8a3c", accentColor:"#ff6b35",
    dmg:14, blendTime:30, bossHp:110, bossAttack:12, runnerSpeed:3.0,
  },
  {
    id:2, name:"Bamboo Dojo Forest", icon:"🎋",
    skill:"CVC Blending & Segmenting",
    desc:"Break words into sounds and blend them back together — the heart of reading!",
    bg:"stage-2-bamboo", bossFile:"stage-2-rapi", minionFile:"stage-2-stego",
    bossName:"Rapi the Ruthless",
    sentences: ['Sam can hop.', 'A big dog can run.', 'A cat sat on a mat.'], heartWords:['a'],
    skyColor:["#4CAF50","#81C784"], groundColor:"#2E7D32", accentColor:"#8BC34A",
    dmg:16, blendTime:26, bossHp:130, bossAttack:14, runnerSpeed:3.4,
  },
  {
    id:3, name:"Cherry Blossom Temple", icon:"🌸",
    skill:"Digraphs & Consonant Blends",
    desc:"Two letters, one sound (sh, ch, th) and zippy blends (cl, fr, st)!",
    bg:"stage-3-cherry-temple", bossFile:"stage-3-brachio", minionFile:"stage-3-ptera",
    bossName:"Brachio the Bold",
    sentences: ['A crab can snap.', 'Chad can spot a fish.', 'A crab and a fish.'], heartWords:['a'],
    skyColor:["#FFB7C5","#FF69B4"], groundColor:"#C2185B", accentColor:"#FF80AB",
    dmg:18, blendTime:24, bossHp:150, bossAttack:16, runnerSpeed:3.8,
  },
  {
    id:4, name:"Ancient Rice Ruins", icon:"🏯",
    skill:"Long Vowels — Magic-e & Vowel Teams",
    desc:"Magic-e and vowel teams make vowels say their names: cake, bike, rain, boat!",
    bg:"stage-4-ruins", bossFile:"stage-4-anky", minionFile:"stage-4-anky",
    bossName:"Anky the Armored",
    sentences: ['Rain hit a boat.', 'A goat can see a kite.', 'A cat sat in a cave.'], heartWords:['a'],
    skyColor:["#795548","#a1887f"], groundColor:"#4E342E", accentColor:"#FF9800",
    dmg:20, blendTime:22, bossHp:170, bossAttack:18, runnerSpeed:4.1,
  },
  {
    id:5, name:"Mountain Rice Terraces", icon:"⛰️",
    skill:"Sight Words & Word Families",
    desc:"Snap up tricky sight words on sight and master rhyming word families.",
    bg:"stage-5-mountain-terraces", bossFile:"stage-5-spino", minionFile:"stage-5-pachy",
    bossName:"Spino the Spinner",
    sentences: ['They said a dog can jump.', 'He said a duck can swim.', 'What can you see?'], heartWords:['a','they','said','he','what','you'],
    skyColor:["#1565C0","#42A5F5"], groundColor:"#1B5E20", accentColor:"#4CAF50",
    dmg:22, blendTime:20, bossHp:185, bossAttack:20, runnerSpeed:4.4,
  },
  {
    id:6, name:"Volcanic Samurai Peak", icon:"🌋",
    skill:"Multisyllabic Words & Mastery",
    desc:"Chunk big words syllable by syllable and prove your phonics mastery!",
    bg:"stage-6-volcanic", bossFile:"stage-6-dilo", minionFile:"stage-6-dilo",
    bossName:"Dilo the Destroyer",
    sentences: ['A rabbit sat at sunset.', 'A robot can stop.', 'A tiger can sprint.'], heartWords:['a'],
    skyColor:["#212121","#B71C1C"], groundColor:"#880E4F", accentColor:"#FF6F00",
    dmg:24, blendTime:18, bossHp:200, bossAttack:22, runnerSpeed:4.8,
  },
];

// Tiny word helper — keeps stage tables readable.
function _w(word, phonemes, hint, extra) {
  return Object.assign({ word, phonemes, hint }, extra || {});
}

const _QUEST_VERBS = [
  'Listen for', 'Catch', 'Bridge', 'Climb', 'Conquer',
];

const _POWER_UPS = [
  { name: 'Shield', iconKey: 'power-echo-ears', runnerType: 'shield-item' },
  { name: 'Double Jump', iconKey: 'power-glyph-boots', runnerType: 'glyph-boots' },
  { name: 'Star', iconKey: 'power-boss-star', runnerType: 'star' },
];

PHONICS_DATA.buildStageQuest = function(stage) {
  const localIdx = Math.max(0, (stage.local || 1) - 1);
  const verb = _QUEST_VERBS[localIdx] || 'Master';
  const power = _POWER_UPS[stage.isBoss ? 2 : localIdx % 2];
  const target = stage.isBoss ? 'beat the boss gate' : 'open the next path tile';
  const samples = (stage.words || [])
    .slice(0, 3)
    .map((w) => w.word)
    .join(' · ');

  return {
    title: `${verb} ${stage.pattern}`,
    objective: `${stage.patternDesc || stage.pattern} to ${target}.`,
    powerUp: power.name,
    iconKey: power.iconKey,
    runnerType: power.runnerType,
    samples,
  };
};

// ── Per-world stage tables ────────────────────────────────────
// Each entry: { name, pattern, patternDesc, skill, activities,
//               challengeEvery?, miniName?, miniFile?, miniTint?, words:[...] }
const _EARLY_CVC_AE = [
  _w("cat",["c","a","t"],"🐱"), _w("bed",["b","e","d"],"🛏️"),
  _w("map",["m","a","p"],"🗺️"), _w("pet",["p","e","t"],"🐾"),
  _w("man",["m","a","n"],"🧑"), _w("net",["n","e","t"],"🥅"),
  _w("hat",["h","a","t"],"🎩"), _w("red",["r","e","d"],"🔴"),
  _w("bat",["b","a","t"],"🦇"), _w("ten",["t","e","n"],"🔟"),
  _w("fan",["f","a","n"],"🌬️"), _w("hen",["h","e","n"],"🐔"),
  _w("can",["c","a","n"],"🥫"), _w("pen",["p","e","n"],"🖊️"),
  _w("bag",["b","a","g"],"👜"), _w("leg",["l","e","g"],"🦵"),
  _w("tap",["t","a","p"],"🚰"), _w("jet",["j","e","t"],"✈️"),
  _w("rat",["r","a","t"],"🐀"), _w("web",["w","e","b"],"🕸️"),
];
const _EARLY_CVC_IOU = [
  _w("sit",["s","i","t"],""), _w("dog",["d","o","g"],"🐶"), _w("cup",["c","u","p"],""),
  _w("pig",["p","i","g"],"🐷"), _w("pot",["p","o","t"],""), _w("bug",["b","u","g"],"🐛"),
  _w("win",["w","i","n"],"🏆"), _w("hot",["h","o","t"],"🔥"), _w("run",["r","u","n"],"🏃"),
  _w("bit",["b","i","t"],""), _w("mop",["m","o","p"],"🧹"), _w("sun",["s","u","n"],"☀️"),
  _w("big",["b","i","g"],"🐘"), _w("nut",["n","u","t"],"🥜"), _w("pin",["p","i","n"],"📌"),
  _w("lip",["l","i","p"],"👄"), _w("dig",["d","i","g"],"⛏️"), _w("zip",["z","i","p"],"🤐"),
  // Bonus review vocabulary for existing saves. Keep /ks/ out of the
  // beginner blending/segmenting rounds, where we model one sound per tile.
  _w("fix",["f","i","x"],"🔧",{ reviewOnly:true }), _w("box",["b","o","x"],"📦",{ reviewOnly:true }),
];
PHONICS_DATA.lessonNames = {
  first:"Find the first sound", last:"Find the last sound", middle:"Find the middle sound",
  rhyme:"Listen for rhymes", blend:"Blend the sounds", "segment-it":"Split the sounds",
  "vowel-pattern":"Find the vowel spelling", "sight-word":"Read the whole word",
  "syllable-split":"Split the syllables", "compound-split":"Find the two words",
};

const _WORLD_STAGES = {

  // ════════ WORLD 1 — Phonemic Awareness & Letter Sounds ════════
  1: [
    { name:"First Sound Forest", pattern:"First Sounds",
      patternDesc:"Hear the sound a word STARTS with", skill:"Phonemic Awareness",
      activities:["first"], challengeEvery:2, miniName:"Sound Sprout", miniFile:"sound-sprout-guardian",
      words:[ _w("sun",["s","u","n"],"☀️"), _w("map",["m","a","p"],"🗺️"),
        _w("dog",["d","o","g"],"🐶"), _w("fan",["f","a","n"],"🌬️"),
        _w("leg",["l","e","g"],"🦵"), _w("bug",["b","u","g"],"🐛"),
        _w("pig",["p","i","g"],"🐷"), _w("top",["t","o","p"],""),
        _w("net",["n","e","t"],"🥅"), _w("web",["w","e","b"],"🕸️") ] },
    { name:"Last Sound Lagoon", pattern:"Last Sounds",
      patternDesc:"Hear the sound a word ENDS with", skill:"Phonemic Awareness",
      activities:["last"], challengeEvery:2, miniName:"Echo Imp", miniFile:"echo-imp",
      words:[ _w("cat",["c","a","t"],"🐱"), _w("bus",["b","u","s"],"🚌"),
        _w("hop",["h","o","p"],"🐸"), _w("bed",["b","e","d"],"🛏️"),
        _w("can",["c","a","n"],"🥫"), _w("mud",["m","u","d"],""),
        _w("jet",["j","e","t"],"✈️"), _w("fox",["f","o","x"],"🦊",{reviewOnly:true}),
        _w("pen",["p","e","n"],"🖊️"), _w("bag",["b","a","g"],"👜") ] },
    { name:"Rhyme Rice Fields", pattern:"Rhyming Words",
      patternDesc:"Words that sound the same at the end", skill:"Phonemic Awareness · Rhyme",
      activities:["rhyme"], challengeEvery:2, miniName:"Rhyme Sprite", miniFile:"rhyme-sprite",
      words:[ _w("cat",["c","a","t"],"🐱",{rime:"at"}), _w("hat",["h","a","t"],"🎩",{rime:"at"}),
        _w("bat",["b","a","t"],"🦇",{rime:"at"}), _w("mat",["m","a","t"],"",{rime:"at"}),
        _w("man",["m","a","n"],"🧑",{rime:"an"}), _w("pan",["p","a","n"],"🍳",{rime:"an"}),
        _w("fan",["f","a","n"],"🌬️",{rime:"an"}), _w("can",["c","a","n"],"🥫",{rime:"an"}),
        _w("pig",["p","i","g"],"🐷",{rime:"ig"}), _w("wig",["w","i","g"],"💇",{rime:"ig"}),
        _w("dig",["d","i","g"],"⛏️",{rime:"ig"}), _w("big",["b","i","g"],"🐘",{rime:"ig"}) ] },
    // Middle sounds: First (1) and Last (2) teach the ends of a word;
    // this stage teaches the vowel between them, which the guardian (5)
    // then tests. The words are unchanged, so saved review history holds.
    { name:"Middle Sound Trail", pattern:"Middle Sounds",
      patternDesc:"Hear the sound in the MIDDLE of a word", skill:"Phonemic Awareness · Middle Sounds",
      activities:["middle"], challengeEvery:2, miniName:"Glyph Goblin", miniFile:"glyph-goblin",
      words:[ _w("van",["v","a","n"],"🚐"), _w("kit",["k","i","t"],"🧰"),
        _w("yak",["y","a","k"],"🐃"), _w("jam",["j","a","m"],"🍓"),
        _w("wet",["w","e","t"],"💧"), _w("him",["h","i","m"],""),
        _w("log",["l","o","g"],""), _w("bud",["b","u","d"],"🌱"),
        _w("zip",["z","i","p"],"🤐"), _w("sun",["s","u","n"],"☀️") ] },
    { name:"Sound Smash Showdown", pattern:"Sound Detective Boss",
      patternDesc:"First, last, middle & rhyming sounds — all of it!", skill:"Phonemic Awareness Boss",
      activities:["first","last","rhyme","middle"], challengeEvery:2,
      lessonBlocks:[
        { skill:"first", title:"Find the first sound", words:["sun","dog","pig"] },
        { skill:"last", title:"Find the last sound", words:["cat","bed","pen"] },
        { skill:"rhyme", title:"Find the words that rhyme", words:["cat","hat","man","pan","pig","wig"] },
        { skill:"middle", title:"Find the middle sound", words:["van","kit","wet","log","bud"] },
      ],
      words:[ _w("cat",["c","a","t"],"🐱",{rime:"at"}), _w("hat",["h","a","t"],"🎩",{rime:"at"}),
        _w("sun",["s","u","n"],"☀️",{rime:"un"}), _w("run",["r","u","n"],"🏃",{rime:"un"}),
        _w("dog",["d","o","g"],"🐶"), _w("pig",["p","i","g"],"🐷"),
        _w("man",["m","a","n"],"🧑",{rime:"an"}), _w("pan",["p","a","n"],"🍳",{rime:"an"}),
        _w("bed",["b","e","d"],"🛏️"), _w("top",["t","o","p"],"") ] },
  ],

  // ════════ WORLD 2 — CVC Blending & Segmenting ════════
  2: [
    { name:"Short A & E Arena", pattern:"Blend · short a and e",
      patternDesc:"Put sounds together to read cat, bed and map.", skill:"CVC Blending",
      activities:["blend"], miniName:"Paddy Pup", miniFile:"paddy-pup", words:_EARLY_CVC_AE },
    { name:"Short A & E Sound Forge", pattern:"Segment · short a and e",
      patternDesc:"Use the same words. Hear each sound, then split the word.", skill:"CVC Segmenting",
      activities:["segment-it"], miniName:"Bamboo Bub", miniFile:"bamboo-bub", words:_EARLY_CVC_AE },
    { name:"Short I, O & U Inlet", pattern:"Blend · short i, o and u",
      patternDesc:"Put sounds together to read sit, dog and cup.", skill:"CVC Blending",
      activities:["blend"], miniName:"Reed Raptor", miniFile:"reed-raptor", words:_EARLY_CVC_IOU },
    { name:"Short I, O & U Sound Forge", pattern:"Segment · short i, o and u",
      patternDesc:"Use the same words. Hear each sound, then split the word.", skill:"CVC Segmenting",
      activities:["segment-it"], miniName:"Dojo Dino", miniFile:"dojo-dino", words:_EARLY_CVC_IOU },
    { name:"Blend Master Battle", pattern:"CVC Boss",
      patternDesc:"Blend & segment all five short vowels!", skill:"Blending Boss",
      activities:["blend","segment-it"],
      lessonBlocks:[
        { skill:"blend", title:"Blend short a and e", words:["cat","bed","man","net"] },
        { skill:"segment-it", title:"Split short a and e", words:["cat","bed","man","net"] },
        { skill:"blend", title:"Blend short i, o and u", words:["pig","dog","cup"] },
        { skill:"segment-it", title:"Split words with all five short vowels", words:["cat","bed","win","pot","bug"], rounds:5 },
      ],
      words:[ _w("cat",["c","a","t"],"🐱"), _w("bed",["b","e","d"],"🛏️"),
        _w("pig",["p","i","g"],"🐷"), _w("dog",["d","o","g"],"🐶"),
        _w("cup",["c","u","p"],""), _w("man",["m","a","n"],"🧑"),
        _w("net",["n","e","t"],"🥅"), _w("win",["w","i","n"],"🏆"),
        _w("pot",["p","o","t"],""), _w("bug",["b","u","g"],"🐛") ] },
  ],

  // ════════ WORLD 3 — Digraphs & Consonant Blends ════════
  3: [
    { name:"SH & CH Shrine", pattern:"Blend sh and ch words",
      patternDesc:"Read sh and ch as one sound each, then blend the word.", skill:"Digraphs",
      activities:["blend"], miniName:"Petal Ptero", miniFile:"stage-3-ptera",
      words:[ _w("ship",["sh","i","p"],"🚢"), _w("shop",["sh","o","p"],"🏪"),
        _w("shed",["sh","e","d"],"🛖"), _w("fish",["f","i","sh"],"🐟"),
        _w("chip",["ch","i","p"],"🍟"), _w("chat",["ch","a","t"],"💬"),
        _w("chin",["ch","i","n"],"😀"), _w("much",["m","u","ch"],"") ] },
    { name:"TH & WH Wing", pattern:"Split th and wh words",
      patternDesc:"Split the word into sounds. Keep th or wh together.", skill:"Digraphs",
      activities:["segment-it"], miniName:"Blossom Brachi", miniFile:"mini-w3",
      words:[ _w("thin",["th","i","n"],"📏"), _w("that",["th","a","t"],"👆"),
        _w("this",["th","i","s"],"👇"), _w("then",["th","e","n"],"➡️"),
        _w("bath",["b","a","th"],"🛁"), _w("with",["w","i","th"],"🤝"),
        _w("when",["wh","e","n"],"❓"), _w("whip",["wh","i","p"],"🎠") ] },
    { name:"L-Blends Lookout", pattern:"Blend words with l-blends",
      patternDesc:"Say both consonants in the blend, then read the word.", skill:"Consonant Blends",
      activities:["blend"], miniName:"Temple Tri", miniFile:"stage-1-tri",
      words:[ _w("clap",["cl","a","p"],"👏"), _w("flag",["fl","a","g"],"🚩"),
        _w("glad",["gl","a","d"],"😄"), _w("plan",["pl","a","n"],"📋"),
        _w("slip",["sl","i","p"],""), _w("blob",["bl","o","b"],""),
        _w("club",["cl","u","b"],""), _w("flat",["fl","a","t"],"🛹") ] },
    { name:"R & S-Blends Ridge", pattern:"Split words with r- and s-blends",
      patternDesc:"Separate the consonant sounds in blends like cr and st.", skill:"Consonant Blends",
      activities:["segment-it"], miniName:"Sakura Stego", miniFile:"stage-2-stego",
      words:[ _w("crab",["cr","a","b"],"🦀"), _w("drip",["dr","i","p"],"💧"),
        _w("frog",["fr","o","g"],"🐸"), _w("grin",["gr","i","n"],"😁"),
        _w("trip",["tr","i","p"],"🧳"), _w("stop",["st","o","p"],"🛑"),
        _w("snap",["sn","a","p"],""), _w("spin",["sp","i","n"],"🌀"),
        _w("swim",["sw","i","m"],"🏊"), _w("step",["st","e","p"],"👟") ] },
    { name:"Blend Storm Boss", pattern:"Digraph & Blend Boss",
      patternDesc:"Review four ways to read and split digraphs and blends.", skill:"Digraph & Blend Boss",
      activities:["blend", "segment-it"],
      lessonBlocks:[
        { skill:"blend", title:"Blend sh and ch", words:["ship", "fish", "chip", "chat"] },
        { skill:"segment-it", title:"Split th and wh", words:["thin", "that", "when", "whip"] },
        { skill:"blend", title:"Read words with l-blends", words:["clap", "flag", "glad", "plan", "slip"] },
        { skill:"segment-it", title:"Split r- and s-blends", words:["crab", "frog", "grin", "stop", "snap", "spin", "step"] },
      ],
      words:[ _w("ship",["sh","i","p"],"🚢"), _w("chat",["ch","a","t"],"💬"),
        _w("that",["th","a","t"],"👆"), _w("clap",["cl","a","p"],"👏"),
        _w("frog",["fr","o","g"],"🐸"), _w("snap",["sn","a","p"],""),
        _w("step",["st","e","p"],"👟"), _w("thin",["th","i","n"],"📏"),
        _w("flag",["fl","a","g"],"🚩"), _w("grin",["gr","i","n"],"😁") ] },
  ],

  // ════════ WORLD 4 — Long Vowels ════════
  4: [
    { name:"Magic-E Manor · A", pattern:"Find the a_e spelling",
      patternDesc:"Find the split spelling: a and silent e in cake.", skill:"Long Vowels · Magic-e",
      activities:["vowel-pattern"], miniName:"Ruin Raptor", miniFile:"mini-w2",
      words:[ _w("cake",["c","a","ke"],"🎂"), _w("lake",["l","a","ke"],"🏞️"),
        _w("make",["m","a","ke"],""), _w("bake",["b","a","ke"],""),
        _w("gate",["g","a","te"],"🚪"), _w("name",["n","a","me"],"🏷️"),
        _w("game",["g","a","me"],"🎮"), _w("tape",["t","a","pe"],"📼"),
        _w("cane",["c","a","ne"],"🦯"), _w("wave",["w","a","ve"],"🌊") ] },
    { name:"Magic-E Manor · I & O", pattern:"Find the i_e or o_e spelling",
      patternDesc:"Choose the split spelling in words like bike and hope.", skill:"Long Vowels · Magic-e",
      activities:["vowel-pattern"], miniName:"Stone Stego", miniFile:"stage-2-stego", miniTint:"stone",
      words:[ _w("bike",["b","i","ke"],"🚲"), _w("kite",["k","i","te"],""),
        _w("time",["t","i","me"],"⏰"), _w("ride",["r","i","de"],""),
        _w("hope",["h","o","pe"],"🕊️"), _w("rose",["r","o","se"],"🌹",{sounds:["r","long_o","z"]}),
        _w("note",["n","o","te"],"🎵"), _w("bone",["b","o","ne"],"🦴"),
        _w("hole",["h","o","le"],"🕳️"), _w("nose",["n","o","se"],"👃",{sounds:["n","long_o","z"]}) ] },
    { name:"Vowel Team Vale · I", pattern:"Find ai, ay, ee or ea",
      patternDesc:"Find the vowel team in rain, play, feet and leaf.", skill:"Long Vowels · Vowel Teams",
      activities:["vowel-pattern"], miniName:"Relic Ptero", miniFile:"stage-3-ptera", miniTint:"relic",
      words:[ _w("rain",["r","ai","n"],"🌧️",{rime:"ain"}), _w("pain",["p","ai","n"],"🤕",{rime:"ain"}),
        _w("play",["pl","ay"],"",{rime:"ay"}), _w("day",["d","ay"],"📅",{rime:"ay"}),
        _w("feet",["f","ee","t"],"🦶",{rime:"eet"}), _w("seed",["s","ee","d"],"🌱",{rime:"eed"}),
        _w("leaf",["l","ea","f"],"🍃",{rime:"eaf"}), _w("read",["r","ea","d"],"📖",{rime:"ead", reviewOnly:true}) ] },
    { name:"Vowel Team Vale · O", pattern:"Find oa, igh or oo",
      patternDesc:"Find the vowel spelling in boat, light and moon.", skill:"Long Vowels · Vowel Teams",
      activities:["vowel-pattern"], miniName:"Ancient Anky", miniFile:"mini-w4",
      words:[ _w("boat",["b","oa","t"],"⛵",{rime:"oat"}), _w("coat",["c","oa","t"],"🧥",{rime:"oat"}),
        _w("goat",["g","oa","t"],"🐐",{rime:"oat"}), _w("road",["r","oa","d"],"🛣️"),
        _w("light",["l","igh","t"],"💡",{rime:"ight"}), _w("night",["n","igh","t"],"🌙",{rime:"ight"}),
        _w("moon",["m","oo","n"],"🌕",{rime:"oon"}), _w("soon",["s","oo","n"],"⏳",{rime:"oon"}),
        _w("food",["f","oo","d"],"") ] },
    { name:"Long Vowel Boss", pattern:"Long Vowel Boss",
      patternDesc:"Review split spellings and vowel teams, one group at a time.", skill:"Long Vowel Boss",
      activities:["vowel-pattern"],
      lessonBlocks:[
        { skill:"vowel-pattern", title:"Spot a_e", words:["cake", "lake", "gate", "name", "tape"] },
        { skill:"vowel-pattern", title:"Spot i_e and o_e", words:["bike", "hope", "rose"] },
        { skill:"vowel-pattern", title:"Spot ai, ay, ee and ea", rounds:4, words:["rain", "play", "feet", "leaf"] },
        { skill:"vowel-pattern", title:"Spot oa, igh and oo", words:["boat", "light", "moon"] },
      ],
      words:[ _w("cake",["c","a","ke"],"🎂"), _w("bike",["b","i","ke"],"🚲"),
        _w("hope",["h","o","pe"],"🕊️"), _w("rain",["r","ai","n"],"🌧️",{rime:"ain"}),
        _w("boat",["b","oa","t"],"⛵",{rime:"oat"}), _w("feet",["f","ee","t"],"🦶"),
        _w("kite",["k","i","te"],""), _w("rose",["r","o","se"],"🌹",{sounds:["r","long_o","z"]}),
        _w("goat",["g","oa","t"],"🐐",{rime:"oat"}), _w("light",["l","igh","t"],"💡") ] },
  ],

  // ════════ WORLD 5 — Sight Words & Word Families ════════
  5: [
    { name:"Sight Word Summit I", pattern:"Read the whole word",
      patternDesc:"Read and recognise whole words such as the, was and said.", skill:"Sight Words",
      activities:["sight-word"], challengeEvery:1, miniName:"Terrace Pachy", miniFile:"stage-5-pachy",
      words:[ _w("the",["th","e"],"📘",{sight:true}), _w("was",["w","a","s"],"",{sight:true}),
        _w("said",["s","ai","d"],"🗣️",{sight:true}), _w("you",["y","ou"],"🫵",{sight:true}),
        _w("are",["ar","e"],"",{sight:true}), _w("for",["f","or"],"🎁",{sight:true}),
        _w("to",["t","oo"],"➡️",{sight:true}), _w("he",["h","e"],"👦",{sight:true}) ] },
    { name:"Sight Word Summit II", pattern:"Read the whole word",
      patternDesc:"Read and recognise whole words such as have, they and come.", skill:"Sight Words",
      activities:["sight-word"], challengeEvery:1, miniName:"Crag Spino", miniFile:"stage-5-spino", miniTint:"crag",
      words:[ _w("have",["h","a","ve"],"🤲",{sight:true}), _w("they",["th","ey"],"👥",{sight:true}),
        _w("come",["c","o","me"],"🙌",{sight:true}), _w("some",["s","o","me"],"🔢",{sight:true}),
        _w("were",["w","er","e"],"👣",{sight:true}), _w("what",["wh","a","t"],"❔",{sight:true}),
        _w("when",["wh","e","n"],"❓",{sight:true}), _w("from",["fr","o","m"],"📨",{sight:true}) ] },
    { name:"Word Family Falls I", pattern:"Find the rhyming words",
      patternDesc:"Listen for rhymes in the -all, -ing and -uck word families.", skill:"Word Families · Rhyme",
      activities:["rhyme"], challengeEvery:2, miniName:"Peak Pachy", miniFile:"stage-5-pachy", miniTint:"gold",
      words:[ _w("ball",["b","all"],"⚽",{rime:"all"}), _w("call",["c","all"],"📞",{rime:"all"}),
        _w("fall",["f","all"],"🍂",{rime:"all"}), _w("wall",["w","all"],"🧱",{rime:"all"}),
        _w("ring",["r","ing"],"💍",{rime:"ing"}), _w("king",["k","ing"],"👑",{rime:"ing"}),
        _w("sing",["s","ing"],"🎤",{rime:"ing"}), _w("wing",["w","ing"],"",{rime:"ing"}),
        _w("duck",["d","u","ck"],"🦆",{rime:"uck"}), _w("luck",["l","u","ck"],"🍀",{rime:"uck"}) ] },
    { name:"Word Family Falls II", pattern:"Split the ending sounds",
      patternDesc:"Separate the sounds in the ending of jump, hand and nest.", skill:"Word Families · Final Blends",
      activities:["segment-it"], challengeEvery:2, miniName:"Summit Spino", miniFile:"stage-5-spino", miniTint:"frost",
      words:[ _w("jump",["j","u","mp"],"🤸",{rime:"ump"}), _w("bump",["b","u","mp"],"",{rime:"ump"}),
        _w("dump",["d","u","mp"],"🚮",{rime:"ump"}), _w("hand",["h","a","nd"],"✋",{rime:"and"}),
        _w("band",["b","a","nd"],"🎸",{rime:"and"}), _w("land",["l","a","nd"],"🏝️",{rime:"and"}),
        _w("nest",["n","e","st"],"",{rime:"est"}), _w("best",["b","e","st"],"🏅",{rime:"est"}) ] },
    { name:"Power Word Boss", pattern:"Sight & Family Boss",
      patternDesc:"Review whole words, rhymes and words with blends at the end.", skill:"Sight & Family Boss",
      activities:["sight-word", "rhyme", "segment-it"], challengeEvery:1,
      lessonBlocks:[
        { skill:"sight-word", title:"Read familiar whole words", words:["the", "was", "said", "you", "are"] },
        { skill:"sight-word", title:"Read more whole words", words:["have", "they", "come", "some", "were"] },
        { skill:"rhyme", title:"Match the word families", words:["ball", "call", "ring", "king", "duck", "luck"] },
        { skill:"segment-it", title:"Split the ending sounds", words:["jump", "bump", "hand", "band", "nest", "best"] },
      ],
      words:[ _w("the",["th","e"],"📘",{sight:true}), _w("was",["w","a","s"],"",{sight:true}),
        _w("said",["s","ai","d"],"🗣️",{sight:true}), _w("have",["h","a","ve"],"🤲",{sight:true}),
        _w("they",["th","ey"],"👥",{sight:true}), _w("ball",["b","all"],"⚽",{rime:"all"}),
        _w("call",["c","all"],"📞",{rime:"all"}), _w("ring",["r","ing"],"💍",{rime:"ing"}),
        _w("king",["k","ing"],"👑",{rime:"ing"}), _w("jump",["j","u","mp"],"🤸") ] },
  ],

  // ════════ WORLD 6 — Multisyllabic Words & Mastery ════════
  6: [
    { name:"Two-Syllable Trail", pattern:"Split two syllables",
      patternDesc:"Say the word, then split it into two spoken beats.", skill:"Multisyllabic · Syllables",
      activities:["syllable-split"], miniName:"Ash Dilo", miniFile:"stage-6-dilo", miniTint:"ash",
      words:[ _w("robot",["ro","bot"],"🤖"), _w("tiger",["ti","ger"],"🐯"),
        _w("sunset",["sun","set"],"🌇"), _w("muffin",["muf","fin"],""),
        _w("rabbit",["rab","bit"],"🐰"), _w("napkin",["nap","kin"],"🧻"),
        _w("basket",["bas","ket"],"🧺"), _w("picnic",["pic","nic"],"") ] },
    { name:"Compound Crater", pattern:"Find both smaller words",
      patternDesc:"Split a compound word into two words, like cup and cake.", skill:"Multisyllabic · Compounds",
      activities:["compound-split"], miniName:"Cinder Dilo", miniFile:"mini-w6",
      words:[ _w("cupcake",["cup","cake"],"🧁"), _w("cobweb",["cob","web"],"🕸️"),
        _w("laptop",["lap","top"],"💻"), _w("bathtub",["bath","tub"],"🛁"),
        _w("sandbox",["sand","box"],"🏖️"), _w("hotdog",["hot","dog"],"🌭"),
        _w("popcorn",["pop","corn"],"🍿"), _w("sunset",["sun","set"],"🌇") ] },
    { name:"Three-Syllable Summit", pattern:"Split three syllables",
      patternDesc:"Say the word, then split it into three spoken beats.", skill:"Multisyllabic · Syllables",
      activities:["syllable-split"], miniName:"Magma Dilo", miniFile:"stage-6-dilo", miniTint:"magma",
      words:[ _w("volcano",["vol","ca","no"],"🌋"), _w("banana",["ba","na","na"],"🍌"),
        _w("samurai",["sa","mu","rai"],"⚔️"), _w("dinosaur",["di","no","saur"],"🦕"),
        _w("butterfly",["but","ter","fly"],"🦋"), _w("elephant",["el","e","phant"],"🐘"),
        _w("umbrella",["um","brel","la"],"☂️"), _w("computer",["com","pu","ter"],"💻") ] },
    { name:"Expert Blend Bluff", pattern:"Blend every sound",
      patternDesc:"Read longer words with consonant blends and digraphs.", skill:"Advanced Blends",
      activities:["blend"], miniName:"Obsidian Dilo", miniFile:"mini-w6", miniTint:"obsidian",
      words:[ _w("crash",["cr","a","sh"],""), _w("blend",["bl","e","nd"],"🌀"),
        _w("stomp",["st","o","mp"],"🦶"), _w("chest",["ch","e","st"],"📦"),
        _w("sprint",["spr","i","nt"],"🏃"), _w("shrub",["shr","u","b"],"🌿"),
        _w("crisp",["cr","i","sp"],"🍪"), _w("thrust",["thr","u","st"],"🚀") ] },
    { name:"Grand Mastery Boss", pattern:"Mastery Boss",
      patternDesc:"Read longer words by using syllables, smaller words and individual sounds.", skill:"Mastery Boss",
      activities:["syllable-split", "compound-split", "blend"], challengeEvery:2,
      lessonBlocks:[
        { skill:"syllable-split", title:"Split two syllables", words:["robot", "tiger", "muffin", "rabbit", "napkin"] },
        { skill:"compound-split", title:"Find both smaller words", words:["cupcake", "cobweb", "bathtub", "sandbox", "popcorn"] },
        { skill:"syllable-split", title:"Split three syllables", words:["volcano", "banana", "dinosaur", "butterfly", "computer"] },
        { skill:"blend", title:"Blend every sound", words:["crash", "stomp", "chest", "sprint", "shrub", "thrust"] },
      ],
      words:[ _w("cake",["c","a","ke"],"🎂"), _w("frog",["fr","o","g"],"🐸"),
        _w("robot",["ro","bot"],"🤖"), _w("the",["th","e"],"📘",{sight:true}),
        _w("crash",["cr","a","sh"],""), _w("ship",["sh","i","p"],"🚢"),
        _w("jump",["j","u","mp"],"🤸",{rime:"ump"}), _w("bump",["b","u","mp"],"",{rime:"ump"}),
        _w("volcano",["vol","ca","no"],"🌋"), _w("light",["l","igh","t"],"💡"),
        _w("blend",["bl","e","nd"],"🌀") ] },
  ],
};

// PhonicsQuest's short-vowel code layers: initial clusters, final
// clusters, digraphs, then clusters at both ends before long vowels.
// Keep stage numbers, art and terrain. Retain vocabulary already used
// by older saves in the spelling layer where it now belongs.
(function _alignShortVowelSequence() {
  const [oldShCh, oldThWh, oldL, oldRS, boss] = _WORLD_STAGES[3];
  const finalExamples = _WORLD_STAGES[5][3].words;
  const w = (word, tiles, icon) => _w(word, tiles.split(' '), icon);
  const first = [...oldL.words, ...oldRS.words];
  const final = [...finalExamples, w('pond','p o n d','🐟'), w('lift','l i f t','🏋️'),
    w('gift','g i f t','🎁'), w('hint','h i n t','💡')];
  const digraph = [oldShCh.words[0], oldShCh.words[4], oldThWh.words[0], oldThWh.words[6],
    w('duck','d u ck','🦆'), w('sing','s i ng','🎵'), ...oldShCh.words.slice(1).filter(x => x.word !== 'chip'),
    ...oldThWh.words.slice(1).filter(x => x.word !== 'when')];
  const both = [w('stamp','s t a m p','📮'), w('blend','b l e n d','🔄'), w('print','p r i n t','🖨️'),
    w('stomp','s t o m p','🦶'), w('stump','s t u m p',''), w('clamp','c l a m p','🔧'),
    w('crest','c r e s t',''), w('spent','s p e n t','')];
  const set = (target, name, pattern, patternDesc, skill, activity, words) =>
    Object.assign(target, { name, pattern, patternDesc, skill, activities:[activity], words });

  // Swap the L/R blend release before the digraph practice without
  // changing what a platform or guardian looks like.
  set(oldShCh, 'First Blend Trail', 'Blend initial clusters',
    'Read both consonants at the start of clap, flag and frog.', 'Initial Consonant Blends', 'blend', first);
  set(oldThWh, 'Ending Blend Bridge', 'Split final clusters',
    'Listen for both consonants at the end of jump, hand and nest.', 'Final Consonant Blends', 'segment-it', final);
  set(oldL, 'Digraph Dojo', 'Keep a digraph together',
    'Split words like ship, chip, thin, when, duck and sing. Two letters can make one sound.', 'Consonant Digraphs', 'segment-it', digraph);
  set(oldRS, 'Double Blend Ridge', 'Blend clusters at both ends',
    'Blend every sound in stamp, blend and print.', 'Both-end Consonant Blends', 'blend', both);
  boss.lessonBlocks = [
    { skill:'blend', title:'Blend the starting sounds', words:['clap','flag','frog','snap'] },
    { skill:'segment-it', title:'Split the ending sounds', words:['jump','hand','nest','lift'] },
    { skill:'segment-it', title:'Keep digraphs together', words:['ship','chip','thin','when','duck','sing'], rounds:6 },
    { skill:'blend', title:'Blend both ends of the word', words:['stamp','blend','print','stomp','stump'] },
  ];
})();

PHONICS_DATA.letterBridge = [
  { sound:'s', word:'sun', choices:['s','m','t'] }, { sound:'m', word:'map', choices:['t','m','s'] },
  { sound:'t', word:'top', choices:['m','s','t'] }, { sound:'a', word:'cat', choices:['e','a','i'] },
  { sound:'e', word:'bed', choices:['e','u','o'] }, { sound:'i', word:'pig', choices:['a','o','i'] },
  { sound:'o', word:'dog', choices:['u','o','e'] }, { sound:'u', word:'cup', choices:['i','e','u'] },
];

// ── What each tile SOUNDS like ────────────────────────────────
// A tile's letters and its sound are not the same thing. The "a" in cat is
// /ă/, but the "a" in cake is /ā/; the "ke" in cake is just /k/, because the
// e is silent. Tiles used to be played by their letters, so cake's vowel
// played the short-a recording and "ai", "oa" and "igh" fell through to the
// device's voice, which tends to read them as "eye", "oh-ah" and letter by
// letter. The long-vowel recordings were never used.
//
// soundsOf(word) gives one audio key per tile. Sight words are irregular
// (said, come, have) and keep their letters; a word can also list its own
// `sounds` (rose and nose: the s says /z/).
const _LONG_VOWEL = { a: 'long_a', e: 'long_e', i: 'long_i', o: 'long_o', u: 'long_u' };
const _VOWEL_TEAM = { ai: 'long_a', ay: 'long_a', ee: 'long_e', ea: 'long_e', oa: 'long_o', igh: 'long_i' };
const _SHORT_OO = new Set([
  'book', 'brook', 'cook', 'crook', 'foot', 'good', 'hood', 'hook', 'look',
  'nook', 'rook', 'shook', 'stood', 'took', 'wood', 'wool',
]);

// Return the stored vowel tile index for a split spelling, not a new word
// segmentation. Keep the original tile indices for save/review compatibility.
function _splitVowelIndex(w) {
  const ph = w?.phonemes;
  if (w?.sight || !ph || ph.length < 2) return -1;
  const vowel = ph.length - 2, last = ph[vowel + 1];
  return /^[bcdfgjklmnprstvz]e$/.test(last) && _LONG_VOWEL[ph[vowel]]
    && String(w.word).endsWith(ph[vowel] + last) ? vowel : -1;
}

PHONICS_DATA.soundsOf = function (w) {
  if (!w || !Array.isArray(w.phonemes)) return [];
  if (Array.isArray(w.sounds)) return w.sounds;
  const ph = w.phonemes;
  if (w.sight) return ph.slice();
  const out = ph.map(p => p === 'oo' ? (_SHORT_OO.has(w.word) ? 'short_oo' : 'long_oo')
    : p === 'ə' ? 'schwa' : _VOWEL_TEAM[p] || p);
  // Magic-e, stored as c · a · ke: the vowel says its name, the e is silent.
  const vowel = _splitVowelIndex(w);
  if (vowel >= 0) {
    out[vowel] = _LONG_VOWEL[ph[vowel]];
    const consonant = ph[vowel + 1][0];
    out[vowel + 1] = consonant === 'c' ? 's' : consonant;
    if (['rose', 'nose', 'fuse'].includes(w.word)) out[vowel + 1] = 'z';
  }
  return out;
};
/** The sound of tile i of a word (its letters if nothing better is known). */
PHONICS_DATA.soundOf = function (w, i) {
  const s = PHONICS_DATA.soundsOf(w)[i];
  return s == null ? (w && w.phonemes ? w.phonemes[i] : '') : s;
};

// In a consonant blend each consonant still earns a sound. Digraphs
// (including sh, th, ch and ck) are deliberately kept as one tile.
const _CLUSTERS = new Set([
  'bl','cl','fl','gl','pl','sl','br','cr','dr','fr','gr','pr','tr','tw',
  'sc','sk','sm','sn','sp','st','sw','nd','nt','mp','lt','lk','lp','ft',
  'nk','scr','spl','spr','str','shr','thr',
]);
function _clusterSpelling(tile) {
  if (!_CLUSTERS.has(tile)) return null;
  return tile === 'shr' || tile === 'thr' ? [tile.slice(0, 2), 'r'] : tile.split('');
}
PHONICS_DATA.blendSoundKeys = function(tile) {
  // The n in /ŋk/ is not the /n/ of net. The written tile is still n.
  return tile === 'nk' ? ['ng', 'k'] : _clusterSpelling(tile);
};

// A mixed boss revisits earlier lessons. Its whole roster must never
// become the source of the syllable list (e.g. crash, blend and cake).
function _lessonVocabulary(skill) {
  return new Set(_WORLD_STAGES[6].filter(s => !s.lessonBlocks && s.activities.includes(skill))
    .flatMap(s => s.words.map(word => word.word)));
}
const _SYLLABLES = _lessonVocabulary('syllable-split');
const _COMPOUNDS = _lessonVocabulary('compound-split');

function _campaignWord(w, word, activities) {
  const lesson = { damage: w.dmg, ...word };
  if (w.id === 6 && (_SYLLABLES.has(word.word) || _COMPOUNDS.has(word.word))) {
    lesson.chunkWord = true;
    lesson.compound = _COMPOUNDS.has(word.word) && activities.includes('compound-split');
  }
  if (w.id === 4) {
    const i = word.phonemes.findIndex(p => _VOWEL_TEAM[p] || p === 'oo');
    if (i >= 0) lesson.vowelPattern = { text: word.phonemes[i], sound: PHONICS_DATA.soundOf(word, i) };
    else {
      const vowel = PHONICS_DATA.soundsOf(word).findIndex(p => /^long_[aeiou]$/.test(p));
      if (vowel >= 0) lesson.vowelPattern = { text: word.phonemes[vowel] + '_e', sound: PHONICS_DATA.soundOf(word, vowel) };
    }
  }
  if ((w.id === 3 || w.id === 5 || w.id === 6)
      && (activities.includes('blend') || activities.includes('segment-it'))
      && !word.sight && !word.sounds) {
    // Multi-letter syllable chunks (e.g. “bot”) stay whole. Monosyllabic
    // blend lessons expand clusters for one tap per sound.
    if (!lesson.chunkWord && word.phonemes.some(tile => _CLUSTERS.has(tile))) {
      lesson.phonemes = word.phonemes.flatMap(tile => _clusterSpelling(tile) || [tile]);
      if (word.phonemes.includes('nk')) {
        const keys = PHONICS_DATA.soundsOf(word);
        lesson.sounds = word.phonemes.flatMap((tile, i) => PHONICS_DATA.blendSoundKeys(tile) || [keys[i]]);
      }
    }
  }
  return lesson;
}

/** Keep the boss runner's original words. Append only the earlier examples
 * required for its four review blocks, so saved word records remain usable. */
function _lessonWords(stage, chapter) {
  const words = new Map(stage.words.map(w => [w.word, w]));
  for (const name of (stage.lessonBlocks || []).flatMap(b => b.words)) {
    if (!words.has(name)) {
      const previous = chapter.slice(0, -1).flatMap(s => s.words).find(w => w.word === name);
      if (previous) words.set(name, previous);
    }
  }
  return [...words.values()];
}

// ── Build the flat stage list (global ids 1..30) ──────────────
PHONICS_DATA.WORLDS = [];
PHONICS_DATA.stageList = [];
(function _buildCampaign() {
  let gid = 0;
  _WORLDS_META.forEach((w) => {
    const stageTables = _WORLD_STAGES[w.id] || [];
    const worldStageIds = [];
    stageTables.forEach((st, sIdx) => {
      gid++;
      const isBoss = sIdx === stageTables.length - 1;
      const stage = {
        id: gid,
        world: w.id,
        worldName: w.name,
        worldIcon: w.icon,
        local: sIdx + 1,
        localCount: stageTables.length,
        isBoss,
        name: st.name,
        pattern: st.pattern,
        patternDesc: st.patternDesc,
        skill: st.skill || w.skill,
        activities: st.activities || [],
        focusedLesson: !isBoss,
        guidedSoundChoices: w.id === 1,
        lessonBlocks: st.lessonBlocks?.map(block => ({ rounds: 3, ...block })) || null,
        challengeEvery: st.challengeEvery ?? (isBoss ? 3 : 4),
        // theme / art (reuse the world's existing art set)
        bg: w.bg,
        arenaBg: `arena-${w.id}`,
        // Boss stages fight the world boss; other stages fight the stage's
        // named mini-boss (unique art where it exists, else the world mini).
        // A tint makes a recoloured copy of the art (see BOSS_TINTS in
        // slashGame.js), so one world can hold two of the same dinosaur.
        bossFile: isBoss ? w.bossFile
          : (st.miniFile ? st.miniFile + (st.miniTint ? `~${st.miniTint}` : '') : `mini-w${w.id}`),
        bossTint: isBoss ? null : (st.miniTint || null),
        minionFile: w.minionFile,
        bossName: isBoss ? w.bossName : (st.miniName || `${w.name} Guardian`),
        // Decodable sentences — the world's Read-with-Riku capstone
        sentences: isBoss ? (w.sentences || []) : [],
        storyMode: w.storyMode || 'read',
        heartWords: isBoss ? (w.heartWords || []) : [],
        skyColor: w.skyColor,
        groundColor: w.groundColor,
        accentColor: w.accentColor,
        // Five readable beats in every chapter. New terrain arrives in
        // isolation before the guardian's combined challenge.
        journey: {
          label: ['Discover', 'Practice', 'Explore', 'Challenge', 'Guardian'][sIdx],
          words: [5, 6, 6, 7, 8][sIdx],
          terrain: Math.min(5, Math.max(0, w.id - 2) + (sIdx >= 2 ? 1 : 0)),
          enemyEvery: sIdx < 2 ? 3 : 2,
          elevation: [65, 80, 95, 110, 120][sIdx],
          restGap: [300, 280, 260, 240, 220][sIdx],
          light: ['#FFE9B5', '#E7F4C8', '#D9E8FF', '#F4CFB9', '#B6BCF1'][sIdx],
        },
        roundsToWin: [3, 3, 4, 4, 12][sIdx],
        // difficulty ramp within the world
        runnerSpeed: +(w.runnerSpeed + sIdx * 0.15).toFixed(2),
        blendTime: Math.max(14, Math.round(w.blendTime - sIdx * 1.5)),
        bossHp: w.bossHp + sIdx * 12 + (isBoss ? 30 : 0),
        bossAttack: w.bossAttack + sIdx + (isBoss ? 3 : 0),
        words: _lessonWords(st, stageTables).map(word => {
          const lesson = _campaignWord(w, word, st.activities || []);
          if (isBoss) lesson.damage += 4;
          return lesson;
        }),
      };
      stage.quest = PHONICS_DATA.buildStageQuest(stage);
      PHONICS_DATA.stageList.push(stage);
      PHONICS_DATA[`stage${gid}`] = stage; // legacy lookup compatibility
      worldStageIds.push(gid);
    });
    PHONICS_DATA.WORLDS.push({
      id: w.id, name: w.name, icon: w.icon, skill: w.skill, desc: w.desc,
      accentColor: w.accentColor, bossName: w.bossName,
      stageIds: worldStageIds,
      startId: worldStageIds[0],
      stageCount: worldStageIds.length,
    });
  });
})();

PHONICS_DATA.stageCount = PHONICS_DATA.stageList.length;
PHONICS_DATA.worldCount = PHONICS_DATA.WORLDS.length;

// ── World / stage navigation helpers ─────────────────────────
PHONICS_DATA.getStage      = (id) => PHONICS_DATA.stageList[id - 1] || null;
PHONICS_DATA.getWorld      = (worldId) => PHONICS_DATA.WORLDS[worldId - 1] || null;
PHONICS_DATA.worldOf       = (stageId) => PHONICS_DATA.stageList[stageId - 1]?.world || 1;
PHONICS_DATA.stagesInWorld = (worldId) => PHONICS_DATA.WORLDS[worldId - 1]?.stageIds || [];
PHONICS_DATA.worldStartId  = (worldId) => PHONICS_DATA.WORLDS[worldId - 1]?.startId || 1;

// ── Sequential learning trail helpers ─────────────────────────
// These helpers make the campaign feel like a Mario overworld while
// preserving a strict phonics scope-and-sequence: every stage teaches one
// new reading power, then the next stage reuses it before adding more.
PHONICS_DATA.getStagePrereq = function(stageId) {
  const id = Number(stageId) || 1;
  return id <= 1 ? null : PHONICS_DATA.getStage(id - 1);
};

PHONICS_DATA.getNextStage = function(stageId) {
  const id = Number(stageId) || 1;
  return id >= PHONICS_DATA.stageCount ? null : PHONICS_DATA.getStage(id + 1);
};

PHONICS_DATA.getLearningTrail = function(stageId) {
  const stage = PHONICS_DATA.getStage(stageId);
  if (!stage) return null;
  const prereq = PHONICS_DATA.getStagePrereq(stageId);
  const next = PHONICS_DATA.getNextStage(stageId);
  return {
    stage,
    prereq,
    next,
    focus: stage.patternDesc || stage.pattern || stage.skill,
    quest: stage.quest || null,
    learnedBefore: prereq ? `${prereq.pattern} from Stage ${prereq.world}-${prereq.local}` : 'Start here: listening for sounds',
    unlocksNext: next ? `${next.pattern} in Stage ${next.world}-${next.local}` : 'Full phonics mastery review',
  };
};

// ── ENDLESS MODE WORD TIERS ──────────────────────────────────
// Words unlocked progressively as runner distance increases.
PHONICS_DATA.endlessTiers = [
  {
    label: "Starter Words", minDist: 0,
    words: [
      { word:"cat",  phonemes:["c","a","t"],  hint:"🐱" },
      { word:"hat",  phonemes:["h","a","t"],  hint:"🎩" },
      { word:"bat",  phonemes:["b","a","t"],  hint:"🦇" },
      { word:"fan",  phonemes:["f","a","n"],  hint:"🌬️" },
      { word:"bed",  phonemes:["b","e","d"],  hint:"🛏️" },
      { word:"pet",  phonemes:["p","e","t"],  hint:"🐾" },
      { word:"ten",  phonemes:["t","e","n"],  hint:"🔟" },
      { word:"red",  phonemes:["r","e","d"],  hint:"🔴" },
      { word:"pan",  phonemes:["p","a","n"],  hint:"🍳" },
      { word:"map",  phonemes:["m","a","p"],  hint:"🗺️" },
    ],
  },
  {
    label: "Short Vowels", minDist: 200,
    words: [
      { word:"sit",  phonemes:["s","i","t"],  hint:"" },
      { word:"big",  phonemes:["b","i","g"],  hint:"🐘" },
      { word:"dog",  phonemes:["d","o","g"],  hint:"🐶" },
      { word:"hop",  phonemes:["h","o","p"],  hint:"🐸" },
      { word:"cup",  phonemes:["c","u","p"],  hint:"" },
      { word:"run",  phonemes:["r","u","n"],  hint:"🏃" },
      { word:"bug",  phonemes:["b","u","g"],  hint:"🐛" },
      { word:"mix",  phonemes:["m","i","x"],  hint:"🥣" },
      { word:"sun",  phonemes:["s","u","n"],  hint:"☀️" },
      { word:"pig",  phonemes:["p","i","g"],  hint:"🐷" },
    ],
  },
  {
    label: "Blends", minDist: 500,
    words: [
      { word:"clap",  phonemes:["cl","a","p"],   hint:"👏" },
      { word:"flag",  phonemes:["fl","a","g"],   hint:"🚩" },
      { word:"frog",  phonemes:["fr","o","g"],   hint:"🐸" },
      { word:"snap",  phonemes:["sn","a","p"],   hint:"" },
      { word:"step",  phonemes:["st","e","p"],   hint:"👟" },
      { word:"trip",  phonemes:["tr","i","p"],   hint:"🧳" },
      { word:"crab",  phonemes:["cr","a","b"],   hint:"🦀" },
      { word:"spin",  phonemes:["sp","i","n"],   hint:"🌀" },
      { word:"drip",  phonemes:["dr","i","p"],   hint:"💧" },
      { word:"grin",  phonemes:["gr","i","n"],   hint:"😁" },
    ],
  },
  {
    label: "Digraphs", minDist: 900,
    words: [
      { word:"ship",  phonemes:["sh","i","p"],   hint:"🚢" },
      { word:"shop",  phonemes:["sh","o","p"],   hint:"🏪" },
      { word:"shed",  phonemes:["sh","e","d"],   hint:"🛖" },
      { word:"chip",  phonemes:["ch","i","p"],   hint:"🍟" },
      { word:"chin",  phonemes:["ch","i","n"],   hint:"😀" },
      { word:"chat",  phonemes:["ch","a","t"],   hint:"💬" },
      { word:"thin",  phonemes:["th","i","n"],   hint:"📏" },
      { word:"that",  phonemes:["th","a","t"],   hint:"👆" },
      { word:"when",  phonemes:["wh","e","n"],   hint:"❓" },
      { word:"whip",  phonemes:["wh","i","p"],   hint:"🎠" },
    ],
  },
  {
    label: "Long Vowels", minDist: 1400,
    words: [
      { word:"cake",  phonemes:["c","a","ke"],   hint:"🎂" },
      { word:"lake",  phonemes:["l","a","ke"],   hint:"🏞️" },
      { word:"bike",  phonemes:["b","i","ke"],   hint:"🚲" },
      { word:"kite",  phonemes:["k","i","te"],   hint:"" },
      { word:"hope",  phonemes:["h","o","pe"],   hint:"🕊️" },
      { word:"rose",  phonemes:["r","o","se"],   hint:"🌹" },
      { word:"cube",  phonemes:["c","u","be"],   hint:"🎲" },
      { word:"tune",  phonemes:["t","u","ne"],   hint:"🎵" },
    ],
  },
  {
    label: "Sight Words", minDist: 1700,
    words: [
      { sight:true, word:"the",   phonemes:["th","e"],      hint:"📘" },
      { sight:true, word:"said",  phonemes:["s","ai","d"], hint:"🗣️" },
      { sight:true, word:"come",  phonemes:["c","o","me"], hint:"➡️" },
      { sight:true, word:"were",  phonemes:["w","er","e"], hint:"👥" },
      { sight:true, word:"have",  phonemes:["h","a","ve"], hint:"🤲" },
      { sight:true, word:"some",  phonemes:["s","o","me"], hint:"🔢" },
      { sight:true, word:"does",  phonemes:["d","oe","s"], hint:"❓" },
      { sight:true, word:"once",  phonemes:["o","n","ce"], hint:"1️⃣" },
    ],
  },
  {
    label: "Multisyllabic", minDist: 2200,
    words: [
      { chunkWord:true, word:"robot",   phonemes:["ro","bot"],        hint:"🤖" },
      { chunkWord:true, word:"tiger",   phonemes:["ti","ger"],        hint:"🐯" },
      { chunkWord:true, compound:true, word:"sunset",  phonemes:["sun","set"],       hint:"🌇" },
      { chunkWord:true, word:"music",   phonemes:["mu","sic"],        hint:"🎵" },
      { chunkWord:true, word:"dino",    phonemes:["di","no"],         hint:"🦖" },
      { chunkWord:true, word:"volcano", phonemes:["vol","ca","no"], hint:"🌋" },
      { chunkWord:true, word:"banana",  phonemes:["ba","na","na"],  hint:"🍌" },
      { chunkWord:true, word:"samurai", phonemes:["sa","mu","rai"], hint:"⚔️" },
    ],
  },
  {
    label: "Expert Mix", minDist: 2600,
    words: [
      { word:"crash",  phonemes:["cr","a","sh"],    hint:"" },
      { word:"blend",  phonemes:["bl","e","nd"],    hint:"🌀" },
      { word:"stomp",  phonemes:["st","o","mp"],    hint:"🦶" },
      { word:"chest",  phonemes:["ch","e","st"],    hint:"📦" },
      { word:"thrust", phonemes:["thr","u","st"],   hint:"🚀" },
      { word:"sprint", phonemes:["spr","i","nt"],   hint:"🏃" },
      { word:"crisp",  phonemes:["cr","i","sp"],    hint:"🍪" },
      { word:"shrub",  phonemes:["shr","u","b"],    hint:"🌿" },
    ],
  },
];

// ── CONTENT CATEGORY PACKS ────────────────────────────────────
PHONICS_DATA.categoryPacks = {
  longVowels: [
    { word:"cake", phonemes:["c","a","ke"], hint:"🎂" },
    { word:"bike", phonemes:["b","i","ke"], hint:"🚲" },
    { word:"rope", phonemes:["r","o","pe"], hint:"🪢" },
    { word:"cube", phonemes:["c","u","be"], hint:"🎲" },
  ],
  sightWords: [
    { word:"the", phonemes:["th","e"], hint:"📘" },
    { word:"said", phonemes:["s","ai","d"], hint:"🗣️" },
    { word:"have", phonemes:["h","a","ve"], hint:"🤲" },
    { word:"does", phonemes:["d","oe","s"], hint:"❓" },
  ],
  multisyllabic: [
    { word:"robot", phonemes:["ro","bot"], hint:"🤖" },
    { word:"volcano", phonemes:["vol","ca","no"], hint:"🌋" },
    { word:"banana", phonemes:["ba","na","na"], hint:"🍌" },
    { word:"samurai", phonemes:["sa","mu","rai"], hint:"⚔️" },
  ],
};

// ── DAILY CHALLENGE WORD SETS (seeded by day-of-year) ────────
PHONICS_DATA.dailySets = [
  { theme:"SH Words", emoji:"🚢", wordObjs:[
    { word:"ship",  phonemes:["sh","i","p"],  hint:"🚢" },
    { word:"shop",  phonemes:["sh","o","p"],  hint:"🏪" },
    { word:"shed",  phonemes:["sh","e","d"],  hint:"🛖" },
    { word:"shin",  phonemes:["sh","i","n"],  hint:"🦵" },
    { word:"shot",  phonemes:["sh","o","t"],  hint:"🎯" },
    { word:"shout", sounds:["sh","ow","t"], phonemes:["sh","ou","t"], hint:"📣" },
  ]},
  { theme:"CH Words", emoji:"💬", wordObjs:[
    { word:"chip",  phonemes:["ch","i","p"],  hint:"🍟" },
    { word:"chat",  phonemes:["ch","a","t"],  hint:"💬" },
    { word:"chin",  phonemes:["ch","i","n"],  hint:"😀" },
    { word:"chop",  phonemes:["ch","o","p"],  hint:"🪓" },
    { word:"chess", phonemes:["ch","e","ss"], hint:"♟️" },
    { word:"chest", phonemes:["ch","e","st"], hint:"📦" },
  ]},
  { theme:"TH Words", emoji:"👆", wordObjs:[
    { word:"thin",  phonemes:["th","i","n"],  hint:"📏" },
    { word:"that",  phonemes:["th","a","t"],  hint:"👆" },
    { word:"them",  phonemes:["th","e","m"],  hint:"👥" },
    { word:"than",  phonemes:["th","a","n"],  hint:"⚖️" },
    { word:"this",  phonemes:["th","i","s"],  hint:"👇" },
    { word:"thud",  phonemes:["th","u","d"],  hint:"💥" },
  ]},
  { theme:"Blends!", emoji:"💥", wordObjs:[
    { word:"clap",  phonemes:["cl","a","p"],  hint:"👏" },
    { word:"frog",  phonemes:["fr","o","g"],  hint:"🐸" },
    { word:"snap",  phonemes:["sn","a","p"],  hint:"" },
    { word:"step",  phonemes:["st","e","p"],  hint:"👟" },
    { word:"crab",  phonemes:["cr","a","b"],  hint:"🦀" },
    { word:"spin",  phonemes:["sp","i","n"],  hint:"🌀" },
  ]},
  { theme:"Short-A", emoji:"🐱", wordObjs:[
    { word:"cat",   phonemes:["c","a","t"],   hint:"🐱" },
    { word:"bat",   phonemes:["b","a","t"],   hint:"🦇" },
    { word:"hat",   phonemes:["h","a","t"],   hint:"🎩" },
    { word:"fan",   phonemes:["f","a","n"],   hint:"🌬️" },
    { word:"man",   phonemes:["m","a","n"],   hint:"🧑" },
    { word:"cap",   phonemes:["c","a","p"],   hint:"🧢" },
  ]},
  { theme:"Short-E", emoji:"🛏️", wordObjs:[
    { word:"bed",   phonemes:["b","e","d"],   hint:"🛏️" },
    { word:"red",   phonemes:["r","e","d"],   hint:"🔴" },
    { word:"pet",   phonemes:["p","e","t"],   hint:"🐾" },
    { word:"ten",   phonemes:["t","e","n"],   hint:"🔟" },
    { word:"hen",   phonemes:["h","e","n"],   hint:"🐔" },
    { word:"pen",   phonemes:["p","e","n"],   hint:"🖊️" },
  ]},
  { theme:"Short-I", emoji:"🔤", wordObjs:[
    { word:"sit",   phonemes:["s","i","t"],   hint:"" },
    { word:"bit",   phonemes:["b","i","t"],   hint:"" },
    { word:"win",   phonemes:["w","i","n"],   hint:"🏆" },
    { word:"dig",   phonemes:["d","i","g"],   hint:"⛏️" },
    { word:"pig",   phonemes:["p","i","g"],   hint:"🐷" },
    { word:"mix",   phonemes:["m","i","x"],   hint:"🥣" },
  ]},
  { theme:"Short-O", emoji:"🔥", wordObjs:[
    { word:"hot",   phonemes:["h","o","t"],   hint:"🔥" },
    { word:"dog",   phonemes:["d","o","g"],   hint:"🐶" },
    { word:"hop",   phonemes:["h","o","p"],   hint:"🐸" },
    { word:"log",   phonemes:["l","o","g"],   hint:"" },
    { word:"dot",   phonemes:["d","o","t"],   hint:"⚫" },
    { word:"pot",   phonemes:["p","o","t"],   hint:"" },
  ]},
  { theme:"Short-U", emoji:"☕", wordObjs:[
    { word:"cup",   phonemes:["c","u","p"],   hint:"" },
    { word:"bug",   phonemes:["b","u","g"],   hint:"🐛" },
    { word:"fun",   phonemes:["f","u","n"],   hint:"🎉" },
    { word:"run",   phonemes:["r","u","n"],   hint:"🏃" },
    { word:"sun",   phonemes:["s","u","n"],   hint:"☀️" },
    { word:"mud",   phonemes:["m","u","d"],   hint:"" },
  ]},
  { theme:"Long-A", emoji:"🎂", wordObjs:[
    { word:"cake",  phonemes:["c","a","ke"],  hint:"🎂" },
    { word:"lake",  phonemes:["l","a","ke"],  hint:"🏞️" },
    { word:"bake",  phonemes:["b","a","ke"],  hint:"" },
    { word:"rake",  phonemes:["r","a","ke"],  hint:"🍂" },
    { word:"wake",  phonemes:["w","a","ke"],  hint:"⏰" },
    { word:"make",  phonemes:["m","a","ke"],  hint:"" },
  ]},
  { theme:"Long-I", emoji:"🚲", wordObjs:[
    { word:"bike",  phonemes:["b","i","ke"],  hint:"🚲" },
    { word:"kite",  phonemes:["k","i","te"],  hint:"" },
    { word:"rice",  phonemes:["r","i","ce"],  hint:"🍚" },
    { word:"nice",  phonemes:["n","i","ce"],  hint:"😊" },
    { word:"dice",  phonemes:["d","i","ce"],  hint:"🎲" },
    { word:"mice",  phonemes:["m","i","ce"],  hint:"🐭" },
  ]},
  { theme:"Long-O", emoji:"🕊️", wordObjs:[
    { word:"hope",  phonemes:["h","o","pe"],  hint:"🕊️" },
    { word:"rose",  phonemes:["r","o","se"],  hint:"🌹" },
    { word:"home",  phonemes:["h","o","me"],  hint:"🏠" },
    { word:"rope",  phonemes:["r","o","pe"],  hint:"🪢" },
    { word:"nose",  phonemes:["n","o","se"],  hint:"👃" },
    { word:"bone",  phonemes:["b","o","ne"],  hint:"🦴" },
  ]},
  { theme:"WH Words", emoji:"❓", wordObjs:[
    { word:"when",  phonemes:["wh","e","n"],  hint:"❓" },
    { word:"whip",  phonemes:["wh","i","p"],  hint:"🎠" },
    { word:"what",  sounds:["wh","o","t"], phonemes:["wh","a","t"],  hint:"❔" },
    { word:"whim",  phonemes:["wh","i","m"],  hint:"🌀" },
    { word:"ship",  phonemes:["sh","i","p"],  hint:"🚢" },
    { word:"chat",  phonemes:["ch","a","t"],  hint:"💬" },
  ]},
  { theme:"Expert Mix", emoji:"🌋", wordObjs:[
    { word:"crash",  phonemes:["cr","a","sh"],   hint:"" },
    { word:"blend",  phonemes:["bl","e","nd"],   hint:"🌀" },
    { word:"stomp",  phonemes:["st","o","mp"],   hint:"🦶" },
    { word:"chest",  phonemes:["ch","e","st"],   hint:"📦" },
    { word:"snap",   phonemes:["sn","a","p"],    hint:"" },
    { word:"shrimp", phonemes:["shr","i","mp"],  hint:"🦐" },
  ]},
  { theme:"CK Endings", emoji:"🦆", wordObjs:[
    { word:"duck",  phonemes:["d","u","ck"],  hint:"🦆" },
    { word:"kick",  phonemes:["k","i","ck"],  hint:"🦵" },
    { word:"lock",  phonemes:["l","o","ck"],  hint:"🔒" },
    { word:"rock",  phonemes:["r","o","ck"],  hint:"🪨" },
    { word:"sock",  phonemes:["s","o","ck"],  hint:"🧦" },
    { word:"sick",  phonemes:["s","i","ck"],  hint:"🤒" },
  ]},
  { theme:"NG Endings", emoji:"🔔", wordObjs:[
    { word:"ring",  phonemes:["r","i","ng"],  hint:"💍" },
    { word:"king",  phonemes:["k","i","ng"],  hint:"👑" },
    { word:"song",  phonemes:["s","o","ng"],  hint:"🎵" },
    { word:"long",  phonemes:["l","o","ng"],  hint:"📏" },
    { word:"wing",  phonemes:["w","i","ng"],  hint:"" },
    { word:"sing",  phonemes:["s","i","ng"],  hint:"🎤" },
  ]},
  { theme:"Final Blends", emoji:"🐜", wordObjs:[
    { word:"ant",   phonemes:["a","n","t"],   hint:"🐜" },
    { word:"jump",  phonemes:["j","u","mp"],  hint:"🤸" },
    { word:"hand",  phonemes:["h","a","nd"],  hint:"✋" },
    { word:"milk",  phonemes:["m","i","lk"],  hint:"🥛" },
    { word:"belt",  phonemes:["b","e","lt"],  hint:"🥋" },
    { word:"lamp",  phonemes:["l","a","mp"],  hint:"💡" },
  ]},
  { theme:"Long-U", emoji:"🎲", wordObjs:[
    { word:"cube",  phonemes:["c","u","be"],  hint:"🎲" },
    { word:"tube",  phonemes:["t","u","be"],  hint:"🧴" },
    { word:"mule",  phonemes:["m","u","le"],  hint:"🐴" },
    { word:"cute",  phonemes:["c","u","te"],  hint:"🥰" },
    { word:"fuse",  phonemes:["f","u","se"],  hint:"🧨" },
    { word:"dune",  phonemes:["d","u","ne"],  hint:"🏜️" },
  ]},
];

// ── HELPERS ──────────────────────────────────────────────────
PHONICS_DATA.getDailySet = function() {
  const d = new Date();
  const dayOfYear = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
  const set = PHONICS_DATA.dailySets[dayOfYear % PHONICS_DATA.dailySets.length];
  // wordObjs are inline — return directly with 'words' alias for display
  return { ...set, words: (set.wordObjs || []).map(w => w.word) };
};

PHONICS_DATA.getEndlessWords = function(distMeters) {
  const pool = [];
  for (const t of PHONICS_DATA.endlessTiers) {
    if (t.minDist <= distMeters) pool.push(...t.words);
  }
  return pool;
};

// Keep the stored tile, displayed grapheme, and spoken sound separate.
PHONICS_DATA.getRunnerCoinTiles = function (w) {
  if (w.sight) return [{ phoneme: w.word, label: w.word, phIdx: 0, sight: true }];
  const vowel = _splitVowelIndex(w);
  const sounds = PHONICS_DATA.soundsOf(w);
  return w.phonemes.map((phoneme, phIdx) => {
    const label = vowel < 0 ? phoneme : phIdx === vowel ? phoneme + '_e'
      : phIdx === vowel + 1 ? phoneme[0] : phoneme;
    return { phoneme, label, sound: sounds[phIdx] || phoneme, phIdx, chunk: Boolean(w.chunkWord) };
  });
};

// Keep spelling and audio indices intact when a vowel spans two letters.
PHONICS_DATA.tileLabels = function (word) {
  if (word.sight || word.chunkWord) return word.phonemes.slice();
  return PHONICS_DATA.getRunnerCoinTiles(word).map(t => t.label);
};

// Campaign helpers (stageId is the global 1..30 id)
PHONICS_DATA.getRunnerCoins = function(stageId) {
  const stage = PHONICS_DATA.stageList[stageId - 1];
  return stage.words.slice(0, 5).flatMap((w, wordId) => PHONICS_DATA.getRunnerCoinTiles(w)
    .map(tile => ({ ...tile, wordId, hint: w.hint, word: w.word })));
};

PHONICS_DATA.getBattleWords = function(stageId) {
  return PHONICS_DATA.stageList[stageId - 1].words;
};
