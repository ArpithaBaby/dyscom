# DyScom — Cognitive Reading Coach (Features & Friendly UI Guide)

> **Live App:** https://arpithababy.github.io/dyscom/  
> **Repository:** https://github.com/ArpithaBaby/dyscom  
> **Tagline:** *"Other tools rescue you mid-sentence. DyScom prepares you before you start."*
>
> **Status:** Friendly UI v2 is the shipped interface (December 2026). This guide documents the app as it runs today.

DyScom is a zero-login, privacy-first web reading coach built for students with dyslexia in Kerala, India (who study English textbooks while thinking in Malayalam). Unlike standard OCR + text-to-speech readers that only help *after* a student gets stuck, DyScom builds a **Personal Struggle Profile** from every word tapped and uses it to **pre-teach hard words before reading begins**.

---

## 1. End-to-End User Flow

```mermaid
flowchart LR
    S["1. Scan\nPhoto, Paste, or Demo Text"] --> W["2. Warm-up\n30s Pre-Teach Carousel"]
    W --> R["3. Read\nDyslexia Aids + Tap Sheet"]
    R --> P["4. Progress\nMy Patterns + Recall Game"]
    R -. "Every word tap updates profile" .-> W
    P -. "'Need Practice' words return first" .-> W
```

---

## 2. Complete Feature Breakdown

### Step 1: Scan & Smart Image OCR

The home screen is a **single-focus action hub**: one large *Take a Photo of a Page* tile, then *Paste Text* and *Demo Story* side by side, a one-line privacy note, and a collapsed *How it works* drawer. The textarea only appears after the student chooses an action, so the first screen asks for one decision instead of ten.

| Capability | How It Works | Why It Matters |
| :--- | :--- | :--- |
| **3 Ways to Add Text** | Upload/snap a photo (`Photo or Screenshot` or drag-and-drop), paste/type text, or tap **✨ Try Demo Text** (Class 10 photosynthesis passage). | Works in seconds with textbooks, screenshots, or live demos. |
| **Shadow & Lighting OCR Cleanup** | Uses `Tesseract.js` paired with canvas preprocessing: smart upscaling/resizing, white margin padding, 3×3 unsharp filter, center-only dark-mode check (so dark desks never invert white pages), and 2D integral-image local lighting normalization. | Handles uneven room lighting, warm paper, and low-res screenshots without inverting or dropping shadowed text. |
| **Auto Shadow-Removal Retry** | Automatically retries with Bradley adaptive B&W thresholding if initial confidence `< 68` or fewer than 4 words are found, plus a manual **Boost Contrast & Re-scan** button with thumbnail preview. | Rescues dim camera photos in one tap. |
| **Post-OCR Text Cleanup** | Rejoins hyphenated line-break words (`photo-\nsynthesis` → `photosynthesis`), fixes common digit-in-word slips (`0`→`o`, `1`→`l`), and strips margin artifacts. | Produces clean sentences ready for syllable & pattern scoring. |

---

### Step 2: 30-Second Warm-up (Signature Feature)
Before the student reads the full passage, DyScom scores every word offline using deterministic dyslexia rules:

| Scoring Signal | Weight | Example |
| :--- | :--- | :--- |
| **Previously tapped word** | `+3` (`+1` per extra tap) | Words you paused on earlier rise to the top |
| **Marked "Need Practice"** | `+2 + weight` | Always prioritized first in the next Warm-up |
| **Syllable length** | `+2` (3 syllables) / `+3` (4+ syllables) | `pho · to · syn · the · sis` (5 syllables) |
| **Confusable letter pairs** | `+1` per pair (`b/d`, `p/q`, `m/w`, `n/u` on words length ≥ 5) | `dependent`, `quickly`, `development` |
| **Long words** | `+1` (9+ letters) | `chlorophyll`, `photograph` |
| **Silent / irregular blends** | `+1` (`ough`, `augh`, `ph`, `gh`, `kn`, `wr`, `tion`, `sion`) | `bright` (`gh`), `chlorophyll` (`ph`) |

> [!NOTE]
> Common everyday words (like *would*, *around*, *because*, *their*) are automatically filtered out unless the student tapped them before, keeping Warm-up focused on genuinely tricky words (capped at 7–8 cards for a calm 30-second session).

