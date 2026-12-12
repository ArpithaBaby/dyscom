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

  // OCR & Pronunciation state
  let lastUploadedOcrFile = null;
  let lastOcrPreviewUrl = null;
  let ocrJobCounter = 0;
  let activeRecognition = null;
  let activePronResetFn = null;
  let activeMediaRecorder = null;
  let activeMediaStream = null;
  let activeVoicePlaybackUrl = null;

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

    stopPronunciationCheck();
    if (currentStep === "read" && stepName !== "read") {
      stopReadAloud();
    }
    if (stepName !== "read") {
      setAidsPanel(false);
    }

    currentStep = stepName;
    const steps = ["scan", "warmup", "read", "practice"];
    const activeIdx = steps.indexOf(stepName);
    document.body.classList.toggle("is-step-read", stepName === "read");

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

  // ==================== FRIENDLY UI v2 HELPERS ====================
  // Single-focus home: the editor only appears after the student picks an action.
  function revealScanEditor(options) {
    const editor = $("scanEditor");
    if (!editor) return;
    const wasHidden = editor.hidden;
    editor.hidden = false;
    if (wasHidden) {
      editor.classList.add("is-just-opened");
      setTimeout(() => editor.classList.remove("is-just-opened"), 400);
      if (!options || options.scroll !== false) {
        editor.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
    if (options && options.focusText) {
      const ta = $("sourceTextInput");
      if (ta) ta.focus({ preventScroll: true });
    }
  }

  function setAidsPanel(open) {
    const panel = $("aidsPanel");
    if (!panel) return;
    panel.hidden = !open;
    document.body.classList.toggle("is-aids-open", open);
    document.querySelectorAll("[data-aids-toggle]").forEach((btn) => {
      btn.setAttribute("aria-expanded", String(open));
    });
    if (open && currentStep === "read") {
      // Keep the line-focus band aligned if the panel changed layout
      positionLineFocus(lastFocusClientY);
    }
  }

  function speakVoiceInstructions(btn) {
    const targetId = btn.getAttribute("data-voice-target");
    const target = targetId ? $(targetId) : null;
    if (!target) return;
    speakText(target.textContent.replace(/\s+/g, " ").trim(), 0.85);
    btn.classList.add("is-speaking");
    setTimeout(() => btn.classList.remove("is-speaking"), 2200);
  }

  // ==================== STEP 1: SCAN & OCR ====================
  function updateWordCountBadge() {
    const text = $("sourceTextInput").value.trim();
    const count = text ? text.split(/\s+/).length : 0;
    $("wordCountBadge").textContent = `${count} word${count === 1 ? "" : "s"}`;
  }

  function cleanOcrText(raw) {
    let text = String(raw || "")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/([A-Za-z])-\s*[\r\n]+\s*([A-Za-z])/g, "$1$2")
      .replace(/[|~_`^§©®™]/g, " ")
      .replace(/\r\n/g, "\n");

    // Fix obvious digit-inside-letter OCR confusions (e.g. ch1orophyll, ph0to)
    text = text
      .replace(/([a-z])0([a-z])/g, "$1o$2")
      .replace(/([a-z])1([a-z])/g, "$1l$2")
      .replace(/\b0([a-z]{2,})/g, "o$1");

    // Remove stray lines with no real letters (e.g. page numbers or border artifacts)
    const lines = text
      .split("\n")
      .map((l) => l.replace(/[ \t]{2,}/g, " ").trim())
      .filter((l) => l === "" || /[A-Za-z]{2,}/.test(l));

    return lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/([^\n])\n([^\n])/g, "$1 $2")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
  }

  function countValidWords(text) {
    const words = String(text || "").match(/\b[A-Za-z]{2,}\b/g) || [];
    return words.length;
  }

  function preprocessImageForOcr(file, strongAdaptive) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const origW = img.naturalWidth || img.width;
          const origH = img.naturalHeight || img.height;
          if (!origW || !origH) {
            URL.revokeObjectURL(url);
            reject(new Error("Empty image"));
            return;
          }

          let scale = 1;
          if (origW < 1200) {
            scale = Math.min(2.6, 1600 / origW);
          } else if (origW > 2000) {
            scale = 1800 / origW;
          }

          const targetW = Math.round(origW * scale);
          const targetH = Math.round(origH * scale);
          const pad = 28;
          const W = targetW + pad * 2;
          const H = targetH + pad * 2;

          const canvas = document.createElement("canvas");
          canvas.width = W;
          canvas.height = H;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });

          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, W, H);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(img, pad, pad, targetW, targetH);

          const imgData = ctx.getImageData(0, 0, W, H);
          const d = imgData.data;
          const total = W * H;
          const gray = new Uint8Array(total);

          for (let i = 0, j = 0; j < total; i += 4, j++) {
            gray[j] = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
          }

          // Sample center region only so dark desks/borders never trigger dark-mode inversion
          let centerDark = 0;
          let centerCount = 0;
          const x0 = Math.floor(W * 0.2);
          const x1 = Math.floor(W * 0.8);
          const y0 = Math.floor(H * 0.2);
          const y1 = Math.floor(H * 0.8);
          for (let y = y0; y < y1; y += 2) {
            for (let x = x0; x < x1; x += 2) {
              centerCount += 1;
              if (gray[y * W + x] < 95) centerDark += 1;
            }
          }
          const isDarkMode = centerCount > 0 && centerDark / centerCount > 0.72;
          if (isDarkMode) {
            for (let j = 0; j < total; j++) {
              gray[j] = 255 - gray[j];
            }
          }

          // Mild 3x3 unsharp pass to crisp up soft camera text
          const sharp = new Uint8Array(total);
          for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
              const idx = y * W + x;
              if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
                sharp[idx] = gray[idx];
                continue;
              }
              const val =
                5 * gray[idx] -
                gray[idx - 1] -
                gray[idx + 1] -
                gray[idx - W] -
                gray[idx + W];
              sharp[idx] = val < 0 ? 0 : val > 255 ? 255 : val;
            }
          }

          // Build 2D integral image for fast O(1) local shadow/lighting removal
          const stride = W + 1;
          const integral = new Float64Array((W + 1) * (H + 1));
          for (let y = 1; y <= H; y++) {
            let rowSum = 0;
            const rowOff = y * stride;
            const prevOff = (y - 1) * stride;
            const gOff = (y - 1) * W;
            for (let x = 1; x <= W; x++) {
              rowSum += sharp[gOff + (x - 1)];
              integral[rowOff + x] = integral[prevOff + x] + rowSum;
            }
          }

          const radius = Math.max(18, Math.min(48, Math.round(W / 36)));
          for (let y = 0; y < H; y++) {
            const top = Math.max(0, y - radius);
            const bot = Math.min(H - 1, y + radius);
            for (let x = 0; x < W; x++) {
              const left = Math.max(0, x - radius);
              const right = Math.min(W - 1, x + radius);
              const area = (right - left + 1) * (bot - top + 1);
              const sum =
                integral[(bot + 1) * stride + (right + 1)] -
                integral[top * stride + (right + 1)] -
                integral[(bot + 1) * stride + left] +
                integral[top * stride + left];
              const localMean = sum / area;
              const px = sharp[y * W + x];

              let out;
              if (strongAdaptive) {
                // Bradley adaptive threshold for shadowy/uneven phone photos
                out = px < localMean * 0.87 ? 15 : 255;
              } else {
                // Smooth local background normalization (keeps anti-aliasing for screenshots & clean photos)
                if (localMean < 25) {
                  out = px;
                } else {
                  const ratio = px / localMean;
                  if (ratio >= 0.96) {
                    out = 255;
                  } else {
                    out = Math.max(0, Math.min(255, Math.round((ratio - 0.35) * 390)));
                  }
                }
              }

              const di = (y * W + x) * 4;
              d[di] = out;
              d[di + 1] = out;
              d[di + 2] = out;
              d[di + 3] = 255;
            }
          }

          ctx.putImageData(imgData, 0, 0);
          URL.revokeObjectURL(url);
          canvas.toBlob(
            (blob) => {
              if (blob) resolve(blob);
              else resolve(file);
            },
            "image/png"
          );
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Image decode failed"));
      };
      img.src = url;
    });
  }

  async function runTesseract(imageSource, onProgress) {
    if (typeof window.Tesseract.createWorker === "function") {
      const worker = await window.Tesseract.createWorker("eng", 1, {
        logger: onProgress
      });
      try {
        const res = await worker.recognize(imageSource);
        return res;
      } finally {
        await worker.terminate();
      }
    }
    return window.Tesseract.recognize(imageSource, "eng", { logger: onProgress });
  }

  async function handleOcrUpload(file, strongContrast) {
    if (!file) return;
    const jobId = ++ocrJobCounter;
    lastUploadedOcrFile = file;

    const previewRow = $("ocrPreviewRow");
    const previewImg = $("ocrPreviewImg");
    const previewName = $("ocrPreviewName");
    const previewHint = $("ocrPreviewHint");
    const progressBox = $("ocrProgressBox");
    const errorBox = $("ocrErrorBox");
    const statusText = $("ocrStatusText");
    const percentText = $("ocrPercentText");
    const fill = $("ocrProgressFill");

    if (lastOcrPreviewUrl) {
      URL.revokeObjectURL(lastOcrPreviewUrl);
    }
    lastOcrPreviewUrl = URL.createObjectURL(file);
    previewImg.src = lastOcrPreviewUrl;
    previewName.textContent = file.name || "Uploaded image";
    previewHint.textContent = strongContrast
      ? "Shadow-removal B&W scan applied"
      : "Local lighting & sharpness enhanced";
    previewRow.hidden = false;

    errorBox.hidden = true;
    progressBox.hidden = false;
    statusText.textContent = "Removing shadows & sharpening text…";
    percentText.textContent = "5%";
    fill.style.width = "5%";

    if (!window.Tesseract) {
      progressBox.hidden = true;
      errorBox.hidden = false;
      errorBox.textContent =
        "OCR library could not load (you may be offline). Please paste your text below or tap 'Try Demo Text'.";
      return;
    }

    try {
      const onProgress = (m) => {
        if (jobId !== ocrJobCounter) return;
        if (m && m.status) {
          statusText.textContent = m.status.charAt(0).toUpperCase() + m.status.slice(1) + "…";
        }
        if (m && typeof m.progress === "number") {
          const pct = Math.max(8, Math.round(m.progress * 100));
          percentText.textContent = `${pct}%`;
          fill.style.width = `${pct}%`;
        }
      };

      let blobA = file;
      try {
        blobA = await preprocessImageForOcr(file, Boolean(strongContrast));
      } catch (_) {
        blobA = file;
      }
      if (jobId !== ocrJobCounter) return;

      const resA = await runTesseract(blobA, onProgress);
      if (jobId !== ocrJobCounter) return;

      let bestText = cleanOcrText(resA && resA.data ? resA.data.text : "");
      let bestConf = resA && resA.data && typeof resA.data.confidence === "number" ? resA.data.confidence : 0;

      // Auto-retry with Bradley adaptive B&W if initial pass had low confidence or few words
      if (!strongContrast && (bestConf < 68 || countValidWords(bestText) < 4)) {
        statusText.textContent = "Refining scan for uneven lighting…";
        try {
          const blobB = await preprocessImageForOcr(file, true);
          if (jobId !== ocrJobCounter) return;
          const resB = await runTesseract(blobB, onProgress);
          if (jobId !== ocrJobCounter) return;
          const textB = cleanOcrText(resB && resB.data ? resB.data.text : "");
          const confB = resB && resB.data && typeof resB.data.confidence === "number" ? resB.data.confidence : 0;
          if (countValidWords(textB) > countValidWords(bestText) || (countValidWords(textB) >= countValidWords(bestText) && confB > bestConf)) {
            bestText = textB;
            bestConf = confB;
            previewHint.textContent = "Auto-refined with shadow removal";
          }
        } catch (_) {}
      }

      progressBox.hidden = true;

      if (!bestText) {
        errorBox.hidden = false;
        errorBox.textContent =
          "No readable English text found. Try cropping closer to the paragraph, 'Boost Contrast & Re-scan', or pasting text below.";
        return;
      }

      $("sourceTextInput").value = bestText;
      state.currentText = bestText;
      saveState();
      updateWordCountBadge();
      showToast("Text scanned! Review or edit below, then tap Start Reading Prep.");
    } catch (_) {
      if (jobId !== ocrJobCounter) return;
      progressBox.hidden = true;
      errorBox.hidden = false;
      errorBox.textContent =
        "Could not read text from this image. Try 'Boost Contrast & Re-scan' or paste your text below.";
    } finally {
      $("ocrFileInput").value = "";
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

  const pendingLookups = new Map();
  // Words that had no definition anywhere — don't hammer the APIs on every render.
  const lookupFailures = new Set();

  async function fetchJsonWithTimeout(url, timeoutMs) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 3000) : null;
    try {
      const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Dictionary definitions arrive as HTML or long multi-clause text.
  // Keep one clean, readable sentence so the card stays calm for a struggling reader.
  function cleanDefinition(raw) {
    let text = String(raw || "");
    if (text.indexOf("<") !== -1) {
      const tmp = document.createElement("div");
      tmp.innerHTML = text;
      tmp.querySelectorAll("style, script").forEach((el) => el.remove());
      text = tmp.textContent || "";
    }
    text = text
      // Wiktionary sometimes appends a template's stylesheet as plain text
      .replace(/\.mw-parser-output[\s\S]*$/, " ")
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) return "";

    const firstSentence = text.match(/^(.{18,150}?[.!?])(\s|$)/);
    text = firstSentence ? firstSentence[1] : text;
    if (text.length > 160) {
      text = text.slice(0, 157).replace(/[\s,;:.-]+\S*$/, "") + "…";
    }
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  // "Third-person singular simple present indicative of depend" tells a student nothing.
  // Treat those as a last resort and prefer the base word's real definition instead.
  const INFLECTION_GLOSS = /^(third[- ]person|plural of|plural form|past tense|past participle|present participle|simple past|gerund|comparative|superlative|alternative (form|spelling)|misspelling|obsolete|archaic|nonstandard|eye dialect|form of|inflection|(plural|past|present) form)/i;

  function describeDefinition(raw) {
    const def = cleanDefinition(raw);
    if (!def) return null;
    return { def, isInflection: INFLECTION_GLOSS.test(def) };
  }

  async function lookupDictionaryApi(word) {
    const data = await fetchJsonWithTimeout(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
      3000
    );
    const meaning = data && data[0] && data[0].meanings && data[0].meanings[0];
    const def = meaning && meaning.definitions && meaning.definitions[0] && meaning.definitions[0].definition;
    return describeDefinition(def);
  }

  async function lookupWiktionary(word) {
    const data = await fetchJsonWithTimeout(
      `https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`,
      3500
    );
    if (!data || !Array.isArray(data.en)) return null;
    let firstGloss = null;
    for (const entry of data.en) {
      const defs = entry && entry.definitions;
      if (!defs || !defs.length) continue;
      for (const item of defs) {
        const described = describeDefinition(item && item.definition);
        if (!described || described.def.length <= 3) continue;
        if (!described.isInflection) return described;
        if (!firstGloss) firstGloss = described;
      }
    }
    return firstGloss;
  }

  function buildLookupCandidates(word) {
    const candidates = [word];
    if (word.endsWith("ies") && word.length > 4) candidates.push(word.slice(0, -3) + "y");
    else if (word.endsWith("es") && word.length > 4) candidates.push(word.slice(0, -2));
    else if (word.endsWith("s") && word.length > 3) candidates.push(word.slice(0, -1));
    if (word.endsWith("ed") && word.length > 4) {
      candidates.push(word.slice(0, -2));
      candidates.push(word.slice(0, -1));
    }
    if (word.endsWith("ing") && word.length > 5) {
      candidates.push(word.slice(0, -3));
      candidates.push(word.slice(0, -3) + "e");
    }
    return candidates;
  }

  async function translateToMalayalam(text) {
    const trData = await fetchJsonWithTimeout(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ml&dt=t&q=${encodeURIComponent(text)}`,
      3000
    );
    if (!trData || !Array.isArray(trData[0])) return "";
    const joined = trData[0].map((seg) => (seg && seg[0] ? seg[0] : "")).join("").trim();
    if (joined.length <= 220) return joined;
    return joined.slice(0, 217).replace(/\s+\S*$/, "") + "…";
  }

  function fetchWordMeaningOnline(rawWord) {
    const word = D.normalizeWord(rawWord);
    if (!word || D.WORD_DICTIONARY[word] || (state.customCache && state.customCache[word])) {
      return Promise.resolve(D.getWordInfo(word, state.customCache));
    }
    if (lookupFailures.has(word)) {
      return Promise.resolve(D.getWordInfo(word, state.customCache));
    }
    if (pendingLookups.has(word)) {
      return pendingLookups.get(word);
    }

    const task = (async () => {
      let enDef = "";
      let inflectionDef = "";
      const candidates = buildLookupCandidates(word);

      // 1) dictionaryapi.dev — short, simple definitions
      for (const cand of candidates) {
        const found = await lookupDictionaryApi(cand);
        if (!found) continue;
        if (!found.isInflection) {
          enDef = found.def;
          break;
        }
        if (!inflectionDef) inflectionDef = found.def;
      }

      // 2) Wiktionary — covers inflections and uncommon textbook words
      if (!enDef) {
        for (const cand of candidates) {
          const found = await lookupWiktionary(cand);
          if (!found) continue;
          if (!found.isInflection) {
            enDef = found.def;
            break;
          }
          if (!inflectionDef) inflectionDef = found.def;
        }
      }

      // Nothing but a grammar gloss anywhere — still better than a placeholder
      if (!enDef) enDef = inflectionDef;

      // 3) Malayalam: translate the definition when we have one, else the word itself
      let mlText = enDef ? await translateToMalayalam(enDef) : "";
      if (!mlText) mlText = await translateToMalayalam(word);

      if (enDef || mlText) {
        const syllables = D.splitIntoSyllables(word);
        state.customCache[word] = {
          syllables,
          en:
            enDef ||
            `"${word}" has ${syllables.length} syllable${syllables.length === 1 ? "" : "s"} (${syllables.join(" · ")}). Tap Listen to hear it slowly.`,
          ml: mlText || `${syllables.length} അക്ഷരഖണ്ഡങ്ങളുള്ള വാക്ക് (${syllables.join("-")}). ഉച്ചാരണം കേൾക്കാൻ Listen അമർത്തുക.`
        };
        saveState();
      } else {
        lookupFailures.add(word);
      }
      pendingLookups.delete(word);
      return D.getWordInfo(word, state.customCache);
    })();

    pendingLookups.set(word, task);
    return task;
  }

  function renderHighlightedPassage(text, flaggedWords) {
    const flaggedSet = new Set(flaggedWords.map((w) => w.word));
    const container = $("highlightedPassagePreview");
    container.innerHTML = "";

    const parts = text.split(/([A-Za-z]+(?:['\u2019][A-Za-z]+)?)/);
    parts.forEach((part) => {
      if (/^[A-Za-z]+(?:['\u2019][A-Za-z]+)?$/.test(part)) {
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

    // Prefetch meanings & Malayalam translations for any non-dictionary words
    warmupWords.forEach((w) => {
      fetchWordMeaningOnline(w.word).then((updatedInfo) => {
        const active = warmupWords[warmupIndex];
        if (currentStep === "warmup" && active && active.word === w.word && !updatedInfo.isFallback) {
          $("warmupEnglishMeaning").textContent = updatedInfo.en;
          $("warmupMalayalamMeaning").textContent = updatedInfo.ml;
        }
      });
    });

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
    resetPronunciationFeedback($("warmupPronFeedback"), $("warmupCheckPronBtn"));
    updateVoiceHint();

    if (info.isFallback) {
      fetchWordMeaningOnline(item.word).then((updatedInfo) => {
        const active = warmupWords[warmupIndex];
        if (currentStep === "warmup" && active && active.word === item.word && !updatedInfo.isFallback) {
          $("warmupEnglishMeaning").textContent = updatedInfo.en;
          $("warmupMalayalamMeaning").textContent = updatedInfo.ml;
        }
      });
    }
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

    const segments = text.split(/(\r?\n+)/);
    let charOffset = 0;

    segments.forEach((seg) => {
      if (/^\r?\n+$/.test(seg)) {
        charOffset += seg.length;
        return;
      }
      if (!seg) return;

      const pEl = document.createElement("p");
      pEl.style.margin = "0 0 1em 0";

      const parts = seg.split(/([A-Za-z]+(?:['\u2019][A-Za-z]+)?)/);
      parts.forEach((part) => {
        if (/^[A-Za-z]+(?:['\u2019][A-Za-z]+)?$/.test(part)) {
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

    if (info.isFallback) {
      fetchWordMeaningOnline(word).then((updatedInfo) => {
        if (activeSheetWord === word && !updatedInfo.isFallback) {
          $("sheetEnglishMeaning").textContent = updatedInfo.en;
          $("sheetMalayalamMeaning").textContent = updatedInfo.ml;
        }
      });
    }

    resetPronunciationFeedback($("sheetPronFeedback"), $("sheetCheckPronBtn"));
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
    stopPronunciationCheck();
    $("wordSheetBackdrop").hidden = true;
    $("wordBottomSheet").hidden = true;
    activeSheetWord = null;
  }

  // ==================== SAY & CHECK PRONUNCIATION ====================
  function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (!m) return n;
    if (!n) return m;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function phoneticNormalize(raw) {
    return String(raw || "")
      .toLowerCase()
      .replace(/[^a-z]/g, "")
      .replace(/tion/g, "shun")
      .replace(/sion/g, "zhun")
      .replace(/ph/g, "f")
      .replace(/qu/g, "kw")
      .replace(/^kn/, "n")
      .replace(/^wr/, "r")
      .replace(/gh$/g, "")
      .replace(/gh/g, "g")
      .replace(/c(?=[eiy])/g, "s")
      .replace(/c/g, "k")
      .replace(/x/g, "ks")
      .replace(/(.)\1+/g, "$1");
  }

  function wordSimilarity(target, candidate) {
    const t = D.normalizeWord(target);
    const c = D.normalizeWord(candidate);
    if (!t || !c) return 0;
    if (t === c) return 1;

    const rawDist = levenshtein(t, c);
    const rawScore = 1 - rawDist / Math.max(t.length, c.length);

    const pt = phoneticNormalize(t);
    const pc = phoneticNormalize(c);
    if (pt === pc) return 0.96;
    const phonDist = levenshtein(pt, pc);
    const phonScore = 1 - phonDist / Math.max(pt.length, pc.length, 1);

    return Math.max(rawScore, phonScore);
  }

  function evaluatePronunciation(targetWord, transcripts) {
    const candidates = [];
    transcripts.forEach((line) => {
      const cleaned = String(line || "").trim();
      if (!cleaned) return;
      const words = cleaned.split(/\s+/).filter(Boolean);
      // Full joined phrase (handles "photo synthesis" -> "photosynthesis")
      candidates.push({ text: cleaned, score: wordSimilarity(targetWord, words.join("")) });
      // Individual tokens & adjacent pairs
      for (let i = 0; i < words.length; i++) {
        candidates.push({ text: words[i], score: wordSimilarity(targetWord, words[i]) });
        if (i + 1 < words.length) {
          candidates.push({
            text: `${words[i]} ${words[i + 1]}`,
            score: wordSimilarity(targetWord, words[i] + words[i + 1])
          });
        }
      }
    });

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0] || { text: "", score: 0 };
    const status = best.score >= 0.82 ? "good" : best.score >= 0.55 ? "close" : "retry";
    return { status, heard: best.text, score: best.score };
  }

  function resetPronunciationFeedback(feedbackEl, btnEl) {
    stopPronunciationCheck();
    if (feedbackEl) {
      feedbackEl.hidden = true;
      feedbackEl.className = "pron-feedback";
      feedbackEl.innerHTML = "";
    }
    if (btnEl) {
      btnEl.classList.remove("is-listening");
      btnEl.innerHTML = pronButtonIdleMarkup(btnEl);
    }
  }

  // Warm-up uses big circular buttons; the word sheet uses a normal button.
  function pronButtonIdleMarkup(btnEl) {
    if (btnEl && btnEl.classList.contains("circle-btn")) {
      return '<span class="circle-icon" aria-hidden="true">🎤</span><span class="circle-label">Speak</span>';
    }
    return '<span aria-hidden="true">🎤</span> Say &amp; Check';
  }

  function pronButtonListeningMarkup(btnEl) {
    if (btnEl && btnEl.classList.contains("circle-btn")) {
      return '<span class="circle-icon" aria-hidden="true">🎙</span><span class="circle-label">Listening…</span>';
    }
    return '<span aria-hidden="true">🎙</span> Listening… (Tap to stop)';
  }

  function stopMediaRecording() {
    if (activeMediaRecorder && activeMediaRecorder.state !== "inactive") {
      try {
        activeMediaRecorder.stop();
      } catch (_) {}
    }
    activeMediaRecorder = null;
    if (activeMediaStream) {
      try {
        activeMediaStream.getTracks().forEach((t) => t.stop());
      } catch (_) {}
      activeMediaStream = null;
    }
  }

  function stopPronunciationCheck() {
    stopMediaRecording();
    if (activeRecognition) {
      try {
        activeRecognition.onresult = null;
        activeRecognition.onerror = null;
        activeRecognition.onend = null;
        activeRecognition.stop();
      } catch (_) {}
      activeRecognition = null;
    }
    if (activePronResetFn) {
      activePronResetFn();
      activePronResetFn = null;
    }
  }

  function showPronunciationFallback(word, feedbackEl, reasonMsg, allowLocalRecord) {
    const info = D.getWordInfo(word, state.customCache);
    feedbackEl.hidden = false;
    feedbackEl.className = "pron-feedback is-close";
    feedbackEl.innerHTML = "";

    const p = document.createElement("div");
    p.textContent = `${reasonMsg} Syllables: ${info.syllables.join(" · ")}`;
    feedbackEl.appendChild(p);

    const actions = document.createElement("div");
    actions.className = "pron-feedback-actions";

    const hearBtn = document.createElement("button");
    hearBtn.type = "button";
    hearBtn.className = "btn btn-listen btn-sm";
    hearBtn.textContent = "🔊 Hear coach";
    hearBtn.addEventListener("click", () => speakText(word, 0.7));
    actions.appendChild(hearBtn);

    if (allowLocalRecord && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== "undefined") {
      const recBtn = document.createElement("button");
      recBtn.type = "button";
      recBtn.className = "btn btn-outline btn-sm";
      recBtn.textContent = "🎙 Record & compare";
      recBtn.addEventListener("click", () => startRecordAndCompare(word, feedbackEl));
      actions.appendChild(recBtn);
    }

    const selfOkBtn = document.createElement("button");
    selfOkBtn.type = "button";
    selfOkBtn.className = "btn btn-outline btn-sm";
    selfOkBtn.textContent = "✓ I said it aloud";
    selfOkBtn.addEventListener("click", () => {
      feedbackEl.className = "pron-feedback is-good";
      feedbackEl.innerHTML = `<div>✓ Nice practice! Saying "${word}" slowly out loud builds memory.</div>`;
    });
    actions.appendChild(selfOkBtn);

    feedbackEl.appendChild(actions);
  }

  async function startRecordAndCompare(word, feedbackEl) {
    stopPronunciationCheck();
    feedbackEl.hidden = false;
    feedbackEl.className = "pron-feedback";
    feedbackEl.textContent = `Requesting microphone to record "${word}"…`;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      activeMediaStream = stream;
      const chunks = [];
      const recorder = new MediaRecorder(stream);
      activeMediaRecorder = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        if (activeMediaStream) {
          activeMediaStream.getTracks().forEach((t) => t.stop());
          activeMediaStream = null;
        }
        if (!chunks.length) {
          showPronunciationFallback(word, feedbackEl, "No audio captured.", false);
          return;
        }
        if (activeVoicePlaybackUrl) URL.revokeObjectURL(activeVoicePlaybackUrl);
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        activeVoicePlaybackUrl = URL.createObjectURL(blob);

        feedbackEl.className = "pron-feedback is-good";
        feedbackEl.innerHTML = `<div>Recorded! Compare your voice saying "${word}" with the coach:</div>`;

        const row = document.createElement("div");
        row.className = "pron-feedback-actions";

        const playMineBtn = document.createElement("button");
        playMineBtn.type = "button";
        playMineBtn.className = "btn btn-outline btn-sm";
        playMineBtn.textContent = "▶ Play my voice";
        playMineBtn.addEventListener("click", () => {
          const audio = new Audio(activeVoicePlaybackUrl);
          audio.play().catch(() => {});
        });

        const hearCoachBtn = document.createElement("button");
        hearCoachBtn.type = "button";
        hearCoachBtn.className = "btn btn-listen btn-sm";
        hearCoachBtn.textContent = "🔊 Hear coach";
        hearCoachBtn.addEventListener("click", () => speakText(word, 0.72));

        const redoBtn = document.createElement("button");
        redoBtn.type = "button";
        redoBtn.className = "btn btn-outline btn-sm";
        redoBtn.textContent = "🎙 Record again";
        redoBtn.addEventListener("click", () => startRecordAndCompare(word, feedbackEl));

        row.appendChild(playMineBtn);
        row.appendChild(hearCoachBtn);
        row.appendChild(redoBtn);
        feedbackEl.appendChild(row);
      };

      feedbackEl.innerHTML = "";
      const msg = document.createElement("div");
      msg.textContent = `🎙 Recording "${word}"… speak now (auto-stops in 3s).`;
      feedbackEl.appendChild(msg);

      const stopBtn = document.createElement("button");
      stopBtn.type = "button";
      stopBtn.className = "btn btn-outline btn-sm";
      stopBtn.textContent = "Stop recording";
      stopBtn.addEventListener("click", () => stopMediaRecording());
      feedbackEl.appendChild(stopBtn);

      recorder.start();
      setTimeout(() => {
        if (activeMediaRecorder === recorder && recorder.state === "recording") {
          stopMediaRecording();
        }
      }, 3200);
    } catch (_) {
      showPronunciationFallback(
        word,
        feedbackEl,
        "Microphone access is blocked in this browser window. Open DyScom in Chrome/Edge and allow mic access.",
        false
      );
    }
  }

  function startPronunciationCheck(word, btnEl, feedbackEl) {
    if (!word) return;

    // Toggle stop if already listening on this button
    if (btnEl.classList.contains("is-listening")) {
      stopPronunciationCheck();
      return;
    }

    stopPronunciationCheck();
    stopReadAloud();
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showPronunciationFallback(
        word,
        feedbackEl,
        "Auto speech recognition isn't available in this browser (works in Google Chrome / Edge).",
        true
      );
      return;
    }

    let triedFallbackLang = false;

    function launchRecognition(langCode) {
      const recognition = new SpeechRec();
      recognition.lang = langCode;
      recognition.interimResults = true;
      recognition.maxAlternatives = 5;
      recognition.continuous = false;

      let finalTranscripts = [];
      let gotResult = false;

      btnEl.classList.add("is-listening");
      btnEl.innerHTML = pronButtonListeningMarkup(btnEl);
      feedbackEl.hidden = false;
      feedbackEl.className = "pron-feedback";
      feedbackEl.textContent = `Say "${word}" clearly into your microphone…`;

      activeRecognition = recognition;
      activePronResetFn = () => {
        btnEl.classList.remove("is-listening");
        btnEl.innerHTML = pronButtonIdleMarkup(btnEl);
      };

      recognition.onresult = (event) => {
        const latest = event.results[event.results.length - 1];
        if (!latest) return;
        const alts = [];
        for (let i = 0; i < latest.length; i++) {
          alts.push(latest[i].transcript);
        }
        if (!latest.isFinal) {
          feedbackEl.textContent = `Hearing: "${alts[0] || "..."}"`;
          return;
        }
        gotResult = true;
        finalTranscripts = alts;
      };

      recognition.onerror = (event) => {
        const err = event && event.error;
        if (err === "language-not-supported" && !triedFallbackLang) {
          triedFallbackLang = true;
          stopPronunciationCheck();
          launchRecognition("en-US");
          return;
        }
        stopPronunciationCheck();
        if (err === "not-allowed") {
          showPronunciationFallback(
            word,
            feedbackEl,
            "Microphone permission is blocked. Allow mic access in your browser bar (or open in Chrome).",
            false
          );
        } else if (err === "service-not-allowed" || err === "network") {
          showPronunciationFallback(
            word,
            feedbackEl,
            "Cloud speech check isn't supported in this embedded browser — open the URL in Chrome/Edge for live scoring, or Record & Compare below.",
            true
          );
        } else if (err === "audio-capture") {
          showPronunciationFallback(word, feedbackEl, "No microphone detected on this device.", false);
        } else if (err === "no-speech") {
          showPronunciationFallback(word, feedbackEl, "Didn't catch any voice — try speaking closer to the mic.", true);
        } else {
          showPronunciationFallback(word, feedbackEl, `Voice check unavailable (${err || "error"}). Open in Chrome for live scoring.`, true);
        }
      };

      recognition.onend = () => {
        const hadResult = gotResult;
        const captured = finalTranscripts.slice();
        if (activeRecognition === recognition) {
          activeRecognition = null;
        }
        if (activePronResetFn) {
          activePronResetFn();
          activePronResetFn = null;
        }
        if (!hadResult || !captured.length) {
          if (feedbackEl.textContent.startsWith("Say ") || feedbackEl.textContent.startsWith("Hearing:")) {
            showPronunciationFallback(word, feedbackEl, "No speech detected.", true);
          }
          return;
        }

        const outcome = evaluatePronunciation(word, captured);
        const info = D.getWordInfo(word, state.customCache);
        feedbackEl.hidden = false;
        feedbackEl.innerHTML = "";

        const msgDiv = document.createElement("div");
        if (outcome.status === "good") {
          feedbackEl.className = "pron-feedback is-good";
          msgDiv.textContent = `✓ Great pronunciation! You said "${outcome.heard}" — matched "${word}".`;
          feedbackEl.appendChild(msgDiv);
        } else if (outcome.status === "close") {
          feedbackEl.className = "pron-feedback is-close";
          msgDiv.textContent = `Almost there! I heard "${outcome.heard}". Try each syllable slowly: ${info.syllables.join(" · ")}`;
          feedbackEl.appendChild(msgDiv);
        } else {
          feedbackEl.className = "pron-feedback is-retry";
          msgDiv.textContent = `I heard "${outcome.heard}". Listen once more to "${word}", then try again!`;
          feedbackEl.appendChild(msgDiv);
        }

        if (outcome.status !== "good") {
          const actions = document.createElement("div");
          actions.className = "pron-feedback-actions";

          const hearBtn = document.createElement("button");
          hearBtn.type = "button";
          hearBtn.className = "btn btn-listen btn-sm";
          hearBtn.textContent = "🔊 Hear again";
          hearBtn.addEventListener("click", () => speakText(word, 0.7));

          const retryBtn = document.createElement("button");
          retryBtn.type = "button";
          retryBtn.className = "btn btn-outline btn-sm";
          retryBtn.textContent = "🎤 Try again";
          retryBtn.addEventListener("click", () => startPronunciationCheck(word, btnEl, feedbackEl));

          actions.appendChild(hearBtn);
          actions.appendChild(retryBtn);
          feedbackEl.appendChild(actions);
        }
      };

      try {
        recognition.start();
      } catch (_) {
        stopPronunciationCheck();
        showPronunciationFallback(word, feedbackEl, "Could not start microphone.", true);
      }
    }

    launchRecognition("en-IN");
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
      const totalPairs = gameCards.length / 2;
      const inProgress = gameCards.length > 0 && matchedWordsSet.size > 0 && matchedWordsSet.size < totalPairs;
      if (!inProgress) {
        startRecallGame();
      }
    }
  }

  function buildInsightSentence(sortedPatterns) {
    if (!sortedPatterns.length || sortedPatterns[0].count === 0) {
      return "Tap words while reading or mark 'Need Practice' during Warm-up to discover your personal reading patterns.";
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
    chosenWords.forEach((word) => {
      const info = D.getWordInfo(word, state.customCache);
      if (info.isFallback) {
        fetchWordMeaningOnline(word).then((updatedInfo) => {
          if (updatedInfo.isFallback) return;
          const mCard = gameCards.find((c) => c.kind === "meaning" && c.word === word);
          if (mCard) {
            mCard.label = updatedInfo.ml;
            mCard.sub = updatedInfo.en;
            if (currentStep === "practice" && !$("panelGame").hidden) {
              renderGameBoard();
            }
          }
        });
      }
    });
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
      revealScanEditor({ scroll: false });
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
    lastUploadedOcrFile = null;
    $("ocrPreviewRow").hidden = true;
    $("ocrErrorBox").hidden = true;
    $("ocrProgressBox").hidden = true;
    updateWordCountBadge();
    syncDemoModeToggle();
    applyReadingSettings();
    renderPatternsView();
    setStep("scan");
    showToast("Your reading data has been reset.");
  }

  // ==================== EVENT WIRING ====================
  function syncHeaderHeight() {
    const header = document.querySelector(".app-header");
    if (!header) return;
    document.documentElement.style.setProperty("--header-h", header.offsetHeight + "px");
  }

  function init() {
    syncHeaderHeight();
    window.addEventListener("resize", syncHeaderHeight);
    if (state.currentText) {
      $("sourceTextInput").value = state.currentText;
      revealScanEditor({ scroll: false });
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

    // Friendly UI v2: reading-style panel (floating Aa pill + topbar button)
    document.querySelectorAll("[data-aids-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const panel = $("aidsPanel");
        setAidsPanel(panel ? panel.hidden : true);
      });
    });

    // Friendly UI v2: "Read instructions" speaker on every screen
    document.querySelectorAll(".voice-help-btn[data-voice-target]").forEach((btn) => {
      btn.addEventListener("click", () => speakVoiceInstructions(btn));
    });

    // Step 1: Scan
    $("openPasteBtn").addEventListener("click", () => revealScanEditor({ focusText: true }));

    $("tryDemoTextBtn").addEventListener("click", () => {
      $("sourceTextInput").value = D.DEMO_TEXT;
      state.currentText = D.DEMO_TEXT;
      saveState();
      updateWordCountBadge();
      showToast("Class 10 science demo passage loaded.");
      revealScanEditor();
    });

    $("sourceTextInput").addEventListener("input", () => {
      state.currentText = $("sourceTextInput").value;
      saveState();
      updateWordCountBadge();
    });

    $("ocrFileInput").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        revealScanEditor();
        handleOcrUpload(file, false);
      }
    });

    $("ocrRescanStrongBtn").addEventListener("click", () => {
      if (lastUploadedOcrFile) {
        handleOcrUpload(lastUploadedOcrFile, true);
      }
    });

    const uploadTile = $("uploadTileLabel");
    uploadTile.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        $("ocrFileInput").click();
      }
    });
    uploadTile.addEventListener("dragover", (e) => {
      e.preventDefault();
      uploadTile.classList.add("is-dragover");
    });
    uploadTile.addEventListener("dragleave", () => {
      uploadTile.classList.remove("is-dragover");
    });
    uploadTile.addEventListener("drop", (e) => {
      e.preventDefault();
      uploadTile.classList.remove("is-dragover");
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file && file.type.startsWith("image/")) {
        revealScanEditor();
        handleOcrUpload(file, false);
      } else {
        showToast("Please drop an image file (PNG, JPG, WEBP).");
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
    $("warmupCheckPronBtn").addEventListener("click", () => {
      const item = warmupWords[warmupIndex];
      if (item) startPronunciationCheck(item.word, $("warmupCheckPronBtn"), $("warmupPronFeedback"));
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
    $("sheetCheckPronBtn").addEventListener("click", () => {
      if (activeSheetWord) {
        startPronunciationCheck(activeSheetWord, $("sheetCheckPronBtn"), $("sheetPronFeedback"));
      }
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
