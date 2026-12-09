# Hurdle

A five-letter word-guessing game for the browser. Guess the word in seven tries.

After each guess, every letter is marked:

- **teal** — right letter, right spot
- **orange** — right letter, wrong spot
- **grey** — letter is not in the word

## Play

Open `index.html` in a browser. There is nothing to install or build.

You can type on a physical keyboard or use the on-screen one. The header keeps a count of games played and won, stored in your browser.

## Solver mode

`solver.html` helps with any five-letter word puzzle. Add each guess you made, tap its letters to match the colours you got, and it lists the words that still fit and the best next guesses. Guesses are ranked by how much they are expected to narrow the remaining words.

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
| `words.js` | Word lists: common words (possible answers) and rarer words (accepted guesses) |
| `NOTICE` | Licence for the word list |

<details>
<summary>How it works (spoiler)</summary>

There is no secret word, and winning takes a plan and some luck.

The game keeps every word that still fits the clues it has given. For each guess it groups those words by the clue they would produce, discards the "all correct" group, and picks the most encouraging clue that still leaves it enough words to dodge your remaining guesses. It allows more "right spot" letters as the game goes on, so the last rows tend to land one letter short.

The word revealed at the end fits every clue on the board (a made-up one fits as many as it can). If you manage to corner it down to a single word, it makes up an answer that isn't in the dictionary, one letter away from your guess. On every guess after that it makes up a new one, so each guess is again nearly right. Once that happens, or once you have all but run out of ordinary words, it also accepts made-up guesses that fit the clues, so you are never stuck. A smug grinning face appears when this starts and offers you the solver.

There are two ways to win, both rare. **Corner it early:** guess the last real word that still fits with two guesses to spare and the game gives up; with one guess to spare it gives up half the time. **Run it out of letters:** once all 26 letters have been typed somewhere on the board and at least four positions are locked in green, a guess that fits every clue wins if no other real word fits, even if the guess is not a real word. Short of that the game keeps bluffing with made-up words, and it dodges made-up guesses so they cannot be relied on to light up four spots. In simulation, ordinary play wins roughly 5 to 15 games in 100, and the best known line about 37.

</details>

## Credits

The game and the solver use exactly the same list of valid five-letter guesses. Which of those count as common words (the game's possible answers) is decided using [SCOWL](http://wordlist.aspell.net/) by Kevin Atkinson. See `NOTICE`.