**Inside Each Warm-up Card:**
- **Coloured Syllable Pills:** Visual chunks separated by `·` (accessible without relying on colour alone).
- **🔊 Listen:** Browser Web Speech API preferring Indian English (`en-IN`) with adjustable speed (`0.65x Slow`, `0.85x Calm`, `1.0x Normal`).
- **🎤 Say & Check (Pronunciation Coach):**
  - Uses `SpeechRecognition` (`en-IN`, auto-fallback to `en-US`) with Levenshtein + phonetic matching (`ph`→`f`, `tion`→`shun`, `qu`→`kw`, split-word joining like *"photo synthesis"*).
  - If an embedded webview or unsupported browser blocks cloud speech recognition, automatically offers **🎙 Record & compare** (`MediaRecorder` local 3-second recording + **▶ Play my voice** vs **🔊 Hear coach**) and **✓ I said it aloud**.
- **Bilingual Meaning Cards:** Simple one-line English meaning + Malayalam script explanation (`Noto Sans Malayalam`), powered by a built-in offline dictionary plus automatic non-blocking online lookup & `localStorage` caching for any new words. Unknown words resolve through a chain — `dictionaryapi.dev` → Wiktionary → Malayalam translation only — and definitions are trimmed to one readable sentence. Grammar glosses ("third-person singular of…") are skipped so the card shows the base word's real meaning, and failed lookups are cached so a word is never fetched twice.
- **🔁 Need Practice / ✓ Ready!:** Feeds directly into the student's Struggle Profile.

---

### Step 3: Guided Reading View
- **Interactive Word Tokens:** Every word (including contractions like `Earth's` and `wouldn't`) is tappable and keyboard-focusable.
- **Word Help Bottom Sheet:** Tapping any word records the tap + detected patterns and opens a calm drawer with syllables, pattern tags, **🔊 Listen**, **🎤 Say & Check**, **+ Save to my words**, and English + Malayalam explanations.
- **Floating `Aa` Style Pill:** All aids sit behind one tap, so the reading page is just text, a thin sticky toolbar and a collapsed colour key.
- **Reading Aids Panel (behind `Aa`):**
  - **OpenDyslexic** font toggle (`Lexend` default)
  - **Font Size** (`18px` – `32px`), **Line Spacing** (`1.5` – `2.6`), **Letter Spacing** (`0px` – `4px`)
  - **4 Paper Themes:** Cream, Light Blue, Dark Calm, High Contrast
  - **🎯 Line Focus Mode:** Dims surrounding lines while keeping a clear reading band that follows mouse, touch drag, or Up/Down arrow keys
  - **▶ Read Aloud:** Full-passage narration with live word-by-word highlighting (`0.7x` – `1.15x`)

---

### Step 4: My Patterns & Calm Recall Game
- **My Patterns Dashboard:**
  - Live summary cards: **Words Saved**, **Words Mastered**, **Still Tricky**, **Total Word Taps**
  - Dynamic **Insight Sentence** (e.g., *"You struggle most with long words with 4+ syllables. We will warm these up first."*)
  - **Top Tricky Patterns Bar Chart:** Tracks `4+ syllables`, `Long words (9+ letters)`, `b/d/p/q mirror letters`, `m/w & n/u letter pairs`, and `Silent & special blends`
  - Saved words list showing `0/3` to `3/3` recall progress and `Mastered ★` badges
- **Calm Recall Game:**
  - Built strictly from the student's saved words (`Easy: 2–3 pairs`, `Medium: 5 pairs`, `Hard: 8 pairs`)
  - **No timer, no harsh red failure screens** — gentle amber retry prompt on mismatch
  - Spaced repetition: 3 successful matches promote a word to **Mastered ★**; ends with a 1–3 star celebration card
- **Demo & Privacy Controls:**
  - **Demo Mode** toggle (pre-loads 12 realistic saved words and pattern counts)
  - **Reset my data** button
  - All data persists locally in `localStorage` (`dyscom_state_v1`) — *"Your reading data stays on your device."*

---

## 3. Friendly UI v2 — the shipped interface

The first version was clean and complete for a 4-step hackathon demo, but a student with dyslexia using DyScom daily on a phone needs a calmer, **less cluttered, audio-first mobile layout**. Friendly UI v2 is now the default interface on every screen size. The table below records what changed, and why.

### What changed from v1

