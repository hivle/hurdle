"use strict";

/*
 * Hurdle — a word game that is very hard, but not impossible, to win.
 *
 * There is no secret word. The game keeps every word that still fits the
 * clues it has given so far. For each guess it groups those words by the clue
 * they would produce, throws away the "all correct" group, and picks a group
 * that still leaves enough words to dodge the remaining guesses. The first two
 * clues look like an honest game; later ones lean encouraging. The word shown
 * at the end always fits every clue on the board.
 *
 * If the player corners it down to a single word, it sometimes gives up (see MERCY).
 * Otherwise it invents an answer that is not in the dictionary and re-invents it on every
 * guess after. It also gives in when the guess is the only thing left that fits the board,
 * or when all 26 letters have been typed, four positions are locked in green and no other
 * real word fits.
 */

const LEN = 5;
const TRIES = 6;
// How often a made-up answer is drawn from everything that fits instead of hugging the guess.
const DODGE = 1;
// Chance the game gives up when cornered, by guesses still to spare (0, 1, 2, 3 or more).
const MERCY = [0, 0.35, 1, 1];
// How often a dodge goes further and picks the answer that gives away the least.
const HIDE = 0.75;
const REVEAL_MS = 220;

// Minimum weight of words to keep in play, indexed by guesses left after this one.
const KEEP = [0, 1, 3, 6, 12, 25, 50];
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
 * Returns { pattern, pool, fake, exhausted, rows }. `fake` is set once the game has had to
 * invent an answer; `exhausted` is true on the turn that happens.
 */
function respond(guess, pool, rows, fake) {
  if (beaten(guess, rows)) {
    return { pattern: "ggggg", pool: [], fake: guess, won: true, exhausted: false, rows: [...rows, { guess, pattern: "ggggg" }] };
  }
  // Once the answer is a made-up word, keep re-inventing it around each new guess.
  if (fake) return inventWord(guess, rows, fake);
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

  if (buckets.size === 0) {
    // Cornered: this guess is the last real word that fits. The earlier it happens, the more
    // likely the game gives up; otherwise it slips away with a made-up word.
    if (pool.length > 0 && Math.random() < MERCY[Math.min(left, 3)]) {
      return { pattern: "ggggg", pool: [], fake: guess, won: true, exhausted: false, rows: [...rows, { guess, pattern: "ggggg" }] };
    }
    return inventWord(guess, rows, null);
  }

  const all = [...buckets.values()];
  let options = all.filter((b) => b.weight >= KEEP[left]);
  if (options.length === 0) {
    const max = Math.max(...all.map((b) => b.weight));
    options = all.filter((b) => b.weight === max);
  }

  // Hope grows over the game: at most two "right spot" letters on the first two guesses, three on the next two, then four.
  const cap = Math.min(4, 1 + Math.ceil(turn / 2));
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
  // A guess that finishes the alphabet is fishing for green spots: give away as few as possible.
  if (left > 0 && alphabetDone(rows, guess)) {
    const locksAfter = (b) => lockedSpots([...rows, { guess, pattern: b.pattern }]);
    const fewest = Math.min(...options.map(locksAfter));
    const quiet = options.filter((b) => locksAfter(b) === fewest);
    quiet.sort((x, y) => y.weight - x.weight);
    return { pattern: quiet[0].pattern, pool: quiet[0].words, fake: null, exhausted: false, rows: [...rows, { guess, pattern: quiet[0].pattern }] };
  }
  if (turn <= 2) {
    // The opening looks like an honest game: each clue comes up about as often as it would
    // against a real hidden word, leaning a little kind, and a little kinder on the second guess.
    const chance = (b) => b.weight * (score(b) < 0 ? 1 : 1 + score(b) / (turn === 1 ? 1.5 : 1));
    let roll = Math.random() * options.reduce((sum, b) => sum + chance(b), 0);
    for (const b of options) {
      roll -= chance(b);
      if (roll < 0) { pick = b; break; }
    }
  } else if (left > 0) {
    // An all-grey clue (score 0) stays possible, just unlikely.
    const top = options.filter((b) => score(b) > 0).slice(0, 7);
    const grey = options.find((b) => score(b) === 0);
    if (grey) top.push(grey);
    const chance = (b) => score(b) * score(b) + 0.25;
    let roll = Math.random() * top.reduce((sum, b) => sum + chance(b), 0);
    for (const b of top) {
      roll -= chance(b);
      if (roll < 0) { pick = b; break; }
    }
  }

  return {
    pattern: pick.pattern,
    pool: pick.words,
    fake: null,
    exhausted: false,
    rows: [...rows, { guess, pattern: pick.pattern }],
  };
}

