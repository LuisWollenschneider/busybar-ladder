# Ladder

An **Elo ladder** for the BUSY Bar, for anything two people play against each other: chess, darts, table tennis, foosball, a board game, a video game, rock paper scissors. Enter the players' names once, then after each match pick the two players and say who won, or that it was a draw. The ratings move by the Elo system and the ranking sorts itself.

App id `dev.luiswo.ladder`. Runs fully offline.

## Controls

| Screen | Key | Action |
| --- | --- | --- |
| Ranking | Wheel | Scroll through the players |
| | OK / Start | New match, starting with the player on screen |
| | Hold OK | Undo the last match (OK confirms, Back keeps it); up to 20 matches back |
| | Hold Start | Reset the ladder (hold Start again to confirm) |
| | Back | Quit; everything is saved |
| Players | Wheel | Change player 1, then player 2 |
| | OK / Start | Next |
| | Back | Previous step |
| Result | Wheel | Counterclockwise: the left player won; clockwise: the right one; in between: a draw |
| | OK / Start | Save the result |
| | Back | Change the players |

## Settings

The players as one comma-separated list (`Anna, Ben, Charlotte`; spaces around the names are ignored, names are cut to 10 letters, repeats dropped; the field takes 255 characters, about 25 to 40 names), the rating swing (K-factor 16, 24, 32 or 48), the starting rating (1000, 1200 or 1500), a faster start for new players (their first 10 matches count double), and sound.

A rating belongs to its name: renaming a player starts them fresh, and the old name's rating returns if the name comes back.

## How the ratings work

Each player has a rating, 1000 to start. Before a match the ratings give each player an expected score: equal ratings 50%, 200 points ahead about 76%. After the match each rating moves by K x (result - expected), where the result is 1 for a win, 0.5 for a draw and 0 for a loss. Beating a stronger player gains more than beating a weaker one; a draw against a stronger player gains a little. The back display shows both players' chances and what each result would do before you save it.

Players without a match yet are listed last, as NEW, without a rank. Equal ratings share a rank.

## How it works

- `src/elo.ts`: the ladder as plain data: ratings and records by name, the last 20 matches with what undoing them needs, the ranking.
- `src/view.ts`: the front (72x16) and back (160x80) display elements.
- `src/pixeltext.ts`, `src/glyphs.ts`: the big outlined rating digits, from the bar's own extra_large font (Rally's renderer).
- `src/screen.ts`: sends only the elements that changed, one request at a time.
- `src/main.ts`: the screens and their input, settings, persistence (`localStorage`, written after each match), sounds.
- `tools/art.py`: makes the pictures: the ranking's background and the versus screens (`src/images`), the medal glint, the win and draw badges and the new-leader confetti (`src/animations`), the medals and crown (`src/sprites.ts`, XPM), and the app's icons (a podium). `python3 tools/art.py --preview out` writes enlarged previews.
- `tools/sounds.py`: regenerates `src/sounds/*.snd`.

## Development

Built with [BUSY Bar Emulator](https://busy.app); see `AGENTS.md` for the commands.

```sh
busy-emulator dev --once     # build, install and start
busy-emulator typecheck
node --test tests/*.test.ts  # Elo maths and font metrics
```

## License

MIT (`LICENSE`). The rating digits are pixels of the BUSY Bar's busy_bold_10 font, based on Ark Pixel Font, under the SIL Open Font License 1.1 (`LICENSES/OFL-1.1.txt`).
