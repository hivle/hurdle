"use strict";

/*
 * Solver for five-letter word puzzles.
 *
 * Keeps the words that fit every clue entered, then ranks possible next guesses by how much
 * information they are expected to give: a guess that splits the remaining words into many
 * small groups scores higher than one that leaves most of them together.
 */

const LEN = 5;
const MAX_ROWS = 8;
const RARE_WEIGHT = 0.2; // rarer words are less likely to be the answer
const BUDGET = 6e6; // most guess-vs-word comparisons to do in one go

const split = (s) => s.match(/.{5}/g);
const WORDS = [...split(COMMON), ...split(RARE)];
const N = WORDS.length;
const N_COMMON = COMMON.length / LEN;
const INDEX = new Map(WORDS.map((w, i) => [w, i]));
const WEIGHT = (i) => (i < N_COMMON ? 1 : RARE_WEIGHT);

const CODES = new Uint8Array(N * LEN);
WORDS.forEach((w, i) => { for (let k = 0; k < LEN; k++) CODES[i * LEN + k] = w.charCodeAt(k) - 97; });

const POW = [1, 3, 9, 27, 81];
const spare = new Int8Array(26);

/** Clue for guess word g against answer word a, as a base-3 number (0 miss, 1 near, 2 hit). */
function pattern(g, a) {
  const go = g * LEN, ao = a * LEN;
  let p = 0, greens = 0;
  spare.fill(0);
  for (let k = 0; k < LEN; k++) {
    if (CODES[go + k] === CODES[ao + k]) { p += 2 * POW[k]; greens |= 1 << k; }
    else spare[CODES[ao + k]]++;
  }
  for (let k = 0; k < LEN; k++) {
    if (greens & (1 << k)) continue;
    const c = CODES[go + k];
    if (spare[c] > 0) { spare[c]--; p += POW[k]; }
  }
  return p;
}

/** Indexes of all words that fit every row. rows: [{ word, marks: [0|1|2 x5] }] */
function candidates(rows) {
  let out = [];
  for (let i = 0; i < N; i++) out.push(i);
  for (const r of rows) {
    const g = INDEX.get(r.word);
    const want = r.marks.reduce((sum, m, k) => sum + m * POW[k], 0);
    out = out.filter((a) => pattern(g, a) === want);
  }
  return out;
}

/**
 * Aggressive ranking: only words that could be the answer, ordered by the chance of
 * finishing within two guesses (this one is right, or it leaves a group whose likeliest
 * word is right). Faster finishes on a good day, more long games on a bad one.
 * Returns [{ word, bits, left, fits, quick }] best first.
 */
function rankAggressive(cands, limit) {
  let sample = cands;
  if (cands.length * cands.length > BUDGET) {
    const keep = Math.floor(BUDGET / cands.length);
    const step = cands.length / keep;
    sample = Array.from({ length: keep }, (_, j) => cands[Math.floor(j * step)]);
  }
  const total = sample.reduce((sum, i) => sum + WEIGHT(i), 0);
  const scale = cands.length / sample.length;
  const weights = new Float64Array(243);
  const heaviest = new Float64Array(243);
  const counts = new Uint32Array(243);
  const out = [];
  // Everyday words are far likelier answers, so guess only those while any remain.
  const everyday = cands.filter((i) => i < N_COMMON);
  for (const g of everyday.length ? everyday : cands) {
    weights.fill(0);
    heaviest.fill(0);
    counts.fill(0);
    for (const a of sample) {
      const p = pattern(g, a);
      const w = WEIGHT(a);
      weights[p] += w;
      counts[p]++;
      if (w > heaviest[p]) heaviest[p] = w;
    }
    let bits = 0, left = 0, quick = WEIGHT(g);
    for (let p = 0; p < 243; p++) {
      if (!counts[p]) continue;
      const share = weights[p] / total;
      bits -= share * Math.log2(share);
      if (p !== 242) { left += share * counts[p] * scale; quick += heaviest[p]; }
    }
    quick = Math.min(1, quick / total / scale);
    out.push({ word: WORDS[g], bits, left, fits: true, quick, score: quick + bits / 1000 });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit);
}

