"use strict";

/*
 * Hurdle — a word game that cannot be won.
 *
 * There is no secret word. The game keeps every word that still fits the
 * clues it has given so far. For each guess it groups those words by the clue
 * they would produce, throws away the "all correct" group, and picks the most
 * encouraging-looking group that still leaves enough words to dodge the
 * remaining guesses. The word shown at the end fits every clue on the board.
 *
 * If the player corners it down to a single word anyway, it picks a new word
 * and recolours the earlier rows to match.
 */

const LEN = 5;
const TRIES = 7;
const REVEAL_MS = 220;

// Minimum weight of words to keep in play, indexed by guesses left after this one.
const KEEP = [0, 2, 5, 12, 25, 50, 100];
const RARE_WEIGHT = 0.2;

const split = (s) => s.match(/.{5}/g);
const WORDS = [
  ...split(COMMON).map((w) => ({ w, common: true })),
  ...split(RARE).map((w) => ({ w, common: false })),
];
const VALID = new Set(WORDS.map((e) => e.w));

/** Clue for `guess` if the answer were `answer`: g = right spot, y = wrong spot, x = absent. */
function clue(guess, answer) {
  const out = Array(LEN).fill("x");
  const spare = {};
  for (let i = 0; i < LEN; i++) {
    if (guess[i] === answer[i]) out[i] = "g";
    else spare[answer[i]] = (spare[answer[i]] || 0) + 1;
  }
  for (let i = 0; i < LEN; i++) {
    if (out[i] === "x" && spare[guess[i]] > 0) {
      out[i] = "y";
      spare[guess[i]]--;
    }
  }
  return out.join("");
}

const count = (s, ch) => s.split(ch).length - 1;
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];

/**
 * Decide what to tell the player.
 * Returns { pattern, pool, cheated, rows } where rows is the (possibly rewritten) history.
 */
function respond(guess, pool, rows) {
  const turn = rows.length + 1;
  const left = TRIES - turn;

  const buckets = new Map();
  for (const e of pool) {
    const p = clue(guess, e.w);
    if (p === "ggggg") continue;
    let b = buckets.get(p);
    if (!b) buckets.set(p, (b = { pattern: p, words: [], weight: 0 }));
    b.words.push(e);
    b.weight += e.common ? 1 : RARE_WEIGHT;
  }

  if (buckets.size === 0) return changeMind(guess, rows);

  const all = [...buckets.values()];
  let options = all.filter((b) => b.weight >= KEEP[left]);
  if (options.length === 0) {
    const max = Math.max(...all.map((b) => b.weight));
    options = all.filter((b) => b.weight === max);
  }

  // Hope grows over the game: allow roughly two more "right spot" letters every three turns, up to four.
  const cap = Math.min(4, Math.ceil((turn * 2) / 3));
  const score = (b) => {
    const g = count(b.pattern, "g");
    const y = count(b.pattern, "y");
    return g > cap ? -1 : 3 * g + y;
  };
  options.sort((a, b) => score(b) - score(a) || b.weight - a.weight);
  // The last guess always gets the most agonising clue. Earlier ones are drawn at random
  // from the best few, favouring the more colourful, so the same guess doesn't always
  // get the same answer.
  let pick = options[0];
  if (left > 0) {
    const top = options.filter((b) => score(b) > 0).slice(0, 8);
    let roll = Math.random() * top.reduce((sum, b) => sum + score(b), 0);
    for (const b of top) {
      roll -= score(b);
      if (roll < 0) { pick = b; break; }
    }
  }

  return {
    pattern: pick.pattern,
    pool: pick.words,
    cheated: false,
    rows: [...rows, { guess, pattern: pick.pattern }],
  };
}

/**
 * The player found the only word left. Pick a different one and rewrite history to fit it.
 * Tries a sample of replacement words and prefers one that leaves enough other words in
 * play to keep dodging, then the one that keeps the board most colourful.
 */