// Every three-letter run (including word start and end) seen in a common word. A made-up
// word built only from these runs reads like English.
const RUNS = new Set();
for (const e of WORDS) {
  if (!e.common) continue;
  const padded = "^" + e.w + "$";
  for (let i = 0; i + 3 <= padded.length; i++) RUNS.add(padded.slice(i, i + 3));
}
function soundsReal(word) {
  const padded = "^" + word + "$";
  for (let i = 0; i + 3 <= padded.length; i++) if (!RUNS.has(padded.slice(i, i + 3))) return false;
  return true;
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyz";

/** Every string made by changing exactly one letter of `word`. */
function oneOff(word) {
  const out = [];
  for (let i = 0; i < LEN; i++) {
    for (const ch of ALPHABET) {
      if (ch !== word[i]) out.push(word.slice(0, i) + ch + word.slice(i + 1));
    }
  }
  return out;
}

/**
 * Every five-letter string that fits all the clues in `rows`, or null when there are too
 * many to list (which only happens while the board still says very little).
 *
 * Works out which letters each position can still hold, then checks every combination
 * against the clues in full.
 */
function everythingThatFits(rows, limit) {
  const slots = Array.from({ length: LEN }, () => new Set(ALPHABET));
  for (const { guess, pattern } of rows) {
    for (let i = 0; i < LEN; i++) {
      const ch = guess[i];
      if (pattern[i] === "g") { slots[i] = new Set(slots[i].has(ch) ? ch : ""); continue; }
      slots[i].delete(ch);
      // Grey with no green or orange copy of the letter in this row: it is nowhere in the word.
      const elsewhere = [...guess].some((c, k) => c === ch && pattern[k] !== "x");
      if (pattern[i] === "x" && !elsewhere) for (const slot of slots) slot.delete(ch);
    }
  }
  if (slots.reduce((n, slot) => n * slot.size, 1) > limit) return null;

  const out = [];
  const build = (prefix) => {
    if (prefix.length === LEN) {
      if (rows.every((r) => clue(r.guess, prefix) === r.pattern)) out.push(prefix);
      return;
    }
    for (const ch of slots[prefix.length]) build(prefix + ch);
  };
  build("");
  return out;
}

/** How many positions have shown green in some row. */
function lockedSpots(rows) {
  const locked = new Set();
  for (const r of rows) for (let i = 0; i < LEN; i++) if (r.pattern[i] === "g") locked.add(i);
  return locked.size;
}

function alphabetDone(rows, guess) {
  // "Done" from 24 letters on, so the guard is already up for the guess before the last letters go in.
  return new Set(rows.map((r) => r.guess).join("") + guess).size >= 24;
}

/**
 * The player has typed all 26 letters somewhere on the board and has at least four positions
 * locked in green, so the last open spot has no letter left to hide behind.
 */
function outOfLetters(rows, guess) {
  const typed = new Set(guess);
  const locked = new Set();
  for (const r of rows) {
    for (let i = 0; i < LEN; i++) {
      typed.add(r.guess[i]);
      if (r.pattern[i] === "g") locked.add(i);
    }
  }
  return typed.size === 26 && locked.size >= 4;
}

/**
 * The player has won: the alphabet is used up, four spots are green, the guess fits
 * every clue, and no other real word does. Made-up words are no escape at this point.
 */
function beaten(guess, rows) {
  if (!outOfLetters(rows, guess)) return false;
  const fits = (word) => rows.every((r) => clue(r.guess, word) === r.pattern);
  if (!fits(guess)) return false;
  const used = new Set(rows.map((r) => r.guess));
  return !WORDS.some((e) => e.w !== guess && !used.has(e.w) && fits(e.w));
}

/**
 * The player has run the dictionary dry. Make up an answer that isn't a word, and make up
 * a new one on every later guess. On the last guess it hugs the guess, so the loss lands one
 * letter short; before that it dodges (see DODGE and HIDE).
 *
 * The made-up answer is never something the player has typed and fits every clue on the
 * board. When no made-up word fits, the game falls back on a real word that does, and if
 * the guess is the only thing left that fits, the player wins.
 */
function inventWord(guess, rows, prevFake) {
  const used = new Set(rows.map((r) => r.guess).concat(guess));
  const allowed = (word) => !VALID.has(word) && !used.has(word);

  if (beaten(guess, rows)) {
    return { pattern: "ggggg", pool: [], fake: guess, won: true, exhausted: false, rows: [...rows, { guess, pattern: "ggggg" }] };
  }

  let options = everythingThatFits(rows, 150000);
  if (options) {
    options = options.filter(allowed);
    if (options.length === 0) {
      // No made-up word fits. Never contradict the board: fall back on a real word that
      // still fits, and if the guess itself is the only thing left, the player has won.
      const fits = (word) => rows.every((r) => clue(r.guess, word) === r.pattern);
      const real = WORDS.filter((e) => !used.has(e.w) && fits(e.w));
      if (real.length > 0) {
        const answer = pickOne(real).w;
        const pattern = clue(guess, answer);
        const left = real.filter((e) => clue(guess, e.w) === pattern);
        return { pattern, pool: left, fake: null, exhausted: false, rows: [...rows, { guess, pattern }] };
      }
      if (fits(guess)) {
        return { pattern: "ggggg", pool: [], fake: guess, won: true, exhausted: false, rows: [...rows, { guess, pattern: "ggggg" }] };
      }
      options = null;
    }
  }
  if (!options) {
    // Too early to list everything (or nothing fits): look near the guess instead.
    const near = new Set(oneOff(guess));
    for (const w of [...near]) for (const v of oneOff(w)) near.add(v);
    if (prevFake) near.add(prevFake);
    const nearby = [...near].filter(allowed);
    const fit = (word) => rows.filter((r) => clue(r.guess, word) === r.pattern).length;
    const most = Math.max(...nearby.map(fit));
    options = nearby.filter((word) => fit(word) === most);
  }

  // Among what's left: reads like English first, then shares the most letters with the guess.
  let best = [];
  let bestScore = -1;
  for (const word of options) {
    const p = clue(guess, word);
    const score = (soundsReal(word) && !/(.)\1\1/.test(word) ? 100 : 0) + 10 * count(p, "g") + count(p, "y");
    if (score > bestScore) { bestScore = score; best = []; }
    if (score === bestScore) best.push(word);
  }
  // Before the last guess the game sometimes dodges: any answer that fits, not the nearest one,
  // so a made-up guess cannot be relied on to light up four spots.
  const dodge = rows.length < TRIES - 1 && Math.random() < DODGE;
  let from = best;
  if (dodge) {
    from = options;
    if (alphabetDone(rows, guess) || Math.random() < HIDE) {
      // Hide: of everything that fits, the answers that light up the fewest spots.
      const fewest = Math.min(...options.map((w) => count(clue(guess, w), "g")));
      from = options.filter((w) => count(clue(guess, w), "g") === fewest);
    }
  }
  const fake = options.includes(prevFake) ? prevFake : pickOne(from);
  const pattern = clue(guess, fake);
  return { pattern, pool: [], fake, exhausted: !prevFake, rows: [...rows, { guess, pattern }] };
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

const faceEl = document.getElementById("face");

/** Only the grinning troll offers the solver. */
function setFace(mood) {
  faceEl.hidden = !mood;
  faceEl.dataset.mood = mood || "";
  for (const child of faceEl.children) child.hidden = child.dataset.mood !== mood;
}

let pool, rows, fake, current, busy, over;

/* ---------- telling the site ---------- */

const GAME_ID = "hurdle";

// Tells the page around the game (the site's game player), if any, what happens: for its commentary.
function tellSite(event, detail) {
  if (window.parent === window) return; // (played in a tab of its own: no one to tell)
  try { window.parent.postMessage({ type: "game-event", game: GAME_ID, event: event, detail: detail || {} }, location.origin); } catch (e) { /* nothing to tell */ }
}

const COLOURS = { g: "green", y: "yellow", x: "grey" };
const shown = ({ guess, pattern }) => guess.toUpperCase() + ": " + [...pattern].map((p) => COLOURS[p]).join(" ");

/** The board in words: every guess so far with its colours. Never more than the player can see. */
function boardState() {
  if (rows.length === 0) return "No guesses yet. " + TRIES + " tries to go.";
  return "Guesses so far (" + rows.length + " of " + TRIES + "): " + rows.map(shown).join("; ") + ".";
}

const say = (html) => { msgEl.innerHTML = html; };

function loadStat(name) {
  // Keep counting in this tab when the browser blocks storage.
  let n = Number(document.getElementById("stat-" + name).textContent) || 0;
  try { n = parseInt(localStorage.getItem("hurdle-" + name), 10) || 0; } catch (e) { /* storage unavailable */ }
  document.getElementById("stat-" + name).textContent = n;
  return n;
}
function bumpStat(name) {
  const n = loadStat(name) + 1;
  try { localStorage.setItem("hurdle-" + name, n); } catch (e) { /* storage unavailable */ }
  document.getElementById("stat-" + name).textContent = n;
  return n;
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
  if (rows.some((r) => r.guess === current)) { say("You already tried that one."); shake(); return; }
  if (!VALID.has(current) && !canBluff(current)) { say("That's not a word I know."); shake(); return; }

  const guess = current;
  // A made-up guess skips the dictionary and goes straight to a made-up answer.
  const res = VALID.has(guess) ? respond(guess, pool, rows, fake) : inventWord(guess, rows, fake);
  pool = res.pool;
  rows = res.rows;
  fake = res.fake;
  current = "";
  busy = true;
  save();

  const r = rows.length - 1;
  for (let c = 0; c < LEN; c++) paintTile(r, c, guess[c], res.pattern[c], c * REVEAL_MS);

  setTimeout(() => {
    busy = false;
    paintKeys();
    if (res.won) return finishWon(guess);
    if (res.exhausted) setFace("smug");
    if (rows.length === TRIES) return finish();
    tellSite("progress", { guess: rows.length, text: "Guess " + rows.length + " of " + TRIES + ": " + shown(rows[r]), state: boardState() });
    if (res.exhausted) {
      say(count(res.pattern, "g") === 4 ? "Ooh. One letter off. Problem?" : "Ooh. Not quite. Problem?");
      return save();
    }
    const greens = count(res.pattern, "g");
    const level = greens === 0 && res.pattern.includes("y") ? 1 : greens;
    say(pickOne(TAUNTS[level] || TAUNTS[4]));
    save();
  }, LEN * REVEAL_MS + 250);
}

/**
 * Whether to accept a guess that isn't in the dictionary. Allowed once the answer is already
 * made up, or when the player has all but run out of ordinary words (three or fewer common
 * ones still fit) and their guess fits every clue on the board, so they are never stuck.
 */
function canBluff(guess) {
  if (fake) return true;
  if (rows.length === 0) return false;
  if (pool.filter((e) => e.common).length > 3) return false;
  return rows.every((r) => clue(r.guess, guess) === r.pattern);
}

function finish() {
  over = true;
  let answer = fake;
  if (fake) {
    say("The word was <strong>" + fake + "</strong>. It's a real word. Look it up.");
  } else {
    const commons = pool.filter((e) => e.common);
    answer = pickOne(commons.length ? commons : pool).w;
    say(pickOne(LOSSES).replace("%", answer));
  }
  const played = bumpStat("played");
  tellSite("over", { result: "lose", answer: answer, played: played, won: loadStat("won"), text: "Out of guesses after " + TRIES + " tries. The word was " + answer.toUpperCase() + ".", state: boardState() });
  againEl.textContent = "Play again";
  save();
}

/** The game ran out of made-up answers that fit the board. */
function finishWon(word) {
  over = true;
  say("Fine. <strong>" + word + "</strong>. You win. I'm out of excuses.");
  const played = bumpStat("played");
  const wins = bumpStat("won");
  setFace(wins % 2 ? "deadpan" : "frown");
  tellSite("over", { result: "win", score: rows.length, played: played, won: wins, text: "Won with " + word.toUpperCase() + " in " + rows.length + (rows.length === 1 ? " guess" : " guesses") + ".", state: boardState() });
  againEl.textContent = "Play again";
  save();
}

// Pressing A five times in a row reveals the link to the solver.
let aStreak = 0;
function press(key) {
  aStreak = /^a$/i.test(key) ? aStreak + 1 : 0;
  if (aStreak >= 5) document.getElementById("secret").hidden = false;
  if (busy || over) return;
  if (key === "Enter") return submit();
  if (key === "Backspace") { current = current.slice(0, -1); drawCurrent(); return save(); }
  if (/^[a-z]$/i.test(key) && current.length < LEN) {
    current += key.toLowerCase();
    drawCurrent();
    save();
  }
}

function start() {
  pool = WORDS;
  rows = [];
  fake = null;
  current = "";
  busy = false;
  over = false;
  buildBoard();
  paintKeys();
  againEl.textContent = "Restart";
  setFace(null);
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
againEl.addEventListener("click", () => { start(); save(); againEl.blur(); tellStart(); });

function tellStart() {
  tellSite("start", { tries: TRIES, letters: LEN, text: !rows.length ? "New game: guess the five-letter word in " + TRIES + " tries."
    : over ? "Back on a finished game, " + rows.length + " of " + TRIES + " guesses used."
    : "Picked up a game already under way, " + rows.length + " of " + TRIES + " guesses used.", state: boardState() });
}

/* ---------- carrying a game over to another tab ---------- */

// The game in progress is kept in the browser's storage after every change.
// A page that opens it in a new tab leaves a fresh time stamp under
// "resume:<this page's path>"; seeing one, the game picks up where it was.
const LIVE = "hurdle-live";

function save() {
  try {
    localStorage.setItem(LIVE, JSON.stringify({
      pool: pool === WORDS ? null : pool.map((e) => e.w),
      rows, fake, current, over,
      message: msgEl.innerHTML,
      mood: faceEl.dataset.mood,
    }));
  } catch (e) { /* storage unavailable */ }
}

function wantsResume() {
  try {
    const key = "resume:" + location.pathname;
    const at = Number(localStorage.getItem(key));
    localStorage.removeItem(key);
    return at > 0 && Date.now() - at < 60000;
  } catch (e) { return false; }
}

function resume() {
  const kept = JSON.parse(localStorage.getItem(LIVE));
  const byWord = new Map(WORDS.map((e) => [e.w, e]));
  start();
  pool = kept.pool ? kept.pool.map((w) => byWord.get(w)).filter(Boolean) : WORDS;
  rows = kept.rows;
  fake = kept.fake || null;
  over = !!kept.over;
  rows.forEach(({ guess, pattern }, r) => {
    for (let c = 0; c < LEN; c++) {
      const t = tileAt(r, c);
      t.textContent = guess[c];
      t.className = "tile " + NAMES[pattern[c]];
      t.setAttribute("aria-label", guess[c] + ", " + NAMES[pattern[c]]);
    }
  });
  paintKeys();
  if (!over && rows.length < TRIES) { current = kept.current || ""; drawCurrent(); }
  if (kept.mood) setFace(kept.mood);
  // Older saves used two flags for the grinning and tearful faces.
  else if (kept.face) setFace(kept.sad ? "deadpan" : "smug");
  if (over) againEl.textContent = "Play again";
  say(kept.message);
  // The page was closed while the deciding guess was still being revealed: finish it now.
  const last = rows[rows.length - 1];
  if (!over && last && last.pattern === "ggggg") finishWon(last.guess);
  else if (!over && rows.length >= TRIES) finish();
}

/** A game with guesses on the board that has not ended, e.g. after a visit to the solver. */
function unfinishedGame() {
  try {
    const kept = JSON.parse(localStorage.getItem(LIVE));
    return !!kept && !kept.over && Array.isArray(kept.rows) && kept.rows.length > 0;
  } catch (e) { return false; }
}

buildKeys();
loadStat("played");
loadStat("won");
start();
// wantsResume() must run either way: it clears the time stamp.
if (wantsResume() || unfinishedGame()) {
  try { resume(); } catch (e) { start(); }
}
save();
tellStart();
