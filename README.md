# DyScom — Prepare Before You Read

A zero-login, privacy-first reading coach for students with dyslexia in Kerala, who read English textbooks while thinking in Malayalam.

**Live app:** https://arpithababy.github.io/dyscom/
**Feature guide:** [DYSCOM_GUIDE.md](DYSCOM_GUIDE.md)

> Other tools rescue you mid-sentence. DyScom prepares you before you start.

## Why it is different

Most reading apps are OCR plus text-to-speech: they help *after* a student gets stuck on a word. DyScom builds a Personal Struggle Profile from every word tapped, then uses that profile to pre-teach the hard words **before** reading begins. Every warm-up decision is made offline by deterministic rules, so it works instantly and nothing leaves the device.

## Screens

| Home | Warm-up | Read |
| :--- | :--- | :--- |
| ![Home screen](screenshots/home.png) | ![Warm-up card](screenshots/warmup.png) | ![Reading view](screenshots/read.png) |

## How it works

```mermaid
flowchart LR
    S["1. Scan\nPhoto, Paste, or Demo Text"] --> W["2. Warm-up\n30s Pre-Teach Cards"]
    W --> R["3. Read\nDyslexia Aids + Tap Sheet"]
    R --> P["4. Progress\nMy Patterns + Recall Game"]
    R -. "Every word tap updates profile" .-> W
    P -. "'Need Practice' words return first" .-> W
```

1. **Scan** — snap a textbook page (Tesseract.js OCR with shadow cleanup, auto-retry, and text repair), paste a passage, or load the Class 10 science sample.
2. **Warm-up** — each word is scored offline for syllables, confusable letters (`b/d`, `p/q`, `m/w`, `n/u`), length, silent blends (`ph`, `gh`, `tion`), and previous taps. The top 7–8 words become cards with coloured syllables, Indian-English audio, a pronunciation coach, and English + Malayalam meanings.
3. **Read** — every word is tappable for syllables, audio, pronunciation checking, and Malayalam help. Aids: OpenDyslexic, size/line/letter spacing, four paper themes, line focus, and read-aloud with word highlighting.
4. **Progress** — a dashboard of saved words, mastered words, and the pattern bar chart, plus a calm recall game (no timer, no red failure states, three matches to Mastered).

## Meaning lookup

When a word is not in the built-in dictionary, DyScom resolves it in a chain: `dictionaryapi.dev` → Wiktionary → Malayalam translation only. Definitions are trimmed to one readable sentence, grammar glosses ("third-person singular of…") are skipped in favour of the base word's real meaning, and failures are cached so a word is never looked up twice.

## Privacy

There are no accounts and no backend. The profile lives in `localStorage` (`dyscom_state_v1`) on the student's device, and **Reset my data** clears it completely. OCR runs in the browser. Optional lookups send only the individual word to a public dictionary or translation endpoint; nothing else leaves the device.

## Accessibility

Keyboard-navigable throughout, visible focus rings, `aria-live` regions for speech and game feedback, syllable separation that does not rely on colour alone, a skip link, and respect for `prefers-reduced-motion` targets in the design. Layouts are built for one-thumb use on a phone, with a sticky bottom navigation bar and large tap targets.

## Run it locally

No build step, no dependencies — it is plain HTML, CSS, and JavaScript.

```bash
git clone https://github.com/ArpithaBaby/dyscom.git
cd dyscom
python3 -m http.server 8000
# open http://localhost:8000
```

Serve it over HTTP rather than opening the file directly: microphone access and OCR need a proper origin. Chrome or Edge gives the best pronunciation checking; other browsers fall back to local Record & compare.

## Project structure

| File | Purpose |
| :--- | :--- |
| `index.html` | App shell: home hub, four step sections, word bottom sheet |
| `styles.css` | Design tokens, four paper themes, reading aids, mobile bottom nav |
| `app.js` | OCR pipeline, warm-up scoring and cards, reader, pronunciation coach, recall game |
| `data.js` | Built-in English–Malayalam dictionary, pattern detection, demo profile |

## Known limits

- Speech recognition is cloud-based and unavailable in some embedded browsers; the local record-and-compare fallback covers that case.
- OCR quality depends on photo lighting; "Boost Contrast & Re-scan" is the manual escape hatch.
- Word meanings for uncommon words need a network connection; the built-in dictionary covers the sample passages offline.

## Author

Built by [Arpitha Mary Baby](https://github.com/ArpithaBaby) for students in Kerala.