function changeMind(guess, rows) {
  const guesses = [...rows.map((r) => r.guess), guess];
  const used = new Set(guesses);
  const left = TRIES - guesses.length;
  const free = WORDS.filter((e) => !used.has(e.w));

  // Candidates: the words closest to the latest guess, plus a random sample.
  const near = (e) => {
    const p = clue(guess, e.w);
    return 10 * count(p, "g") + 2 * count(p, "y") + (e.common ? 1 : 0);
  };
  const candidates = [...free].sort((a, b) => near(b) - near(a)).slice(0, 20);
  for (let i = 0; i < 60; i++) candidates.push(pickOne(free));

  let best = null;
  for (const e of candidates) {
    const newRows = guesses.map((g) => ({ guess: g, pattern: clue(g, e.w) }));
    const pool = free.filter((f) => newRows.every((r) => clue(r.guess, f.w) === r.pattern));
    const weight = pool.reduce((sum, f) => sum + (f.common ? 1 : RARE_WEIGHT), 0);
    const colour = newRows.reduce((sum, r) => sum + 3 * count(r.pattern, "g") + count(r.pattern, "y"), 0);
    const safe = Math.min(weight, KEEP[left]);
    if (!best || safe > best.safe || (safe === best.safe && colour > best.colour)) {
      best = { safe, colour, newRows, pool };
    }
  }
  return {
    pattern: best.newRows[best.newRows.length - 1].pattern,
    pool: best.pool,
    cheated: true,
    rows: best.newRows,
  };
}

/* ---------- interface ---------- */

const NAMES = { g: "hit", y: "near", x: "miss" };
const TAUNTS = {
  0: ["Nothing. A bold start.", "Not one letter. Impressive, in a way."],
  1: ["A flicker of hope.", "You're on the board."],
  2: ["Getting warmer.", "Now we're talking."],
  3: ["Ooh. Close.", "You can feel it, can't you?"],
  4: ["SO close. One letter!", "Agonising. Just one more letter."],
};
const LOSSES = [
  "Unlucky! The word was <strong>%</strong>.",
  "So close. It was <strong>%</strong> all along.",
  "The word was <strong>%</strong>. Honest.",
];

const boardEl = document.getElementById("board");
const keysEl = document.getElementById("keys");
const msgEl = document.getElementById("message");
const againEl = document.getElementById("again");

let pool, rows, current, busy, over;

const say = (html) => { msgEl.innerHTML = html; };

function loadStats() {
  let played = 0;
  try { played = parseInt(localStorage.getItem("hurdle-played"), 10) || 0; } catch (e) { /* storage unavailable */ }
  document.getElementById("stat-played").textContent = played;
  return played;
}
function bumpStats() {
  const played = loadStats() + 1;
  try { localStorage.setItem("hurdle-played", played); } catch (e) { /* storage unavailable */ }
  document.getElementById("stat-played").textContent = played;
}

function buildBoard() {
  boardEl.innerHTML = "";
  for (let r = 0; r < TRIES; r++) {
    const row = document.createElement("div");
    row.className = "row";
    for (let c = 0; c < LEN; c++) {
      const t = document.createElement("div");
      t.className = "tile";
      row.appendChild(t);
    }
    boardEl.appendChild(row);
  }
}

function buildKeys() {
  keysEl.innerHTML = "";
  for (const line of ["qwertyuiop", "asdfghjkl", ">zxcvbnm<"]) {
    const kr = document.createElement("div");
    kr.className = "krow";
    for (const ch of line) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "key";
      if (ch === ">") { b.textContent = "enter"; b.dataset.key = "Enter"; b.classList.add("wide"); }
      else if (ch === "<") { b.textContent = "del"; b.dataset.key = "Backspace"; b.classList.add("wide"); b.setAttribute("aria-label", "Delete"); }
      else { b.textContent = ch; b.dataset.key = ch; }
      kr.appendChild(b);
    }
    keysEl.appendChild(kr);
  }
}

const tileAt = (r, c) => boardEl.children[r].children[c];

