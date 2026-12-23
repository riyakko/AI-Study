# Parallax — AI Study Companion

Turn lecture notes, readings and PDFs into a complete study kit: a **study guide**, **3D flip flashcards**, a **practice quiz** with active-recall (cloze) mode, and an **AI study tutor** grounded in your material.

Built with **React 18 + Vite 5 + Tailwind CSS 3**. It works **out of the box with no API key**: a deterministic local extractor generates everything in the browser. Add an Anthropic or OpenAI-compatible key for AI-written reviewers and an open-ended tutor.

---

## Quick start

```bash
# 1. Requirements: Node.js 18+ (20 or 22 recommended)
node -v

# 2. Install dependencies
cd ai-study-reviewer
npm install

# 3. (Optional) configure an LLM
cp .env.example .env.local   # then edit .env.local

# 4. Run the dev server → http://localhost:5173
npm run dev

# 5. Production build + local preview
npm run build
npm run preview
```

The `dist/` folder is a static site. You can deploy it to Netlify, Vercel, GitHub Pages, Cloudflare Pages or any static host.

### Recreating from scratch with the Vite CLI (optional)

If you'd rather scaffold it yourself and copy `src/` in:

```bash
npm create vite@5 ai-study-reviewer -- --template react
cd ai-study-reviewer
npm install pdfjs-dist@^4.10.38 lucide-react@^0.460.0 jszip@^3.10.1
npm install -D tailwindcss@^3.4.17 postcss@^8.4.49 autoprefixer@^10.4.20
npx tailwindcss init -p
# then replace index.html, vite.config.js, tailwind.config.js and src/ with the files in this project
```

---

## Features

| Area | What you get |
| --- | --- |
| **Ingestion** | Drag-and-drop or file picker for **PDF** (pdfjs-dist, lazy-loaded, page progress, header/footer removal, de-hyphenation), **DOCX** (headings, bullets, tables, via JSZip), **PPTX** (slide order, titles, bullets, tables and **speaker notes**; title slide and repeated footers dropped), **TXT**, **MD**, **CSV** (term/definition columns auto-detected) and **JSON** (term/definition arrays or any nested object). Multiple files are combined into one set. There is also a **Paste notes** tab and **3 sample datasets** (CS, Biology, Economics). |
| **Source stats** | Character count, word count, page count, estimated reading time (238 wpm) and study time, plus a source preview before generating and a "View source text" option afterward. |
| **Course-admin filter** | Course titles, course codes (e.g. `CS 3304`, `BIO201`), instructor/email lines, syllabus/grading/office-hours text, and Agenda / Objectives / References / Thank-you slides are detected and kept out of every question, flashcard and glossary entry — locally and in AI output (the AI prompt also forbids them and results are re-checked). |
| **Question quality** | Concise questions at three difficulty levels: easy (recall, true/false), medium (definition ↔ term, fill-in-the-blank with look-alike options), hard (spot the false statement, “which is NOT in the list”, “which statement is INCORRECT”, finish the cause/effect clause). The AI prompt additionally asks for scenario/application questions. |
| **Learn (topic progress)** | The material is split into topics. Each topic gets a bank of **12 (min. 10) questions**; a round asks 10, favouring ones you missed. Per-topic levels (Not started → Beginner → Developing → Proficient → Mastered), “More” to add questions, a **learning path** through all topics, and a **progress report** at the end (overall %, before → after, per-topic change, next step). |
| **Study Guide** | Executive summary, key-term chips, numbered key takeaways, an outline built from your headings, and a searchable glossary. |
| **Flashcards** | 3D flip cards. **Space** flips, **← / →** navigate, **1** marks Still learning, **2** marks Mastered, **S** shuffles. Includes filters (All / Still learning / Not rated / Mastered), a restore-order button and a two-tone mastery bar. |
| **Practice** | Multiple choice with instant feedback and explanations, keys 1–4 and Enter, a results screen, "retry missed" and shuffled re-attempts. **Active recall** fill-in-the-blank uses typo-tolerant checking, hints, reveal and an item map. |
| **AI Tutor** | Chat grounded in the source, glossary and your weak spots. Quick-prompt chips: *Summarize weak spots*, *Quiz me on definitions* (graded drill), *Explain like I'm cramming*, *Big picture* and *Mnemonic*. An offline tutor handles all of these without a key. |
| **Persistence** | The library, decks, mastery states, quiz attempts, recall results and chats are saved to `localStorage`. It handles storage quota limits by trimming old source text. |
| **Export / import** | Export any set as `.reviewer.json` and import it from the sidebar (or by dropping it on the upload area). Progress travels with the file. |
| **Extras** | A **Pomodoro timer** (25/5/15, accurate in background tabs, chime, countdown in the tab title, focus minutes logged per set), a **printable summary** (one-pager plus fold-to-self-test flashcard table), an editable title, regenerate, reset progress, and an in-app **AI Settings** dialog. |

---

## AI configuration

All variables are optional. With none set, the app uses the local extractor.

| Variable | Example | Notes |
| --- | --- | --- |
| `VITE_LLM_PROVIDER` | `gemini`, `anthropic` or `openai` | `openai` means any OpenAI-compatible `/chat/completions` endpoint (OpenAI, OpenRouter, Groq, Together, LM Studio, Ollama `/v1`, etc.) |
| `VITE_LLM_API_KEY` | `sk-…` | Leave empty when using a proxy |
| `VITE_LLM_MODEL` | `gemini-3.5-flash-lite`, `claude-sonnet-4-5`, `gpt-4o-mini` | Any model your key can use |
| `VITE_LLM_BASE_URL` | `https://my-proxy.example.com` | Overrides the default API host |
| `VITE_LLM_MAX_CHARS` | `60000` | Source characters sent to the model |

