(function (global) {
  "use strict";

  const DEMO_TEXT =
    "Plants make their own food by a vital act called photosynthesis. Inside green leaves, a green part called chlorophyll traps bright rays from the sun. Using water from the soil and carbon gas from the air, leaves quickly make sugar for plant growth and development. Almost every living creature on Earth is dependent on green plants for food and clean air. Without good light, leaves turn pale and stems grow weak. Teachers often show a clear photograph of a leaf cell so class can see how tiny parts work as one team. When we study how plants feed our world, we see why saving trees and forests matters for all life.";

  const PATTERN_LABELS = {
    longSyllables: "4+ syllables",
    longWords: "Long words (9+ letters)",
    bdpq: "b/d/p/q mirror letters",
    mwnu: "m/w & n/u letter pairs",
    silent: "Silent & special blends (ph, gh, tion...)"
  };

  const WORD_DICTIONARY = {
    photosynthesis: {
      syllables: ["pho", "to", "syn", "the", "sis"],
      en: "The process where green plants use sunlight, water, and air to make food.",
      ml: "സസ്യങ്ങൾ സൂര്യപ്രകാശവും വെള്ളവും വായുവും ഉപയോഗിച്ച് ആഹാരം നിർമ്മിക്കുന്ന പ്രക്രിയ."
    },
    chlorophyll: {
      syllables: ["chlo", "ro", "phyll"],
      en: "The green pigment inside plant leaves that absorbs sunlight.",
      ml: "ഇലകൾക്ക് പച്ച നിറം നൽകുകയും സൂര്യപ്രകാശം ആഗിരണം ചെയ്യുകയും ചെയ്യുന്ന ഘടകം."
    },
    photograph: {
      syllables: ["pho", "to", "graph"],
      en: "A picture taken by capturing light with a camera.",
      ml: "ക്യാമറ ഉപയോഗിച്ച് പ്രകാശം പതിപ്പിച്ച് എടുക്കുന്ന ചിത്രം."
    },
    development: {
      syllables: ["de", "vel", "op", "ment"],
      en: "The gradual process of growing, improving, and becoming stronger.",
      ml: "വളർച്ചയും പുരോഗതിയും നേടുന്ന ഘട്ടംഘട്ടമായ പ്രക്രിയ."
    },
    quickly: {
      syllables: ["quick", "ly"],
      en: "Moving or happening fast, in a short amount of time.",
      ml: "വളരെ വേഗത്തിൽ അല്ലെങ്കിൽ കുറഞ്ഞ സമയത്തിനുള്ളിൽ."
    },
    dependent: {
      syllables: ["de", "pend", "ent"],
      en: "Needing someone or something else for support or survival.",
      ml: "മറ്റൊന്നിനെ ആശ്രയിച്ച് ജീവിക്കുകയോ പ്രവർത്തിക്കുകയോ ചെയ്യുന്ന."
    },
    bright: {
      syllables: ["bright"],
      en: "Giving off strong, clear light; shining strongly.",
      ml: "ശക്തവും തെളിഞ്ഞതുമായ പ്രകാശമുള്ള."
    },
    environment: {
      syllables: ["en", "vi", "ron", "ment"],
      en: "The natural world of land, water, air, plants, and animals around us.",
      ml: "നമ്മുടെ ചുറ്റുപാടുമുള്ള പ്രകൃതിയും ജീവജാലങ്ങളും ഉൾപ്പെടുന്ന പരിസ്ഥിതി."
    },
    independent: {
      syllables: ["in", "de", "pend", "ent"],
      en: "Able to live, think, or act freely without relying on others.",
      ml: "മറ്റുള്ളവരെ ആശ്രയിക്കാതെ സ്വതന്ത്രമായി നിൽക്കുന്ന."
    },
    beautiful: {
      syllables: ["beau", "ti", "ful"],
      en: "Pleasing to see or hear; lovely and wonderful.",
      ml: "കാണാനും കേൾക്കാനും വളരെ ഭംഗിയുള്ള, മനോഹരമായ."
    },
    knowledge: {
      syllables: ["know", "ledge"],
      en: "Information, skills, and understanding gained through learning.",
      ml: "പഠനത്തിലൂടെയും അനുഭവത്തിലൂടെയും നേടുന്ന അറിവ്."
    },
    dangerous: {
      syllables: ["dan", "ger", "ous"],
      en: "Likely to cause harm, injury, or risk.",
      ml: "അപകടമോ ദോഷമോ ഉണ്ടാക്കാൻ സാധ്യതയുള്ള."
    },
    experiment: {
      syllables: ["ex", "per", "i", "ment"],
      en: "A scientific test done to discover or prove how something works.",
      ml: "ഒരു കാര്യം ശരിയാണോ എന്ന് പരിശോധിക്കാൻ ചെയ്യുന്ന ശാസ്ത്രീയ പരീക്ഷണം."
    },
    temperature: {
      syllables: ["tem", "per", "a", "ture"],
      en: "The measure of how hot or cold something is.",
      ml: "ഒരു വസ്തുവിന്റെ ചൂടിന്റെയോ തണുപ്പിന്റെയോ അളവ്."
    },
    pronounce: {
      syllables: ["pro", "nounce"],
      en: "To say the sounds of a word clearly and correctly.",
      ml: "ഒരു വാക്ക് ശരിയായ ശബ്ദത്തോടെ ഉച്ചരിക്കുക."
    },
    wavelength: {
      syllables: ["wave", "length"],
      en: "The distance between two peaks of a light or sound wave.",
      ml: "പ്രകാശത്തിന്റെയോ ശബ്ദത്തിന്റെയോ തരംഗങ്ങൾ തമ്മിലുള്ള അകലം."
    },
    microscope: {
      syllables: ["mi", "cro", "scope"],
      en: "A science tool that makes tiny invisible objects look large.",
      ml: "കണ്ണുകൊണ്ട് കാണാൻ കഴിയാത്ത സൂക്ഷ്മവസ്തുക്കൾ വലുതായി കാണാനുള്ള ഉപകരണം."
    },
    plants: {
      syllables: ["plants"],
      en: "Living things like trees, herbs, and flowers that grow in soil.",
      ml: "മണ്ണിൽ വളരുന്ന മരങ്ങളും ചെടികളും ഉൾപ്പെടുന്ന സസ്യങ്ങൾ."
    },
    leaves: {
      syllables: ["leaves"],
      en: "The flat green parts of a plant that catch sunlight.",
      ml: "സൂര്യപ്രകാശം സ്വീകരിക്കുന്ന ചെടിയുടെ പച്ച ഇലകൾ."
    },
    vital: {
      syllables: ["vi", "tal"],
      en: "Extremely important and necessary for life.",
      ml: "ജീവന് ഏറ്റവും അത്യാവശ്യമായതും പ്രധാനപ്പെട്ടതുമായ."
    },
    inside: {
      syllables: ["in", "side"],
      en: "On or within the inner part of something.",
      ml: "ഒന്നിന്റെ ഉള്ളിൽ അല്ലെങ്കിൽ അകത്ത്."
    },
    traps: {
      syllables: ["traps"],
      en: "Catches and holds something so it cannot escape.",
      ml: "പുറത്തുപോകാതെ പിടിച്ചുനിർത്തുന്നു."
    },
    water: {
      syllables: ["wa", "ter"],
      en: "The clear liquid that all plants and animals need to live.",
      ml: "എല്ലാ ജീവജാലങ്ങൾക്കും ജീവിക്കാൻ ആവശ്യമായ ജലം (വെള്ളം)."
    },
    soil: {
      syllables: ["soil"],
      en: "The top layer of earth where plants grow roots.",
      ml: "ചെടികൾ വളരുന്ന ഭൂമിയുടെ മേൽത്തട്ടായ മണ്ണ്."
    },
    carbon: {
      syllables: ["car", "bon"],
      en: "A natural chemical element found in air, coal, and all living things.",
      ml: "വായുവിലും എല്ലാ ജീവജാലങ്ങളിലും കാണപ്പെടുന്ന ഒരു മൂലകം."
    },
    produce: {
      syllables: ["pro", "duce"],
      en: "To make, create, or bring forth something.",
      ml: "പുതിയതായി നിർമ്മിക്കുക അല്ലെങ്കിൽ ഉൽപ്പാദിപ്പിക്കുക."
    },
    sugar: {
      syllables: ["su", "gar"],
      en: "A sweet energy substance made by plants to fuel growth.",
      ml: "വളർച്ചയ്ക്ക് ഊർജ്ജം നൽകാൻ സസ്യങ്ങൾ നിർമ്മിക്കുന്ന പഞ്ചസാര."
    },
    growth: {
      syllables: ["growth"],
      en: "The process of increasing in size, strength, or maturity.",
      ml: "വലുപ്പത്തിലും ശക്തിയിലും ഉണ്ടാകുന്ന വളർച്ച."
    },
    almost: {
      syllables: ["al", "most"],
      en: "Very nearly, not quite completely.",
      ml: "ഏകദേശം, മിക്കവാറും."
    },
    living: {
      syllables: ["liv", "ing"],
      en: "Alive; growing, breathing, and needing food.",
      ml: "ജീവനുള്ള, വളരുകയും ശ്വസിക്കുകയും ചെയ്യുന്ന."
    },
    creature: {
      syllables: ["crea", "ture"],
      en: "Any living animal, bird, insect, or human being.",
      ml: "ജീവനുള്ള ഏതൊരു ജീവിയും (മൃഗം, പക്ഷി, മനുഷ്യൻ)."
    },
    earth: {
      syllables: ["earth"],
      en: "Our home planet where humans, plants, and animals live.",
      ml: "നാം ജീവിക്കുന്ന നമ്മുടെ ഭൂമി."
    },
    clean: {
      syllables: ["clean"],
      en: "Free from dirt, smoke, or pollution.",
      ml: "അഴുക്കോ മാലിന്യമോ ഇല്ലാത്ത ശുദ്ധമായ."
    },
    without: {
      syllables: ["with", "out"],
      en: "Not having or lacking something.",
      ml: "ഒരു കാര്യം ഇല്ലാതെ."
    },
    light: {
      syllables: ["light"],
      en: "Brightness from the sun or a lamp that lets us see.",
      ml: "കാണാൻ സഹായിക്കുന്ന പ്രകാശം അഥവാ വെളിച്ചം."
    },
    pale: {
      syllables: ["pale"],
      en: "Light or faded in colour, often looking weak.",
      ml: "നിറം മങ്ങിയ, വിളറിയ."
    },
    stems: {
      syllables: ["stems"],
      en: "The main upright stalks of a plant that hold up leaves.",
      ml: "ചെടിയുടെ ഇലകളെ താങ്ങിനിർത്തുന്ന തണ്ടുകൾ."
    },
    weak: {
      syllables: ["weak"],
      en: "Lacking physical strength; easy to bend or break.",
      ml: "ശക്തി കുറഞ്ഞ, ദുർബലമായ."
    },
    teachers: {
      syllables: ["teach", "ers"],
      en: "People who guide and help students learn in school.",
      ml: "വിദ്യാർത്ഥികളെ പഠിപ്പിക്കുകയും നയിക്കുകയും ചെയ്യുന്ന അധ്യാപകർ."
    },
    often: {
      syllables: ["of", "ten"],
      en: "Happening many times or frequently.",
      ml: "പലപ്പോഴും, ഇടയ്ക്കിടെ."
    },
    clear: {
      syllables: ["clear"],
      en: "Easy to see, read, or understand.",
      ml: "വ്യക്തമായ, മനസ്സിലാക്കാൻ എളുപ്പമുള്ള."
    },
    cell: {
      syllables: ["cell"],
      en: "The tiniest living building block inside plants and animals.",
      ml: "ജീവജാലങ്ങളുടെ ശരീരത്തിലെ ഏറ്റവും ചെറിയ അടിസ്ഥാന കോശം."
    },
    class: {
      syllables: ["class"],
      en: "A group of students learning together with a teacher.",
      ml: "ഒരുമിച്ച് പഠിക്കുന്ന വിദ്യാർത്ഥികളുടെ ക്ലാസ്."
    },
    tiny: {
      syllables: ["ti", "ny"],
      en: "Extremely small in size.",
      ml: "വളരെ ചെറിയ, സൂക്ഷ്മമായ."
    },
    parts: {
      syllables: ["parts"],
      en: "Separate pieces that together make a whole thing.",
      ml: "ഒരു വലിയ വസ്തുവിന്റെ ഭാഗങ്ങൾ."
    },
    team: {
      syllables: ["team"],
      en: "A group working together toward one shared goal.",
      ml: "ഒരുമിച്ച് പ്രവർത്തിക്കുന്ന സംഘം."
    },
    study: {
      syllables: ["stud", "y"],
      en: "To read, observe, and learn carefully about a subject.",
      ml: "ശ്രദ്ധയോടെ പഠിക്കുകയും മനസ്സിലാക്കുകയും ചെയ്യുക."
    },
    world: {
      syllables: ["world"],
      en: "The Earth and all the people, places, and life on it.",
      ml: "ഭൂമിയും അതിലെ എല്ലാ ജീവജാലങ്ങളും ചേർന്ന ലോകം."
    },
    saving: {
      syllables: ["sav", "ing"],
      en: "Protecting and keeping something safe from harm.",
      ml: "നശിപ്പിക്കാതെ സംരക്ഷിക്കുക."
    },
    trees: {
      syllables: ["trees"],
      en: "Tall woody plants with trunks, branches, and leaves.",
      ml: "തടിയും ശാഖകളും ഇലകളുമുള്ള വലിയ മരങ്ങൾ."
    },
    forests: {
      syllables: ["for", "ests"],
      en: "Large areas covered closely with many trees and wildlife.",
      ml: "ധാരാളം മരങ്ങളും വന്യജീവികളും നിറഞ്ഞ വനങ്ങൾ."
    },
    matters: {
      syllables: ["mat", "ters"],
      en: "Is important and makes a real difference.",
      ml: "വളരെ പ്രാധാന്യമുള്ളതാണ്."
    },
    called: {
      syllables: ["called"],
      en: "Named or known by a particular title.",
      ml: "വിളിക്കപ്പെടുന്ന അഥവാ അറിയപ്പെടുന്ന."
    },
    using: {
      syllables: ["us", "ing"],
      en: "Putting something into action for a purpose.",
      ml: "ഉപയോഗിച്ചുകൊണ്ട്."
    },
    every: {
      syllables: ["ev", "ery"],
      en: "All members of a group without leaving any out.",
      ml: "ഓരോന്നും, എല്ലാം."
    },
    human: {
      syllables: ["hu", "man"],
      en: "A person; a man, woman, or child.",
      ml: "മനുഷ്യൻ."
    },
    energy: {
      syllables: ["en", "er", "gy"],
      en: "The power needed to move, grow, or do work.",
      ml: "പ്രവർത്തിക്കാനും വളരാനും ആവശ്യമായ ഊർജ്ജം."
    },
    oxygen: {
      syllables: ["ox", "y", "gen"],
      en: "The gas in air that humans and animals breathe to stay alive.",
      ml: "ശ്വസിക്കാൻ ആവശ്യമായ പ്രാണവായു (ഓക്സിജൻ)."
    },
    process: {
      syllables: ["pro", "cess"],
      en: "A series of steps that lead to a result.",
      ml: "ഒരു ലക്ഷ്യത്തിലേക്കുള്ള തുടർച്ചയായ പ്രക്രിയ."
    },
    sunlight: {
      syllables: ["sun", "light"],
      en: "Natural light and warmth coming from the sun.",
      ml: "സൂര്യനിൽ നിന്നുള്ള പ്രകാശം (വെയിൽ)."
    },
    dioxide: {
      syllables: ["di", "ox", "ide"],
      en: "A chemical compound containing two oxygen atoms, like carbon dioxide.",
      ml: "രണ്ട് ഓക്സിജൻ അണുക്കൾ അടങ്ങിയ രാസസംയുക്തം."
    },
    understand: {
      syllables: ["un", "der", "stand"],
      en: "To know clearly what something means or how it works.",
      ml: "ഒരു കാര്യം വ്യക്തമായി മനസ്സിലാക്കുക."
    },
    remember: {
      syllables: ["re", "mem", "ber"],
      en: "To keep something in your mind and recall it later.",
      ml: "മനസ്സിൽ ഓർത്തു വെക്കുക."
    },
    important: {
      syllables: ["im", "por", "tant"],
      en: "Having great value or strong effect.",
      ml: "വളരെ പ്രധാനപ്പെട്ട."
    },
    different: {
      syllables: ["dif", "fer", "ent"],
      en: "Not the same as another; unique.",
      ml: "വ്യത്യസ്തമായ, വേറിട്ട."
    },
    molecule: {
      syllables: ["mol", "e", "cule"],
      en: "A tiny group of atoms joined together.",
      ml: "അണുക്കൾ ചേർന്നുണ്ടാകുന്ന ചെറിയ തന്മാത്ര."
    },
    respiration: {
      syllables: ["res", "pi", "ra", "tion"],
      en: "The process of breathing or releasing energy from food in cells.",
      ml: "ശ്വസനത്തിലൂടെ കോശങ്ങളിൽ ഊർജ്ജം ഉൽപ്പാദിപ്പിക്കുന്ന പ്രക്രിയ."
    },
    evaporation: {
      syllables: ["e", "vap", "o", "ra", "tion"],
      en: "When liquid water warms up and turns into water vapour.",
      ml: "വെള്ളം ചൂടായി നീരാവിയായി മാറുന്ന പ്രക്രിയ."
    },
    precipitation: {
      syllables: ["pre", "cip", "i", "ta", "tion"],
      en: "Water falling from clouds as rain, hail, or snow.",
      ml: "മേഘങ്ങളിൽ നിന്ന് മഴയായോ മഞ്ഞായോ വെള്ളം താഴേക്ക് വീഴുന്നത്."
    },
    electricity: {
      syllables: ["e", "lec", "tric", "i", "ty"],
      en: "Energy caused by moving electric charges that powers lights and devices.",
      ml: "വിളക്കുകളും ഉപകരണങ്ങളും പ്രവർത്തിപ്പിക്കാൻ സഹായിക്കുന്ന വൈദ്യുതി."
    },
    atmosphere: {
      syllables: ["at", "mos", "phere"],
      en: "The blanket of air and gases surrounding the Earth.",
      ml: "ഭൂമിയെ ചുറ്റിയിരിക്കുന്ന വായുമണ്ഡലം (അന്തരീക്ഷം)."
    }
  };

  function createEmptyProfile() {
    return {
      demoMode: false,
      words: {},
      savedWords: [],
      patternCounts: {
        longSyllables: 0,
        longWords: 0,
        bdpq: 0,
        mwnu: 0,
        silent: 0
      },
      totalTaps: 0,
      completedWarmups: 0,
      gamesPlayed: 0
    };
  }

  function createDemoProfileSeed() {
    const now = Date.now();
    const demoEntries = [
      { word: "photosynthesis", taps: 3, masteryCount: 1, stillTricky: true },
      { word: "chlorophyll", taps: 2, masteryCount: 0, stillTricky: true },
      { word: "environment", taps: 2, masteryCount: 1, stillTricky: false },
      { word: "independent", taps: 2, masteryCount: 2, stillTricky: false },
      { word: "beautiful", taps: 3, masteryCount: 3, stillTricky: false },
      { word: "knowledge", taps: 2, masteryCount: 1, stillTricky: false },
      { word: "dangerous", taps: 1, masteryCount: 3, stillTricky: false },
      { word: "experiment", taps: 2, masteryCount: 1, stillTricky: false },
      { word: "temperature", taps: 2, masteryCount: 0, stillTricky: false },
      { word: "pronounce", taps: 1, masteryCount: 2, stillTricky: false },
      { word: "wavelength", taps: 1, masteryCount: 1, stillTricky: false },
      { word: "microscope", taps: 1, masteryCount: 3, stillTricky: false }
    ];

    const profile = createEmptyProfile();
    profile.demoMode = true;
    profile.completedWarmups = 3;
    profile.gamesPlayed = 2;

    demoEntries.forEach((entry, idx) => {
      const patterns = detectPatterns(entry.word);
      profile.words[entry.word] = {
        taps: entry.taps,
        weight: entry.stillTricky ? 2 : 0,
        stillTricky: entry.stillTricky,
        masteryCount: entry.masteryCount,
        lastTappedAt: now - idx * 3600 * 1000,
        patterns
      };
      profile.savedWords.push(entry.word);
      profile.totalTaps += entry.taps;
      patterns.forEach((p) => {
        profile.patternCounts[p] = (profile.patternCounts[p] || 0) + entry.taps;
      });
    });

    return profile;
  }

  const COMMON_EASY_WORDS = new Set([
    "about", "above", "after", "again", "along", "also", "among", "around",
    "because", "before", "being", "below", "between", "could", "doing",
    "down", "during", "every", "first", "found", "from", "going", "great",
    "having", "here", "into", "just", "know", "large", "later", "like",
    "little", "made", "make", "many", "more", "most", "much", "must",
    "never", "only", "other", "over", "people", "place", "right", "said",
    "same", "should", "since", "small", "some", "still", "such", "take",
    "than", "that", "their", "them", "then", "there", "these", "they",
    "thing", "think", "this", "those", "three", "through", "time", "today",
    "under", "until", "very", "want", "water", "well", "were", "what",
    "when", "where", "which", "while", "with", "woman", "women", "words",
    "work", "world", "would", "write", "years", "young", "your"
  ]);

  function normalizeWord(raw) {
    let w = String(raw || "")
      .toLowerCase()
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/^[^a-z]+|[^a-z]+$/g, "");
    if (w.endsWith("'s")) w = w.slice(0, -2);
    return w.replace(/[^a-z]/g, "");
  }

  function splitIntoSyllables(rawWord) {
    const cleaned = normalizeWord(rawWord).replace(/[^a-z]/g, "");
    if (!cleaned) return [];
    if (WORD_DICTIONARY[cleaned] && WORD_DICTIONARY[cleaned].syllables) {
      return WORD_DICTIONARY[cleaned].syllables.slice();
    }
    if (cleaned.length <= 3) return [cleaned];

    const VOWELS = "aeiouy";
    const blends = new Set([
      "ch", "sh", "th", "ph", "wh", "tr", "br", "cr", "dr", "fr", "gr", "pr", "st", "sp", "pl", "cl", "fl", "qu"
    ]);
    const syllables = [];
    let current = "";

    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      const prev = i > 0 ? cleaned[i - 1] : "";
      const next = i < cleaned.length - 1 ? cleaned[i + 1] : "";
      const next2 = i < cleaned.length - 2 ? cleaned[i + 2] : "";

      current += ch;

      const isVowel = VOWELS.includes(ch);
      const nextIsVowel = next ? VOWELS.includes(next) : false;

      if (
        isVowel &&
        next &&
        !nextIsVowel &&
        next2 &&
        VOWELS.includes(next2) &&
        (current.length >= 2 || (syllables.length === 0 && i === 0))
      ) {
        syllables.push(current);
        current = "";
        continue;
      }

      if (!isVowel && prev && VOWELS.includes(prev) && next && !VOWELS.includes(next) && next !== ch && i < cleaned.length - 2) {
        if (!blends.has(ch + next)) {
          syllables.push(current);
          current = "";
        }
      }
    }

    if (current) {
      if (syllables.length > 0 && !/[aeiouy]/.test(current)) {
        syllables[syllables.length - 1] += current;
      } else {
        syllables.push(current);
      }
    }

    // Handle trailing silent 'e' on 2-letter tail like 'ma-ke' -> keep together if short
    if (syllables.length > 1 && syllables[syllables.length - 1] === "e") {
      const last = syllables.pop();
      syllables[syllables.length - 1] += last;
    }

    return syllables.length ? syllables : [cleaned];
  }

  function hasIrregularPattern(word) {
    return /(ough|augh|ph|gh|kn|wr|tion|sion)/.test(word);
  }

  function getConfusablePairsCount(word) {
    const pairs = [
      ["b", "d"],
      ["p", "q"],
      ["m", "w"],
      ["n", "u"]
    ];
    let count = 0;
    for (const [a, b] of pairs) {
      if (word.includes(a) || word.includes(b)) {
        count += 1;
      }
    }
    return count;
  }

  function detectPatterns(rawWord) {
    const word = normalizeWord(rawWord);
    if (!word) return [];
    const patterns = [];
    const syl = splitIntoSyllables(word);

    if (syl.length >= 4) patterns.push("longSyllables");
    if (word.length >= 9) patterns.push("longWords");
    if (/[bdpq]/.test(word)) patterns.push("bdpq");
    if (/[mwnu]/.test(word) && word.length >= 5) patterns.push("mwnu");
    if (hasIrregularPattern(word)) patterns.push("silent");

    return patterns;
  }

  function scoreWord(rawWord, profile) {
    const word = normalizeWord(rawWord);
    if (!word || word.length < 2) {
      return { word, score: 0, reasons: [], syllables: [], irregular: false, hasQ: false, taps: 0, stillTricky: false };
    }

    const entry = (profile && profile.words && profile.words[word]) || null;
    const taps = entry ? entry.taps || 0 : 0;
    const stillTricky = Boolean(entry && entry.stillTricky);
    const weight = entry ? entry.weight || 0 : 0;
    const syllables = splitIntoSyllables(word);
    const irregular = hasIrregularPattern(word);
    const hasQ = word.includes("q");

    let score = 0;
    const reasons = [];

    // 1. Word tapped before (+3), tapped multiple times (+1 each)
    if (taps >= 1) {
      score += 3 + (taps - 1);
      reasons.push(taps > 1 ? `Tapped ${taps}× before` : "Tapped before");
    }
    if (stillTricky) {
      score += 2 + weight;
      reasons.push("Still tricky");
    }

    // 2. 3+ syllables (+2), 4+ syllables (+3)
    if (syllables.length >= 4) {
      score += 3;
      reasons.push(`${syllables.length} syllables`);
    } else if (syllables.length === 3) {
      score += 2;
      reasons.push("3 syllables");
    }

    // 3. Confusable letters b/d/p/q/m/w/n/u (+1 per pair present)
    if (word.length >= 5 || taps >= 1) {
      const confusableCount = getConfusablePairsCount(word);
      if (confusableCount > 0) {
        score += confusableCount;
        if (/[bdpq]/.test(word)) {
          reasons.push("Mirror letters (b/d/p/q)");
        } else {
          reasons.push("Confusable letters (m/w/n/u)");
        }
      }
    }

    // 4. Word length 9+ (+1)
    if (word.length >= 9) {
      score += 1;
      reasons.push("Long word (9+ letters)");
    }

    // 5. Silent/irregular patterns (+1)
    if (irregular) {
      score += 1;
      reasons.push("Silent / special blend");
    }

    return {
      word,
      score,
      reasons,
      syllables,
      irregular,
      hasQ,
      taps,
      stillTricky
    };
  }

  function analyzeTextForWarmup(text, profile) {
    const tokens = String(text || "").match(/[A-Za-z]+(?:['\u2019][A-Za-z]+)?/g) || [];
    const seen = new Set();
    const candidates = [];

    for (const token of tokens) {
      const word = normalizeWord(token);
      if (!word || word.length < 2 || seen.has(word)) continue;
      seen.add(word);

      const scored = scoreWord(word, profile);
      const isMastered =
        profile &&
        profile.words &&
        profile.words[word] &&
        profile.words[word].masteryCount >= 3 &&
        !profile.words[word].stillTricky;

      const isCommonEasy = COMMON_EASY_WORDS.has(word) && scored.taps === 0 && !scored.stillTricky;
      if (isCommonEasy) continue;

      const qualifies =
        scored.stillTricky ||
        scored.taps >= 1 ||
        scored.score >= 3 ||
        (scored.score === 2 && (scored.irregular || scored.hasQ));

      if (qualifies && (!isMastered || scored.stillTricky)) {
        candidates.push(scored);
      }
    }

    candidates.sort((a, b) => {
      if (a.stillTricky !== b.stillTricky) return a.stillTricky ? -1 : 1;
      if ((a.taps > 0) !== (b.taps > 0)) return a.taps > 0 ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      if (b.irregular !== a.irregular) return b.irregular ? 1 : -1;
      return b.word.length - a.word.length;
    });

    // Keep warm-up calm and focused in 30 seconds (up to 8 words, keeping all stillTricky words)
    const maxCount = Math.max(7, candidates.filter((c) => c.stillTricky).length);
    return candidates.slice(0, Math.min(8, maxCount));
  }

  function getWordInfo(rawWord, customCache) {
    const word = normalizeWord(rawWord);
    const dict = WORD_DICTIONARY[word];
    const cached = customCache && customCache[word];
    const syllables = splitIntoSyllables(word);
    const patterns = detectPatterns(word);

    if (dict) {
      return {
        word,
        syllables: dict.syllables ? dict.syllables.slice() : syllables,
        en: dict.en,
        ml: dict.ml,
        patterns
      };
    }

    if (cached) {
      return {
        word,
        syllables: cached.syllables || syllables,
        en: cached.en,
        ml: cached.ml,
        patterns
      };
    }

    return {
      word,
      syllables,
      isFallback: true,
      en: `A ${syllables.length}-syllable English word (${syllables.join(" · ")}). Tap Listen to hear it spoken clearly.`,
      ml: `${syllables.length} അക്ഷരഖണ്ഡങ്ങളുള്ള ഇംഗ്ലീഷ് വാക്ക് (${syllables.join("-")}). ഉച്ചാരണം കേൾക്കാൻ Listen അമർത്തുക.`,
      patterns
    };
  }

  global.DyScomData = {
    DEMO_TEXT,
    PATTERN_LABELS,
    WORD_DICTIONARY,
    createEmptyProfile,
    createDemoProfileSeed,
    normalizeWord,
    splitIntoSyllables,
    detectPatterns,
    scoreWord,
    analyzeTextForWarmup,
    getWordInfo
  };
})(window);