| Area | v1 | Friendly UI v2 (shipped) |
| :--- | :--- | :--- |
| **Home / Scan Screen** | Shows Hero + 3 info cards + OCR upload + textarea on one vertical scroll. | **Single-Focus Action Hub:** 3 big, friendly illustrated buttons (*Take a Photo of a Page*, *Paste Text*, *Demo Story*) with a collapsible *"How it works"* drawer so the screen stays calm. |
| **Top Stepper on Mobile** | 4-step pill bar scrolls horizontally on narrow phone screens (`390px`). | **Sticky Bottom Navigation Bar** on mobile (`Scan`, `Warm-up`, `Read`, `Progress`) with large thumb-friendly icons and zero horizontal scrolling. |
| **Reading Aids Toolbar** | All sliders (`Size`, `Lines`, `Letters`, `Paper`, `Font`) stay visible above the text. | **Floating `Aa` Style Pill:** Hides sliders behind one tap so 85% of the screen is pure, distraction-free reading text. |
| **Warm-up Controls** | Separate `Got it` / `Still tricky` buttons below meanings. | **Card-First Audio Layout:** Giant word + syllable blocks at top, huge **Listen** + **Speak** dual circle buttons in the center, and swipeable/bottom thumbs (`Need Practice` / `Ready!`). |
| **Voice Instructions** | Text-only hints for students. | **1-Tap "Read Page Instructions" Speaker Icon** on every screen so struggling readers never have to decode instructions before starting. |

---

### Screens as built (annotated sketches)

#### Screen 1 — Calm Home (Mobile-First, Zero Clutter)
```text
+---------------------------------------+
|  [DyScom]            [Demo] [Reset]   |
+---------------------------------------+
|  "Prepare before you start reading"   |
|  🔊 Hear what DyScom does             |
|                                       |
|  +---------------------------------+  |
|  |   📷  Take a Photo of a Page    |  |
|  |       Fast shadow-clean scan    |  |
|  +---------------------------------+  |
|                                       |
|  +---------------+ +---------------+  |
|  | 📋 Paste Text | | ✨ Demo Story |  |
|  +---------------+ +---------------+  |
|                                       |
|  🔒 Everything stays on your device   |
+---------------------------------------+
| [1 Scan] [2 Warm] [3 Read] [4 Stats]  |
+---------------------------------------+
```

#### Screen 2 — Distraction-Free Read View (With Floating `Aa` Pill)
```text
+---------------------------------------+
|  ← Warm-up       [▶ Read Aloud] [Aa]  |
+---------------------------------------+
|                                       |
|  Plants make their own food by a      |
|  vital act called [photosynthesis].   |
|  Inside green leaves, [chlorophyll]   |
|  traps [bright] rays from the sun...  |
|                                       |
|  (Tap any word for Malayalam + Audio) |
+---------------------------------------+
|  Word Help Drawer (Slides Up on Tap)  |
|  pho · to · syn · the · sis           |
|  [🔊 Listen]  [🎤 Say It]  [★ Save]   |
|  ML: സസ്യങ്ങൾ സൂര്യപ്രകാശം ഉപയോഗിച്ച്...|
+---------------------------------------+
```

#### Screen 3 — Warm-up Card (Audio & Syllable First)
```text
+---------------------------------------+
|  Warm-up  ●●●○○○○  (3 of 7)   [Skip]  |
+---------------------------------------+
|        [4+ syllables]  [ph blend]     |
|                                       |
|            photosynthesis             |
|     [pho] · [to] · [syn] · [the] · [sis]
|                                       |
|      ( 🔊 Listen )   ( 🎤 Speak )     |
|                                       |
|  EN: Plants making food using light.  |
|  ML: സസ്യങ്ങൾ ആഹാരം നിർമ്മിക്കുന്ന... |
|                                       |
|  [ 🔁 Practice More ]  [ ✓ Got It! ]  |
+---------------------------------------+
```

---

### Key UX Principles Behind Friendly UI v2
1. **One Decision Per Screen:** Never ask a dyslexic student to scan sliders, info grids, and text boxes all at the same time.
2. **Thumb-Zone Reachability:** Primary buttons (`Start`, `Got it`, `Listen`, `Speak`) sit in the lower half of mobile screens.
3. **Never Colour-Only:** Highlighted words, syllables, and chart bars always pair colour with borders, `·` dividers, icons, or labels.
4. **Zero-Penalty Encouragement:** No timers, no red error flashes, and no dead ends when microphone or network access is unavailable.