You can also set these at runtime in **Settings (⚙)**. Those values are stored in this browser and override the env vars.

> ⚠️ **Security:** `VITE_*` variables are bundled into client JavaScript, and the browser calls the API directly. Use a raw key only for personal or local use. For a public deployment, run a tiny server-side proxy that adds the key, point `VITE_LLM_BASE_URL` at it, and leave `VITE_LLM_API_KEY` empty. The app treats a custom base URL alone as "AI configured."

**How generation works** (`src/services/reviewerGenerator.js`):

1. The local extractor always runs first. It's fast and doubles as a safety net.
2. If an LLM is configured, the model is asked for strict JSON matching `REVIEWER_SCHEMA`.
3. The output is parsed (fence- and trailing-comma-tolerant), validated and normalised.
4. Any missing or thin section is **back-filled from the local result** (the set is labelled "AI + local").
5. On any failure (network, CORS, 401, bad JSON), the local result is used and a notice is shown.

---

## Folder structure

```
ai-study-reviewer/
├── index.html                  # Fonts, meta, root
├── package.json
├── vite.config.js              # ES2022 target for pdfjs-dist v4
├── tailwind.config.js          # Paper/ink academic palette, serif + sans fonts
├── postcss.config.js
├── .env.example                # LLM configuration template
├── public/
│   └── favicon.svg
└── src/
    ├── main.jsx
    ├── App.jsx                 # Shell: header, library sidebar, ingest ↔ workspace
    ├── index.css               # Tailwind layers, component classes, 3D flip utilities, print
    ├── data/
    │   └── sampleSets.js       # 3 built-in sample lecture notes
    ├── hooks/
    │   └── useStudyLibrary.js  # Library state + debounced localStorage persistence
    ├── services/
    │   ├── reviewerGenerator.js  # JSON schema, AI → validate → merge/fallback pipeline
    │   ├── localExtractor.js     # Deterministic offline generator
    │   ├── llmClient.js          # Anthropic / OpenAI-compatible fetch client + settings
    │   ├── tutorService.js       # Grounded AI tutor + offline intent-based tutor
    │   ├── fileParser.js         # PDF/DOCX/PPTX/TXT/MD/CSV/JSON → text; detects exported sets
    │   ├── officeParser.js       # DOCX + PPTX parsing (JSZip + DOMParser)
    │   ├── contentFilter.js      # Course title / code / admin-content detection and removal
    │   ├── questionBuilder.js    # Concise mixed-difficulty question templates + smart distractors
    │   ├── topicBuilder.js       # Splits material into topics
    │   ├── storage.js            # localStorage, quota handling, export/import
    │   ├── progress.js           # Mastery / quiz / recall metrics, weak spots
    │   ├── textStats.js          # Word/char counts, reading & study time
    │   └── textUtils.js          # Tokenising, sentence split, seeded RNG, fuzzy matching
    └── components/
        ├── layout/   Header.jsx · Sidebar.jsx
        ├── ingest/   NewSetView.jsx · Dropzone.jsx · SourceStats.jsx
        ├── workspace/Workspace.jsx · StudyGuide.jsx · Flashcards.jsx · PracticeQuiz.jsx · Tutor.jsx
        └── common/   Modal · Toast · ProgressBar · RichText · SettingsModal · PomodoroTimer · PrintableSummary
```

---

## Data shapes

**Reviewer** (what both engines produce after normalisation):

```json
{
  "title": "Cell Biology",
  "studyGuide": {
    "summary": "3–5 sentences…",
    "takeaways": ["…"],
    "sections": [{ "heading": "Cell Structure", "points": ["…"] }],
    "glossary": [{ "term": "Osmosis", "definition": "The diffusion of water…" }],
    "keyTerms": ["ATP", "organelles"]
  },
  "flashcards": [{ "id": "card_…", "front": "Osmosis", "back": "The diffusion of water…", "tag": "Definition" }],
  "quiz": [{ "id": "q_…", "question": "…?", "options": ["A", "B", "C", "D"], "answerIndex": 2, "explanation": "…" }],
  "cloze": [{ "id": "cz_…", "sentence": "_____ is the energy currency of the cell.", "answer": "ATP", "hint": "3 letters, starts with “A”" }]
}
```

**Export file:** `{ "schema": "ai-reviewer/study-set", "version": 1, "exportedAt": "…", "set": { …reviewer, source, progress, chat } }`

---

## Tips for the best local results

- Use headings (`# Topic` in Markdown, or short title lines in PDFs). They become the outline and card tags.
- Write definitions as `Term: definition`, `Term — definition` or `Term is a …`. They become glossary entries, flashcards and MCQs.
- Spell out acronyms once, e.g. `Central Processing Unit (CPU)`.
- Terse slide bullets give the local engine less to work with than full sentences; speaker notes help a lot, and an API key helps most.
- Scanned PDFs and image-only slides have no text layer. Run OCR first, or paste the text.

## Browser support

Recent versions of Chrome, Edge, Firefox and Safari (16.4+). pdf.js v4 needs modern JavaScript.