/** Rank next guesses. Returns [{ word, bits, left, fits }] best first. */
function rank(cands, limit, aggressive) {
  if (cands.length <= 2) {
    const likeliest = cands.slice().sort((a, b) => WEIGHT(b) - WEIGHT(a));
    return likeliest.map((i) => ({ word: WORDS[i], bits: cands.length === 2 ? 1 : 0, left: 1, fits: true }));
  }
  if (aggressive) return rankAggressive(cands, limit);
  // Keep the work bounded: with many words left, only try common words as guesses and
  // judge them against an evenly spaced sample of the remaining words.
  let guessCount = N;
  let sample = cands;
  if (N * cands.length > BUDGET) {
    guessCount = N_COMMON;
    const keep = Math.max(200, Math.floor(BUDGET / guessCount));
    if (cands.length > keep) {
      const step = cands.length / keep;
      sample = Array.from({ length: keep }, (_, j) => cands[Math.floor(j * step)]);
    }
  }
  const inPlay = new Set(cands);
  const total = sample.reduce((sum, i) => sum + WEIGHT(i), 0);
  const scale = cands.length / sample.length;
  const weights = new Float64Array(243);
  const counts = new Uint32Array(243);
  const out = [];
  for (let g = 0; g < guessCount; g++) {
    weights.fill(0);
    counts.fill(0);
    for (const a of sample) {
      const p = pattern(g, a);
      weights[p] += WEIGHT(a);
      counts[p]++;
    }
    let bits = 0, left = 0;
    for (let p = 0; p < 243; p++) {
      if (!counts[p]) continue;
      const share = weights[p] / total;
      bits -= share * Math.log2(share);
      if (p !== 242) left += share * counts[p] * scale;
    }
    const fits = inPlay.has(g);
    // A guess that could itself be the answer is worth a little extra.
    const score = bits + (fits ? WEIGHT(g) / total : 0);
    out.push({ word: WORDS[g], bits, left, fits, score });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit);
}

// Best opening guesses, worked out ahead of time against the full word list.
const OPENERS = [
  { word: "tares", bits: 6.225, left: 341.3, fits: true },
  { word: "lares", bits: 6.175, left: 325.1, fits: true },
  { word: "rales", bits: 6.156, left: 326.4, fits: true },
  { word: "rates", bits: 6.137, left: 349.8, fits: true },
  { word: "tales", bits: 6.106, left: 366.3, fits: true },
  { word: "ranes", bits: 6.098, left: 343.3, fits: true },
  { word: "arles", bits: 6.084, left: 351, fits: true },
  { word: "nares", bits: 6.08, left: 343.6, fits: true },
  { word: "salet", bits: 6.076, left: 375.5, fits: true },
  { word: "teras", bits: 6.076, left: 383.8, fits: true },
];

/* ---------- interface ---------- */

