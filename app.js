(function () {
  "use strict";

  const STORAGE_KEY = "dyscom_state_v1";
  const D = window.DyScomData;

  const DEFAULT_SETTINGS = {
    openDyslexic: false,
    fontSize: 22,
    lineSpacing: 1.9,
    letterSpacing: 0.5,
    theme: "cream",
    lineFocus: false,
    speed: 0.85
  };

  let state = loadState();
  let currentStep = "scan";
  let warmupWords = [];
  let warmupIndex = 0;
  let warmupTrickyCount = 0;
  let activeSheetWord = null;

  // Read aloud state
  let isReadingAloud = false;
  let wordCharSpans = [];
  let fallbackHighlightTimer = null;

  // Recall game state
  let gameDifficulty = "easy";
  let gameCards = [];
  let selectedCardIndex = null;
  let matchedWordsSet = new Set();
  let mismatchCount = 0;
  let wordsWithMistake = new Set();
  let newlyMasteredInGame = [];
  let gameLocked = false;

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          profile: Object.assign(D.createEmptyProfile(), parsed.profile || {}),
          currentText: typeof parsed.currentText === "string" ? parsed.currentText : "",
          settings: Object.assign({}, DEFAULT_SETTINGS, parsed.settings || {}),
          customCache: parsed.customCache || {}
        };
      }
    } catch (_) {
      // Ignore corrupt storage and start clean
    }
    return {
      profile: D.createEmptyProfile(),
      currentText: "",
      settings: Object.assign({}, DEFAULT_SETTINGS),
      customCache: {}
    };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // Ignore quota errors
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $("toastBanner");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 3200);
  }

  // ==================== SPEECH SYNTHESIS ====================
  function pickEnglishVoice() {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;
    return (
      voices.find((v) => /^en-IN/i.test(v.lang)) ||
      voices.find((v) => /india/i.test(v.name) && /^en/i.test(v.lang)) ||
      voices.find((v) => /^en-GB/i.test(v.lang)) ||
      voices.find((v) => /^en/i.test(v.lang)) ||
      voices[0]
    );
  }

  function updateVoiceHint() {
    const hintEl = $("voiceStatusHint");
    if (!hintEl) return;
    if (!("speechSynthesis" in window)) {
      hintEl.textContent = "Audio not supported in this browser.";
      return;
    }
    const voice = pickEnglishVoice();
    if (voice) {
      hintEl.textContent = `Voice: ${voice.name.split(" ")[0]} (${voice.lang})`;
    } else {
      hintEl.textContent = "Using device voice";
    }
  }

  function speakText(text, rate) {
    if (!("speechSynthesis" in window)) {
      showToast("Speech audio is not supported in this browser.");
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const voice = pickEnglishVoice();
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = "en-IN";
      }
      utter.rate = rate || state.settings.speed || 0.85;
      utter.pitch = 1.0;
      window.speechSynthesis.speak(utter);
    } catch (_) {
      showToast("Could not play audio right now.");
    }
  }

  // ==================== PROFILE MUTATIONS ====================
  function ensureWordEntry(word) {
    const clean = D.normalizeWord(word);
    if (!clean) return null;
    if (!state.profile.words[clean]) {
      state.profile.words[clean] = {
        taps: 0,
        weight: 0,
        stillTricky: false,
        masteryCount: 0,
        lastTappedAt: Date.now(),
        patterns: D.detectPatterns(clean)
      };
    }
    return state.profile.words[clean];
  }

  function recordWordTap(rawWord, opts) {
    const word = D.normalizeWord(rawWord);
    if (!word) return;
    const entry = ensureWordEntry(word);
    const patterns = D.detectPatterns(word);
    entry.taps += 1;
    entry.lastTappedAt = Date.now();
    entry.patterns = patterns;

    if (opts && opts.stillTricky) {
      entry.stillTricky = true;
      entry.weight = (entry.weight || 0) + 2;
    }

    state.profile.totalTaps = (state.profile.totalTaps || 0) + 1;
    patterns.forEach((p) => {
      state.profile.patternCounts[p] = (state.profile.patternCounts[p] || 0) + 1;
    });

    if (opts && opts.autoSave) {
      if (!state.profile.savedWords.includes(word)) {
        state.profile.savedWords.push(word);
      }
    }

    saveState();
  }

  function saveWordToProfile(rawWord) {
    const word = D.normalizeWord(rawWord);
    if (!word) return false;
    ensureWordEntry(word);
    if (!state.profile.savedWords.includes(word)) {
      state.profile.savedWords.push(word);
      saveState();
      return true;
    }
    saveState();
    return false;
  }

  // ==================== STEPPER & NAVIGATION ====================
  function setStep(stepName) {
    if ((stepName === "warmup" || stepName === "read") && !getActiveText().trim()) {
      showToast("Add some text or tap 'Try Demo Text' first.");
      stepName = "scan";
    }

    if (currentStep === "read" && stepName !== "read") {
      stopReadAloud();
    }

    currentStep = stepName;
    const steps = ["scan", "warmup", "read", "practice"];
    const activeIdx = steps.indexOf(stepName);

    steps.forEach((s, idx) => {
      const sec = $("step-" + s);
      if (sec) {
        sec.hidden = s !== stepName;
        sec.classList.toggle("is-active", s === stepName);
      }
      const btn = document.querySelector(`.step-btn[data-step="${s}"]`);
      if (btn) {
        btn.classList.toggle("is-active", s === stepName);
        btn.classList.toggle("is-done", idx < activeIdx);
        if (s === stepName) {
          btn.setAttribute("aria-current", "step");
        } else {
          btn.removeAttribute("aria-current");
        }
      }
    });

    if (stepName === "warmup") {
      prepareWarmupView();
    } else if (stepName === "read") {
      renderReaderView();
    } else if (stepName === "practice") {
      renderPatternsView();
      syncDifficultyButtons();
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function getActiveText() {
    const ta = $("sourceTextInput");
    return (ta ? ta.value : "") || state.currentText || "";
  }

  // ==================== STEP 1: SCAN & OCR ====================
  function updateWordCountBadge() {
    const text = $("sourceTextInput").value.trim();
    const count = text ? text.split(/\s+/).length : 0;
    $("wordCountBadge").textContent = `${count} word${count === 1 ? "" : "s"}`;
  }

  async function handleOcrUpload(file) {
    if (!file) return;
    const progressBox = $("ocrProgressBox");
    const errorBox = $("ocrErrorBox");
    const statusText = $("ocrStatusText");
    const percentText = $("ocrPercentText");
    const fill = $("ocrProgressFill");

    errorBox.hidden = true;
    progressBox.hidden = false;
    statusText.textContent = "Preparing OCR reader…";
    percentText.textContent = "0%";
    fill.style.width = "0%";

    if (!window.Tesseract) {
      progressBox.hidden = true;
      errorBox.hidden = false;
      errorBox.textContent =
        "OCR library could not load (you may be offline). Please paste your text below or tap 'Try Demo Text'.";
      return;
    }

    try {
      const result = await window.Tesseract.recognize(file, "eng", {
        logger: (m) => {
          if (m.status) {
            statusText.textContent = m.status.charAt(0).toUpperCase() + m.status.slice(1) + "…";
          }
          if (typeof m.progress === "number") {
            const pct = Math.round(m.progress * 100);
            percentText.textContent = `${pct}%`;
            fill.style.width = `${pct}%`;
          }
        }
      });

      const extracted = (result && result.data && result.data.text ? result.data.text : "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      progressBox.hidden = true;

      if (!extracted) {
        errorBox.hidden = false;
        errorBox.textContent =
          "No readable English text found in that image. Try a clearer photo, paste text, or use Demo Text.";
        return;
      }

      $("sourceTextInput").value = extracted;
      state.currentText = extracted;
      saveState();
      updateWordCountBadge();
      showToast("Text extracted! Review it below, then click Start Reading Prep.");
    } catch (_) {
      progressBox.hidden = true;
      errorBox.hidden = false;
      errorBox.textContent =
        "Could not read text from this image. Please paste your text below or tap 'Try Demo Text'.";
    }
  }

  // ==================== STEP 2: WARM-UP ====================
  function renderSyllablesInto(container, syllables) {
    container.innerHTML = "";
    syllables.forEach((syl, idx) => {
      if (idx > 0) {
        const sep = document.createElement("span");
        sep.className = "syl-sep";
        sep.setAttribute("aria-hidden", "true");
        sep.textContent = "·";
        container.appendChild(sep);
      }
      const pill = document.createElement("span");
      pill.className = `syl-pill syl-c${idx % 5}`;
      pill.textContent = syl;
      container.appendChild(pill);
    });
  }

  function renderHighlightedPassage(text, flaggedWords) {
    const flaggedSet = new Set(flaggedWords.map((w) => w.word));
    const container = $("highlightedPassagePreview");
    container.innerHTML = "";

    const parts = text.split(/([A-Za-z]+)/);
    parts.forEach((part) => {
      if (/^[A-Za-z]+$/.test(part)) {
        const norm = D.normalizeWord(part);
        if (flaggedSet.has(norm)) {
          const mark = document.createElement("mark");
          mark.className = "preview-flag";
          mark.textContent = part;
          container.appendChild(mark);
          return;
        }
      }
      container.appendChild(document.createTextNode(part));
    });
  }

  function prepareWarmupView() {
    const text = getActiveText();
    warmupWords = D.analyzeTextForWarmup(text, state.profile);
    warmupIndex = 0;
    warmupTrickyCount = 0;

    $("trickyCountNum").textContent = String(warmupWords.length);
    $("warmupProfileBadge").textContent = state.profile.demoMode
      ? "Demo Struggle Profile Active"
      : state.profile.totalTaps > 0
      ? "Personalized to Your Profile"
      : "Smart Word Scan";

    renderHighlightedPassage(text, warmupWords);

    if (warmupWords.length === 0) {
      $("warmupCarouselCard").hidden = true;
      $("warmupCompleteCard").hidden = false;
      $("warmupCompleteSummary").textContent =
        "No tricky words flagged in this passage! You can jump straight into reading.";
      return;
    }

    $("warmupCarouselCard").hidden = false;
    $("warmupCompleteCard").hidden = true;
    renderWarmupCard();
  }

  function renderWarmupCard() {
    const item = warmupWords[warmupIndex];
    if (!item) {
      finishWarmup();
      return;
    }

    const info = D.getWordInfo(item.word, state.customCache);
    $("carouselCounter").textContent = `Word ${warmupIndex + 1} of ${warmupWords.length}`;

    // Dots
    const dotsEl = $("carouselDots");
    dotsEl.innerHTML = "";
    warmupWords.forEach((_, idx) => {
      const dot = document.createElement("span");
      dot.className = "c-dot";
      if (idx < warmupIndex) dot.classList.add("is-done");
      if (idx === warmupIndex) dot.classList.add("is-current");
      dotsEl.appendChild(dot);
    });

    // Reason tags
    const tagsEl = $("warmupReasonTags");
    tagsEl.innerHTML = "";
    (item.reasons.length ? item.reasons : ["Worth previewing"]).forEach((r) => {
      const span = document.createElement("span");
      span.className = "reason-tag";
      span.textContent = r;
      tagsEl.appendChild(span);
    });

    $("warmupWordTitle").textContent = item.word;
    renderSyllablesInto($("warmupSyllables"), info.syllables);
    $("warmupEnglishMeaning").textContent = info.en;
    $("warmupMalayalamMeaning").textContent = info.ml;
    updateVoiceHint();
  }

  function advanceWarmup(markedTricky) {
    const item = warmupWords[warmupIndex];
    if (item && markedTricky) {
      warmupTrickyCount += 1;
      recordWordTap(item.word, { stillTricky: true, autoSave: true });
      showToast(`Saved "${item.word}" — it will appear first next time.`);
    }
    warmupIndex += 1;
    if (warmupIndex >= warmupWords.length) {
      finishWarmup();
    } else {
      renderWarmupCard();
    }
  }

  function finishWarmup() {
    state.profile.completedWarmups = (state.profile.completedWarmups || 0) + 1;
    saveState();
    $("warmupCarouselCard").hidden = true;
    $("warmupCompleteCard").hidden = false;
    $("warmupCompleteSummary").textContent = warmupTrickyCount
      ? `You reviewed ${warmupWords.length} words and flagged ${warmupTrickyCount} to practice again.`
      : `You warmed up on all ${warmupWords.length} words. Now reading will feel much smoother!`;
  }

  // ==================== STEP 3: READ VIEW ====================
  function applyReadingSettings() {
    const s = state.settings;
    document.body.setAttribute("data-theme", s.theme);
    document.body.setAttribute("data-font", s.openDyslexic ? "opendyslexic" : "lexend");
    document.documentElement.style.setProperty("--reader-size", `${s.fontSize}px`);
    document.documentElement.style.setProperty("--reader-line", String(s.lineSpacing));
    document.documentElement.style.setProperty("--reader-letter", `${s.letterSpacing}px`);

    $("dyslexicFontToggle").setAttribute("aria-pressed", String(s.openDyslexic));
    $("fontSizeRange").value = String(s.fontSize);
    $("fontSizeVal").textContent = `${s.fontSize}px`;
    $("lineSpacingRange").value = String(s.lineSpacing);
    $("lineSpacingVal").textContent = String(s.lineSpacing);
    $("letterSpacingRange").value = String(s.letterSpacing);
    $("letterSpacingVal").textContent = `${s.letterSpacing}px`;

    document.querySelectorAll(".theme-dot").forEach((dot) => {
      dot.classList.toggle("is-active", dot.dataset.themeChoice === s.theme);
    });

    $("lineFocusToggle").setAttribute("aria-pressed", String(s.lineFocus));
    $("lineFocusOverlay").hidden = !s.lineFocus;
    if (s.lineFocus) {
      positionLineFocus(lastFocusClientY);
    }

    $("warmupSpeedSelect").value = String(s.speed);
    $("readSpeedSelect").value = String(s.speed);
  }

  let lastFocusClientY = null;
  function positionLineFocus(clientY) {
    const card = $("readerSurfaceCard");
    const overlay = $("lineFocusOverlay");
    if (!card || !overlay || overlay.hidden) return;

    const rect = card.getBoundingClientRect();
    const bandHeight = Math.max(44, state.settings.fontSize * state.settings.lineSpacing * 1.12);
    let relY = clientY != null ? clientY - rect.top : rect.height * 0.35;
    relY = Math.max(bandHeight / 2 + 8, Math.min(rect.height - bandHeight / 2 - 8, relY));

    const topHeight = Math.max(0, relY - bandHeight / 2);
    const bandTop = topHeight;
    const bottomTop = bandTop + bandHeight;
    const bottomHeight = Math.max(0, rect.height - bottomTop);

    $("lineFocusTopMask").style.height = `${topHeight}px`;
    $("lineFocusBand").style.top = `${bandTop}px`;
    $("lineFocusBand").style.height = `${bandHeight}px`;
    $("lineFocusBottomMask").style.top = `${bottomTop}px`;
    $("lineFocusBottomMask").style.height = `${bottomHeight}px`;
  }

  function renderReaderView() {
    const text = getActiveText();
    const flaggedList = D.analyzeTextForWarmup(text, state.profile);
    const flaggedSet = new Set(flaggedList.map((w) => w.word));
    const savedSet = new Set(state.profile.savedWords || []);

    const container = $("readerTextContainer");
    container.innerHTML = "";
    wordCharSpans = [];

    const paragraphs = text.split(/\n+/);
    let charOffset = 0;

    paragraphs.forEach((para, pIdx) => {
      const pEl = document.createElement("p");
      pEl.style.margin = pIdx === 0 ? "0 0 1em 0" : "0 0 1em 0";

      const parts = para.split(/([A-Za-z]+)/);
      parts.forEach((part) => {
        if (/^[A-Za-z]+$/.test(part)) {
          const norm = D.normalizeWord(part);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "word-token";
          btn.textContent = part;
          btn.dataset.word = norm;

          if (savedSet.has(norm)) {
            btn.classList.add("is-saved");
          } else if (flaggedSet.has(norm)) {
            btn.classList.add("is-flagged");
          }

          btn.addEventListener("click", () => openWordSheet(norm, btn));
          pEl.appendChild(btn);

          wordCharSpans.push({
            start: charOffset,
            end: charOffset + part.length,
            el: btn
          });
        } else {
          pEl.appendChild(document.createTextNode(part));
        }
        charOffset += part.length;
      });

      container.appendChild(pEl);
      charOffset += 1; // newline
    });

    applyReadingSettings();
  }

  // ==================== WORD BOTTOM SHEET ====================
  function openWordSheet(word, triggerEl) {
    activeSheetWord = word;
    recordWordTap(word);

    // Refresh token saved/tapped state silently
    const info = D.getWordInfo(word, state.customCache);
    $("sheetWordTitle").textContent = word;
    renderSyllablesInto($("sheetSyllables"), info.syllables);

    const tagsEl = $("sheetPatternTags");
    tagsEl.innerHTML = "";
    if (info.patterns.length) {
      info.patterns.forEach((pKey) => {
        const tag = document.createElement("span");
        tag.className = "reason-tag";
        tag.textContent = D.PATTERN_LABELS[pKey] || pKey;
        tagsEl.appendChild(tag);
      });
    } else {
      const tag = document.createElement("span");
      tag.className = "reason-tag";
      tag.textContent = "Tapped word";
      tagsEl.appendChild(tag);
    }

    $("sheetEnglishMeaning").textContent = info.en;
    $("sheetMalayalamMeaning").textContent = info.ml;

    updateSheetSaveButton();
    $("wordSheetBackdrop").hidden = false;
    $("wordBottomSheet").hidden = false;
    $("closeSheetBtn").focus();

    if (triggerEl && state.settings.lineFocus) {
      const rect = triggerEl.getBoundingClientRect();
      lastFocusClientY = rect.top + rect.height / 2;
      positionLineFocus(lastFocusClientY);
    }
  }

  function updateSheetSaveButton() {
    const btn = $("sheetSaveBtn");
    const isSaved = activeSheetWord && state.profile.savedWords.includes(activeSheetWord);
    btn.textContent = isSaved ? "Saved ✓" : "+ Save to my words";
    btn.disabled = false;
  }

  function closeWordSheet() {
    $("wordSheetBackdrop").hidden = true;
    $("wordBottomSheet").hidden = true;
    activeSheetWord = null;
  }

  // ==================== READ ALOUD ====================
  function clearSpeakingHighlight() {
    document.querySelectorAll(".word-token.is-speaking").forEach((el) => {
      el.classList.remove("is-speaking");
    });
  }

  function stopReadAloud() {
    isReadingAloud = false;
    clearTimeout(fallbackHighlightTimer);
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }
    clearSpeakingHighlight();
    $("readAloudBtn").innerHTML = '<span aria-hidden="true">▶</span> Read Aloud';
    $("stopReadAloudBtn").hidden = true;
  }

  function startReadAloud() {
    if (isReadingAloud) {
      stopReadAloud();
      return;
    }
    const text = getActiveText();
    if (!text.trim()) return;

    if (!("speechSynthesis" in window)) {
      showToast("Read Aloud audio is not supported in this browser.");
      return;
    }

    stopReadAloud();
    isReadingAloud = true;
    $("readAloudBtn").innerHTML = '<span aria-hidden="true">⏸</span> Reading…';
    $("stopReadAloudBtn").hidden = false;

    const rate = parseFloat($("readSpeedSelect").value) || 0.85;
    const utter = new SpeechSynthesisUtterance(text);
    const voice = pickEnglishVoice();
    if (voice) {
      utter.voice = voice;
      utter.lang = voice.lang;
    } else {
      utter.lang = "en-IN";
    }
    utter.rate = rate;

    let boundarySeen = false;
    utter.onboundary = (event) => {
      if (event.name && event.name !== "word") return;
      boundarySeen = true;
      clearTimeout(fallbackHighlightTimer);
      const idx = event.charIndex;
      const match = wordCharSpans.find((span) => idx >= span.start && idx <= span.end);
      if (match) {
        clearSpeakingHighlight();
        match.el.classList.add("is-speaking");
        match.el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    };

    utter.onend = () => stopReadAloud();
    utter.onerror = () => stopReadAloud();

    // Fallback highlighter if browser voice doesn't emit boundary events
    let simIdx = 0;
    function stepFallback() {
      if (!isReadingAloud || boundarySeen || simIdx >= wordCharSpans.length) return;
      clearSpeakingHighlight();
      const span = wordCharSpans[simIdx];
      span.el.classList.add("is-speaking");
      const wordLen = span.end - span.start;
      const ms = Math.max(220, (wordLen * 55 + 140) / rate);
      simIdx += 1;
      fallbackHighlightTimer = setTimeout(stepFallback, ms);
    }

    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
    fallbackHighlightTimer = setTimeout(stepFallback, 350);
  }

  // ==================== STEP 4: MY PATTERNS ====================
  function setPracticeTab(tabName) {
    const isPatterns = tabName === "patterns";
    $("tabPatterns").classList.toggle("is-active", isPatterns);
    $("tabPatterns").setAttribute("aria-selected", String(isPatterns));
    $("tabGame").classList.toggle("is-active", !isPatterns);
    $("tabGame").setAttribute("aria-selected", String(!isPatterns));

    $("panelPatterns").hidden = !isPatterns;
    $("panelGame").hidden = isPatterns;

    if (isPatterns) {
      renderPatternsView();
    } else {
      syncDifficultyButtons();
      if (!gameCards.length) {
        startRecallGame();
      }
    }
  }

  function buildInsightSentence(sortedPatterns) {
    if (!sortedPatterns.length || sortedPatterns[0].count === 0) {
      return "Tap words while reading or mark 'Still tricky' during Warm-up to discover your personal reading patterns.";
    }
    const top = sortedPatterns[0];
    if (top.key === "longSyllables") {
      return "You struggle most with long words with 4+ syllables. We will warm these up first.";
    }
    if (top.key === "longWords") {
      return "You pause most often on long words (9+ letters). We'll break them into coloured syllables before you start.";
    }
    if (top.key === "bdpq") {
      return "You notice mirror letters (b/d/p/q) most often. DyScom will highlight and pre-teach these words early.";
    }
    if (top.key === "mwnu") {
      return "You tap words with m/w and n/u pairs most often. Warm-up will slow down and focus on those shapes.";
    }
    return "You pause most on silent and special blends (ph, gh, tion). Listen + Malayalam cues will warm them up first.";
  }

  function renderPatternsView() {
    const saved = state.profile.savedWords || [];
    const wordsMap = state.profile.words || {};

    let masteredCount = 0;
    let trickyCount = 0;
    saved.forEach((w) => {
      const entry = wordsMap[w];
      if (entry && entry.masteryCount >= 3 && !entry.stillTricky) masteredCount += 1;
      if (entry && entry.stillTricky) trickyCount += 1;
    });

    $("statSavedCount").textContent = String(saved.length);
    $("statMasteredCount").textContent = String(masteredCount);
    $("statTrickyCount").textContent = String(trickyCount);
    $("statTapCount").textContent = String(state.profile.totalTaps || 0);

    const counts = state.profile.patternCounts || {};
    const patternRows = Object.keys(D.PATTERN_LABELS)
      .map((key) => ({
        key,
        label: D.PATTERN_LABELS[key],
        count: counts[key] || 0
      }))
      .sort((a, b) => b.count - a.count);

    $("patternInsightSentence").textContent = buildInsightSentence(patternRows);

    const maxCount = Math.max(1, patternRows[0] ? patternRows[0].count : 1);
    const chartEl = $("patternsBarChart");
    chartEl.innerHTML = "";
    patternRows.forEach((row) => {
      const pct = row.count === 0 ? 0 : Math.max(8, Math.round((row.count / maxCount) * 100));
      const wrap = document.createElement("div");
      wrap.className = "bar-row";
      wrap.innerHTML = `
        <div class="bar-row-head">
          <span>${row.label}</span>
          <span>${row.count} tap${row.count === 1 ? "" : "s"}</span>
        </div>
        <div class="bar-track" role="progressbar" aria-valuenow="${row.count}" aria-valuemin="0" aria-valuemax="${maxCount}" aria-label="${row.label}">
          <div class="bar-fill" style="width: ${pct}%"></div>
        </div>
      `;
      chartEl.appendChild(wrap);
    });

    // Saved words list
    const listEl = $("savedWordsList");
    listEl.innerHTML = "";
    if (!saved.length) {
      listEl.innerHTML =
        '<p class="section-hint">No saved words yet. Tap any word in Read view and choose "Save to my words".</p>';
      return;
    }

    // Show newest / tricky first
    const ordered = saved.slice().reverse();
    ordered.forEach((w) => {
      const entry = wordsMap[w] || { masteryCount: 0, stillTricky: false };
      const info = D.getWordInfo(w, state.customCache);
      const mastery = Math.min(3, entry.masteryCount || 0);
      const isMastered = mastery >= 3 && !entry.stillTricky;

      const row = document.createElement("div");
      row.className = "saved-word-item";

      const meta = document.createElement("div");
      meta.className = "saved-word-meta";

      const nameDiv = document.createElement("div");
      nameDiv.className = "saved-word-name";
      const wordStrong = document.createElement("span");
      wordStrong.textContent = w;
      nameDiv.appendChild(wordStrong);

      const badge = document.createElement("span");
      badge.className = "mastery-badge" + (isMastered ? " is-mastered" : "");
      badge.textContent = isMastered ? "Mastered ★" : `${mastery}/3 recall`;
      nameDiv.appendChild(badge);

      if (entry.stillTricky) {
        const trickyPill = document.createElement("span");
        trickyPill.className = "pill pill-warm";
        trickyPill.textContent = "Still tricky";
        nameDiv.appendChild(trickyPill);
      }

      const subDiv = document.createElement("div");
      subDiv.className = "saved-word-sub ml-text";
      subDiv.textContent = `${info.syllables.join(" · ")} — ${info.ml}`;

      meta.appendChild(nameDiv);
      meta.appendChild(subDiv);

      const listenBtn = document.createElement("button");
      listenBtn.type = "button";
      listenBtn.className = "btn btn-outline btn-sm";
      listenBtn.setAttribute("aria-label", `Listen to ${w}`);
      listenBtn.textContent = "🔊";
      listenBtn.addEventListener("click", () => speakText(w, state.settings.speed));

      row.appendChild(meta);
      row.appendChild(listenBtn);
      listEl.appendChild(row);
    });
  }

  // ==================== STEP 4: RECALL GAME ====================
  function getPairCountForDifficulty(diff) {
    if (diff === "hard") return 8;
    if (diff === "medium") return 5;
    return 3;
  }

  function syncDifficultyButtons() {
    const savedCount = (state.profile.savedWords || []).length;
    document.querySelectorAll(".diff-pill").forEach((btn) => {
      const diff = btn.dataset.difficulty;
      const needed = diff === "easy" ? 2 : getPairCountForDifficulty(diff);
      btn.disabled = savedCount < needed;
      btn.title = savedCount < needed ? `Save ${needed}+ words to unlock` : "";
      if (diff === "easy") {
        btn.textContent = savedCount === 2 ? "Easy (2 pairs)" : "Easy (3 pairs)";
      }
      btn.classList.toggle("is-active", diff === gameDifficulty);
    });

    const currentNeeded = gameDifficulty === "easy" ? 2 : getPairCountForDifficulty(gameDifficulty);
    if (savedCount < currentNeeded) {
      gameDifficulty = "easy";
      document.querySelectorAll(".diff-pill").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.difficulty === "easy");
      });
    }
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function startRecallGame() {
    syncDifficultyButtons();
    const saved = (state.profile.savedWords || []).slice();
    const board = $("gameBoard");
    const emptyState = $("gameEmptyState");
    const resultCard = $("gameResultCard");

    resultCard.hidden = true;
    selectedCardIndex = null;
    matchedWordsSet = new Set();
    mismatchCount = 0;
    wordsWithMistake = new Set();
    newlyMasteredInGame = [];
    gameLocked = false;

    if (saved.length < 2) {
      emptyState.hidden = false;
      board.innerHTML = "";
      $("gameProgressText").textContent = `Need 2+ saved words (${saved.length}/2 saved)`;
      $("gameFeedbackText").textContent = "Save at least 2 words in Read view first.";
      return;
    }

    emptyState.hidden = true;

    // Prioritize stillTricky and non-mastered words first
    const prioritized = saved.sort((a, b) => {
      const ea = state.profile.words[a] || {};
      const eb = state.profile.words[b] || {};
      if (Boolean(ea.stillTricky) !== Boolean(eb.stillTricky)) return ea.stillTricky ? -1 : 1;
      const ma = ea.masteryCount || 0;
      const mb = eb.masteryCount || 0;
      return ma - mb;
    });

    const pairCount = Math.min(getPairCountForDifficulty(gameDifficulty), prioritized.length);
    const chosenWords = prioritized.slice(0, pairCount);

    const cards = [];
    chosenWords.forEach((word) => {
      const info = D.getWordInfo(word, state.customCache);
      cards.push({
        id: `w-${word}`,
        word,
        kind: "word",
        label: word,
        sub: info.syllables.join(" · ")
      });
      cards.push({
        id: `m-${word}`,
        word,
        kind: "meaning",
        label: info.ml,
        sub: info.en
      });
    });

    gameCards = shuffleArray(cards);
    $("gameProgressText").textContent = `0 / ${pairCount} pairs matched`;
    $("gameFeedbackText").textContent = "Pick a word card, then match its Malayalam & English meaning.";
    renderGameBoard();
  }

  function renderGameBoard() {
    const board = $("gameBoard");
    board.innerHTML = "";

    gameCards.forEach((card, idx) => {
      const isMatched = matchedWordsSet.has(card.word);
      const isSelected = selectedCardIndex === idx;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "game-card";
      if (isMatched) btn.classList.add("is-matched");
      if (isSelected) btn.classList.add("is-selected");
      btn.disabled = isMatched;
      btn.dataset.idx = String(idx);

      const typeTag = document.createElement("span");
      typeTag.className = "game-card-type";
      typeTag.textContent = card.kind === "word" ? "Word" : "Meaning";

      const main = document.createElement("span");
      main.className = card.kind === "word" ? "game-card-word" : "game-card-meaning ml-text";
      main.textContent = card.label;

      const sub = document.createElement("span");
      sub.className = "saved-word-sub";
      sub.textContent = card.sub;

      btn.appendChild(typeTag);
      btn.appendChild(main);
      btn.appendChild(sub);

      btn.addEventListener("click", () => handleGameCardClick(idx));
      board.appendChild(btn);
    });
  }

  function handleGameCardClick(idx) {
    if (gameLocked) return;
    const card = gameCards[idx];
    if (!card || matchedWordsSet.has(card.word)) return;

    if (card.kind === "word") {
      speakText(card.word, state.settings.speed);
    }

    if (selectedCardIndex === null) {
      selectedCardIndex = idx;
      $("gameFeedbackText").textContent = `Selected "${card.kind === "word" ? card.word : "meaning"}". Now pick its match!`;
      renderGameBoard();
      return;
    }

    if (selectedCardIndex === idx) {
      selectedCardIndex = null;
      renderGameBoard();
      return;
    }

    const first = gameCards[selectedCardIndex];
    const second = card;

    // Require one word + one meaning (or switch selection if same kind)
    if (first.kind === second.kind) {
      selectedCardIndex = idx;
      $("gameFeedbackText").textContent = "Now pick a matching card from the other group.";
      renderGameBoard();
      return;
    }

    if (first.word === second.word) {
      // Match!
      matchedWordsSet.add(first.word);
      const entry = ensureWordEntry(first.word);
      if (!wordsWithMistake.has(first.word)) {
        entry.masteryCount = Math.min(3, (entry.masteryCount || 0) + 1);
      } else {
        entry.masteryCount = Math.min(3, (entry.masteryCount || 0) + 1);
      }
      if (entry.masteryCount >= 3) {
        entry.stillTricky = false;
        if (!newlyMasteredInGame.includes(first.word)) {
          newlyMasteredInGame.push(first.word);
        }
      }
      saveState();

      selectedCardIndex = null;
      const totalPairs = gameCards.length / 2;
      $("gameProgressText").textContent = `${matchedWordsSet.size} / ${totalPairs} pairs matched`;
      $("gameFeedbackText").textContent = `Great match! "${first.word}" connected cleanly.`;
      renderGameBoard();

      if (matchedWordsSet.size === totalPairs) {
        finishRecallGame(totalPairs);
      }
    } else {
      // Calm gentle retry
      mismatchCount += 1;
      wordsWithMistake.add(first.word);
      wordsWithMistake.add(second.word);
      gameLocked = true;

      const btnA = document.querySelector(`.game-card[data-idx="${selectedCardIndex}"]`);
      const btnB = document.querySelector(`.game-card[data-idx="${idx}"]`);
      if (btnA) btnA.classList.add("is-gentle-retry");
      if (btnB) btnB.classList.add("is-gentle-retry");

      $("gameFeedbackText").textContent = "Almost! Take your time and try another pair.";
      setTimeout(() => {
        selectedCardIndex = null;
        gameLocked = false;
        renderGameBoard();
      }, 650);
    }
  }

  function finishRecallGame(totalPairs) {
    state.profile.gamesPlayed = (state.profile.gamesPlayed || 0) + 1;
    saveState();

    const stars = mismatchCount <= 1 ? 3 : mismatchCount <= 4 ? 2 : 1;
    $("gameStarsDisplay").textContent = "⭐".repeat(stars);
    $("gameResultTitle").textContent =
      stars === 3 ? "Brilliant recall!" : "Well done! Every round makes reading easier.";
    $("gameResultSub").textContent = `You matched all ${totalPairs} pairs from your personal word list.`;

    const masteredBox = $("newlyMasteredBox");
    if (newlyMasteredInGame.length) {
      masteredBox.hidden = false;
      masteredBox.textContent = `Mastered (3/3): ${newlyMasteredInGame.join(", ")}`;
    } else {
      masteredBox.hidden = true;
    }

    $("gameResultCard").hidden = false;
    renderPatternsView();
  }

  // ==================== DEMO MODE & RESET ====================
  function syncDemoModeToggle() {
    $("demoModeToggle").setAttribute("aria-checked", String(Boolean(state.profile.demoMode)));
  }

  function toggleDemoMode() {
    const nextDemo = !state.profile.demoMode;
    if (nextDemo) {
      state.profile = D.createDemoProfileSeed();
      if (!getActiveText().trim()) {
        state.currentText = D.DEMO_TEXT;
        $("sourceTextInput").value = D.DEMO_TEXT;
        updateWordCountBadge();
      }
      showToast("Demo Mode ON — 12 saved words & struggle profile loaded.");
    } else {
      state.profile = D.createEmptyProfile();
      showToast("Demo Mode OFF — switched to a fresh profile.");
    }
    saveState();
    syncDemoModeToggle();

    if (currentStep === "warmup") prepareWarmupView();
    if (currentStep === "read") renderReaderView();
    if (currentStep === "practice") {
      renderPatternsView();
      startRecallGame();
    }
  }

  function resetAllData() {
    stopReadAloud();
    closeWordSheet();
    state = {
      profile: D.createEmptyProfile(),
      currentText: "",
      settings: Object.assign({}, DEFAULT_SETTINGS),
      customCache: {}
    };
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (_) {}

    $("sourceTextInput").value = "";
    updateWordCountBadge();
    syncDemoModeToggle();
    applyReadingSettings();
    setStep("scan");
    showToast("Your reading data has been reset.");
  }

  // ==================== EVENT WIRING ====================
  function init() {
    if (state.currentText) {
      $("sourceTextInput").value = state.currentText;
    }
    updateWordCountBadge();
    syncDemoModeToggle();
    applyReadingSettings();

    if ("speechSynthesis" in window) {
      window.speechSynthesis.onvoiceschanged = updateVoiceHint;
    }

    // Header & Stepper
    $("brandHomeBtn").addEventListener("click", () => setStep("scan"));
    $("demoModeToggle").addEventListener("click", toggleDemoMode);
    $("resetDataBtn").addEventListener("click", resetAllData);

    document.querySelectorAll(".step-btn").forEach((btn) => {
      btn.addEventListener("click", () => setStep(btn.dataset.step));
    });

    // Step 1: Scan
    $("tryDemoTextBtn").addEventListener("click", () => {
      $("sourceTextInput").value = D.DEMO_TEXT;
      state.currentText = D.DEMO_TEXT;
      saveState();
      updateWordCountBadge();
      showToast("Class 10 science demo passage loaded.");
    });

    $("sourceTextInput").addEventListener("input", () => {
      state.currentText = $("sourceTextInput").value;
      saveState();
      updateWordCountBadge();
    });

    $("ocrFileInput").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleOcrUpload(file);
    });

    $("uploadTileLabel").addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        $("ocrFileInput").click();
      }
    });

    $("startPrepBtn").addEventListener("click", () => {
      const text = $("sourceTextInput").value.trim();
      if (!text) {
        showToast("Please paste text, upload a photo, or click 'Try Demo Text'.");
        $("sourceTextInput").focus();
        return;
      }
      state.currentText = text;
      saveState();
      setStep("warmup");
    });

    $("quickPatternsBtn").addEventListener("click", () => {
      setStep("practice");
      setPracticeTab("patterns");
    });

    // Step 2: Warm-up
    $("skipToReadBtn").addEventListener("click", () => setStep("read"));
    $("warmupListenBtn").addEventListener("click", () => {
      const item = warmupWords[warmupIndex];
      if (item) speakText(item.word, parseFloat($("warmupSpeedSelect").value));
    });
    $("warmupSpeedSelect").addEventListener("change", (e) => {
      state.settings.speed = parseFloat(e.target.value);
      saveState();
    });
    $("warmupGotItBtn").addEventListener("click", () => advanceWarmup(false));
    $("warmupStillTrickyBtn").addEventListener("click", () => advanceWarmup(true));
    $("goToReadBtn").addEventListener("click", () => setStep("read"));
    $("redoWarmupBtn").addEventListener("click", () => prepareWarmupView());

    // Step 3: Read
    $("readAloudBtn").addEventListener("click", startReadAloud);
    $("stopReadAloudBtn").addEventListener("click", stopReadAloud);
    $("readSpeedSelect").addEventListener("change", (e) => {
      state.settings.speed = parseFloat(e.target.value);
      saveState();
    });

    $("dyslexicFontToggle").addEventListener("click", () => {
      state.settings.openDyslexic = !state.settings.openDyslexic;
      saveState();
      applyReadingSettings();
    });

    $("fontSizeRange").addEventListener("input", (e) => {
      state.settings.fontSize = Number(e.target.value);
      saveState();
      applyReadingSettings();
    });

    $("lineSpacingRange").addEventListener("input", (e) => {
      state.settings.lineSpacing = Number(e.target.value);
      saveState();
      applyReadingSettings();
    });

    $("letterSpacingRange").addEventListener("input", (e) => {
      state.settings.letterSpacing = Number(e.target.value);
      saveState();
      applyReadingSettings();
    });

    document.querySelectorAll(".theme-dot").forEach((dot) => {
      dot.addEventListener("click", () => {
        state.settings.theme = dot.dataset.themeChoice;
        saveState();
        applyReadingSettings();
      });
    });

    $("lineFocusToggle").addEventListener("click", () => {
      state.settings.lineFocus = !state.settings.lineFocus;
      saveState();
      applyReadingSettings();
    });

    const surface = $("readerSurfaceCard");
    surface.addEventListener("mousemove", (e) => {
      if (state.settings.lineFocus) {
        lastFocusClientY = e.clientY;
        positionLineFocus(e.clientY);
      }
    });
    surface.addEventListener(
      "touchmove",
      (e) => {
        if (state.settings.lineFocus && e.touches[0]) {
          lastFocusClientY = e.touches[0].clientY;
          positionLineFocus(lastFocusClientY);
        }
      },
      { passive: true }
    );
    $("readerTextContainer").addEventListener("keydown", (e) => {
      if (!state.settings.lineFocus) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const rect = surface.getBoundingClientRect();
        const current = lastFocusClientY ?? rect.top + rect.height * 0.3;
        lastFocusClientY = current + (e.key === "ArrowDown" ? 36 : -36);
        positionLineFocus(lastFocusClientY);
      }
    });

    $("backToWarmupBtn").addEventListener("click", () => setStep("warmup"));
    $("goToPracticeBtn").addEventListener("click", () => {
      setStep("practice");
      setPracticeTab("patterns");
    });

    // Bottom Sheet
    $("closeSheetBtn").addEventListener("click", closeWordSheet);
    $("wordSheetBackdrop").addEventListener("click", closeWordSheet);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !$("wordBottomSheet").hidden) {
        closeWordSheet();
      }
    });
    $("sheetListenBtn").addEventListener("click", () => {
      if (activeSheetWord) speakText(activeSheetWord, state.settings.speed);
    });
    $("sheetSaveBtn").addEventListener("click", () => {
      if (!activeSheetWord) return;
      const added = saveWordToProfile(activeSheetWord);
      updateSheetSaveButton();
      // Highlight saved word in reader
      document.querySelectorAll(`.word-token[data-word="${activeSheetWord}"]`).forEach((btn) => {
        btn.classList.remove("is-flagged");
        btn.classList.add("is-saved");
      });
      showToast(added ? `"${activeSheetWord}" saved to your words!` : `"${activeSheetWord}" is already saved.`);
    });

    // Step 4: Practice + My Patterns
    $("tabPatterns").addEventListener("click", () => setPracticeTab("patterns"));
    $("tabGame").addEventListener("click", () => setPracticeTab("game"));
    $("startRecallFromPatternsBtn").addEventListener("click", () => {
      setPracticeTab("game");
      startRecallGame();
    });

    document.querySelectorAll(".diff-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        gameDifficulty = btn.dataset.difficulty;
        startRecallGame();
      });
    });

    $("newGameBtn").addEventListener("click", startRecallGame);
    $("playAgainBtn").addEventListener("click", startRecallGame);
    $("viewPatternsAfterGameBtn").addEventListener("click", () => setPracticeTab("patterns"));
    $("gameGoToReadBtn").addEventListener("click", () => setStep("read"));
  }

  document.addEventListener("DOMContentLoaded", init);
})();