function drawCurrent() {
  const r = rows.length;
  for (let c = 0; c < LEN; c++) {
    const t = tileAt(r, c);
    const ch = current[c] || "";
    if (t.textContent !== ch && ch) {
      t.classList.remove("pop");
      void t.offsetWidth;
      t.classList.add("pop");
    }
    t.textContent = ch;
    t.className = "tile" + (ch ? " filled" : "") + (t.classList.contains("pop") ? " pop" : "");
  }
}

function paintTile(r, c, letter, state, delay) {
  const t = tileAt(r, c);
  t.className = "tile filled reveal";
  t.style.animationDelay = delay + "ms";
  setTimeout(() => {
    t.textContent = letter;
    t.classList.remove("hit", "near", "miss", "filled");
    t.classList.add(NAMES[state]);
    t.setAttribute("aria-label", letter + ", " + NAMES[state]);
  }, delay + 190);
}

function paintKeys() {
  const rank = { x: 1, y: 2, g: 3 };
  const best = {};
  for (const { guess, pattern } of rows) {
    for (let i = 0; i < LEN; i++) {
      if (!best[guess[i]] || rank[pattern[i]] > rank[best[guess[i]]]) best[guess[i]] = pattern[i];
    }
  }
  for (const b of keysEl.querySelectorAll(".key")) {
    b.classList.remove("hit", "near", "miss");
    const s = best[b.dataset.key];
    if (s) b.classList.add(NAMES[s]);
  }
}

function shake() {
  const row = boardEl.children[rows.length];
  row.classList.remove("shake");
  void row.offsetWidth;
  row.classList.add("shake");
}

function submit() {
  if (current.length < LEN) { say("Five letters, please."); shake(); return; }
  if (!VALID.has(current)) { say("That's not a word I know."); shake(); return; }
  if (rows.some((r) => r.guess === current)) { say("You already tried that one."); shake(); return; }

  const guess = current;
  const before = rows;
  const res = respond(guess, pool, rows);
  pool = res.pool;
  rows = res.rows;
  current = "";
  busy = true;

  const r = rows.length - 1;
  let wait = 0;
  if (res.cheated) {
    // Rewrite every earlier row that no longer matches the new word.
    before.forEach((old, i) => {
      if (old.pattern === rows[i].pattern) return;
      for (let c = 0; c < LEN; c++) paintTile(i, c, old.guess[c], rows[i].pattern[c], wait + c * 60);
      wait += 300;
    });
  }
  for (let c = 0; c < LEN; c++) paintTile(r, c, guess[c], res.pattern[c], wait + c * REVEAL_MS);

  setTimeout(() => {
    busy = false;
    paintKeys();
    if (rows.length === TRIES) return finish();
    if (res.cheated) say("Hm. On reflection, I was thinking of a different word.");
    else {
      const greens = count(res.pattern, "g");
      const level = greens === 0 && res.pattern.includes("y") ? 1 : greens;
      say(pickOne(TAUNTS[level] || TAUNTS[4]));
    }
  }, wait + LEN * REVEAL_MS + 250);
}

function finish() {
  over = true;
  const commons = pool.filter((e) => e.common);
  const answer = pickOne(commons.length ? commons : pool).w;
  say(pickOne(LOSSES).replace("%", answer));
  bumpStats();
  againEl.hidden = false;
}

function press(key) {
  if (busy || over) return;
  if (key === "Enter") return submit();
  if (key === "Backspace") { current = current.slice(0, -1); return drawCurrent(); }
  if (/^[a-z]$/i.test(key) && current.length < LEN) {
    current += key.toLowerCase();
    drawCurrent();
  }
}

function start() {
  pool = WORDS;
  rows = [];
  current = "";
  busy = false;
  over = false;
  buildBoard();
  paintKeys();
  againEl.hidden = true;
  say("Type a word and press Enter.");
}

document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "Enter" && e.target instanceof HTMLButtonElement) return; // let the button's click handle it
  press(e.key);
});
keysEl.addEventListener("click", (e) => {
  const b = e.target.closest(".key");
  if (b) { press(b.dataset.key); b.blur(); }
});
againEl.addEventListener("click", start);

buildKeys();
loadStats();
start();