if (typeof document !== "undefined") {
  const NAMES = ["miss", "near", "hit"];
  const rowsEl = document.getElementById("rows");
  const statusEl = document.getElementById("status");
  const suggestEl = document.getElementById("suggest");
  const fitsEl = document.getElementById("fits");
  const form = document.getElementById("entry");
  const input = document.getElementById("word");
  let rows = [];
  let aggressive = false;
  try { aggressive = localStorage.getItem("hurdle-solver-mode") === "aggressive"; } catch (e) { /* no storage */ }
  const safeBtn = document.getElementById("mode-safe");
  const boldBtn = document.getElementById("mode-bold");
  const noteEl = document.getElementById("mode-note");

  function setMode(on) {
    aggressive = on;
    try { localStorage.setItem("hurdle-solver-mode", on ? "aggressive" : "safe"); } catch (e) { /* no storage */ }
    update();
  }

  function addGuess(word) {
    word = word.trim().toLowerCase();
    if (!/^[a-z]{5}$/.test(word)) return "Enter a five-letter word.";
    if (!INDEX.has(word)) return "“" + word.toUpperCase() + "” isn't in my word list.";
    if (rows.length >= MAX_ROWS) return "That's the most guesses I can track. Remove one with \u00d7 to add another.";
    rows.push({ word, marks: guessMarks(word) });
    return "";
  }

  /** Colours a new guess from what earlier rows already showed, so only new letters need tapping. */
  function guessMarks(word) {
    const spot = {};
    const present = new Set();
    for (const r of rows) {
      r.marks.forEach((m, k) => {
        if (m === 2) spot[k] = r.word[k];
        if (m === 1) present.add(r.word[k]);
      });
    }
    return [...word].map((ch, k) => (spot[k] === ch ? 2 : present.has(ch) ? 1 : 0));
  }

  /** Copies the board from the game in progress on this device, if there is one. */
  function loadGame() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem("hurdle-live")); } catch (e) { /* no storage */ }
    const played = saved && Array.isArray(saved.rows) ? saved.rows.filter((r) => INDEX.has(r.guess) && /^[gyx]{5}$/.test(r.pattern)) : [];
    if (played.length === 0) return "No game in progress to load.";
    rows = played.slice(0, MAX_ROWS).map((r) => ({ word: r.guess, marks: [...r.pattern].map((c) => "xyg".indexOf(c)) }));
    return "";
  }

  function render() {
    rowsEl.innerHTML = "";
    rows.forEach((r, ri) => {
      const row = document.createElement("div");
      row.className = "row with-remove";
      r.marks.forEach((m, k) => {
        const t = document.createElement("button");
        t.type = "button";
        t.className = "tile " + NAMES[m];
        t.textContent = r.word[k];
        t.setAttribute("aria-label", r.word[k] + ", " + NAMES[m] + ". Tap to change.");
        t.addEventListener("click", () => { r.marks[k] = (m + 1) % 3; update(); });
        row.appendChild(t);
      });
      const x = document.createElement("button");
      x.type = "button";
      x.className = "remove";
      x.textContent = "×";
      x.setAttribute("aria-label", "Remove " + r.word);
      x.addEventListener("click", () => { rows.splice(ri, 1); update(); });
      row.appendChild(x);
      rowsEl.appendChild(row);
    });
  }

  function update(note) {
    render();
    safeBtn.setAttribute("aria-pressed", String(!aggressive));
    boldBtn.setAttribute("aria-pressed", String(aggressive));
    noteEl.textContent = aggressive
      ? "Only guesses that could be the answer, picked for the best shot at a quick finish. More risk of a long game."
      : "Guesses that narrow the list fastest, even if they can't be the answer. Steadier.";
    const cands = candidates(rows);
    const top = rows.length === 0 ? OPENERS : rank(cands, 10, aggressive);

    if (note) statusEl.textContent = note;
    else if (cands.length === 0) statusEl.textContent = "No words fit these clues. Check the colours on each row.";
    else if (cands.length === 1) statusEl.textContent = "Only one word fits.";
    else if (rows.length === 0) statusEl.textContent = "Start with one of these openers, or add the guess you already made.";
    else statusEl.textContent = cands.length + " words still fit.";

    suggestEl.innerHTML = "";
    for (const s of top) {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pick";
      b.textContent = s.word;
      b.addEventListener("click", () => update(addGuess(s.word)));
      const info = document.createElement("span");
      info.className = "info";
      info.textContent = cands.length <= 2
        ? "could be the answer"
        : s.quick !== undefined
        ? Math.round(s.quick * 100) + "% to finish in two"
        : "leaves about " + (s.left < 10 ? s.left.toFixed(1) : Math.round(s.left)) + (s.fits ? " · could be the answer" : "");
      li.append(b, info);
      suggestEl.appendChild(li);
    }

    const shown = cands.slice(0, 80).map((i) => WORDS[i]).join("  ");
    fitsEl.textContent = cands.length === 0 ? "None." : shown + (cands.length > 80 ? "  … and " + (cands.length - 80) + " more" : "");
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const err = addGuess(input.value);
    if (!err) input.value = "";
    update(err);
    input.focus();
  });

  safeBtn.addEventListener("click", () => setMode(false));
  boldBtn.addEventListener("click", () => setMode(true));
  document.getElementById("load").addEventListener("click", () => {
    const err = loadGame();
    update(err || "Loaded " + rows.length + (rows.length === 1 ? " guess" : " guesses") + " from your game.");
  });

  // Open with the game's board already filled in when there is one.
  update(loadGame() ? "" : "Loaded your game. New guesses are coloured from what's already known.");
}
