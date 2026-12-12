# Hurdle

A five-letter word-guessing game for the browser. Guess the word in six tries.

After each guess, every letter is marked:

- **teal** — right letter, right spot
- **orange** — right letter, wrong spot
- **grey** — letter is not in the word

## Play

Open `index.html` in a browser. There is nothing to install or build.

You can type on a physical keyboard or use the on-screen one. The header keeps a count of games played and won, stored in your browser.

## Solver mode

`solver.html` helps with any five-letter word puzzle. It loads the game in progress on the same device automatically; for anything else, add each guess you made and tap its letters to match the colours you got. It lists the words that still fit and the best next guesses. Guesses are ranked by how much they are expected to narrow the remaining words.

The solver has two styles. **Safe** picks the guess that narrows the list fastest, even when it cannot be the answer. **Aggressive** only guesses everyday words that could be the answer, going for a quick finish. Against a normal fixed-answer game, tested on all 3,491 everyday words with six guesses: Safe solved every one, 33% within three guesses, 3.79 on average; Aggressive solved 41% within three and 3.77 on average, but failed 3% of the time.

The link to it is hidden. It appears when you corner the game (see the spoiler below), or when you press **A** five times in a row.

## Deploy

`.github/workflows/pages.yml` publishes the game to GitHub Pages on every push. To turn it on, go to **Settings → Pages** in the repository and set **Source** to **GitHub Actions**.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page markup |
| `style.css` | Layout, colours and animations |
| `game.js` | Game logic and interface |
| `solver.html`, `solver.js` | Solver mode |
| `trollface.webp`, `deadpan.webp`, `frown.webp` | Face shown when the game is cornered, and the two shown on a win |
| `words.js` | Word lists: common words (possible answers) and rarer words (accepted guesses) |
| `NOTICE` | Licence for the word list |

<details>
<summary>How it works (spoiler)</summary>

There is no secret word, and winning takes a plan and some luck.

The game keeps every word that still fits the clues it has given. For each guess it groups those words by the clue they would produce, discards the "all correct" group, and picks a clue that still leaves it enough words to dodge your remaining guesses. The first two clues come up about as often as they would in an honest game; after that it favours encouraging ones and allows more "right spot" letters as the game goes on, so the last rows tend to land one letter short.

The word revealed at the end always fits every clue on the board. If you corner it down to a single word and it doesn't give up, it makes up an answer that isn't in the dictionary, and makes up a new one on every guess after that; on the last guess the made-up word lands as close to your guess as it can. Once that happens, or once you have all but run out of ordinary words, it also accepts made-up guesses that fit the clues, so you are never stuck. A grinning face appears when this starts and offers you the solver.

Winning is very hard but not impossible. **Corner it:** guess the last real word that still fits before your final guess and the game may give up: always by guess four (which almost never happens), about one time in three on guess five, never on guess six. Otherwise it slips away with a made-up word. It never contradicts its own clues, though: if your guess is the only thing left that fits the board, real or made-up, you win, even on the last guess. **Run it out of letters:** once all 26 letters have been typed somewhere on the board and at least four positions are locked in green, a guess that fits every clue wins if no other real word fits. With six guesses this is close to impossible, since five words cover at most 25 letters, and the game answers alphabet-finishing guesses with the stingiest clue it can. In simulation, careful narrowing wins about 5 games in 100, casual play about 1.5, and the fixed letter-dump openers none.

</details>

## Credits

The game and the solver use exactly the same list of valid five-letter guesses. Which of those count as common words (the game's possible answers) is decided using [SCOWL](http://wordlist.aspell.net/) by Kevin Atkinson. See `NOTICE`.
