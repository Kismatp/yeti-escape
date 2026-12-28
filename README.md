# Yeti Escape

Your babies are freezing. Slide home down the mountain on a nanglo, steal hats from the tourists on the way, and keep ahead of the avalanche.

Game 8 of my ten games in ten days. The others are at [games.kismatpoudel.com.np](https://games.kismatpoudel.com.np/).

## How to play

| | Touch or mouse | Keys |
|---|---|---|
| Change track | swipe left or right | ← → |
| Jump logs and cracks | swipe up | ↑ or Space |
| Duck under flags | swipe down | ↓ |

- Slide past a tourist and the hat is yours. It goes on top of your tower.
- Flag ropes knock off every hat that is too high. Duck to save more of them, or go around.
- Hitting something costs hats and lets the avalanche catch up. Hit too much in a row and it buries you.
- Tents are bouncy.
- Tourists on sledges (from slope 2) steal from your tower. Swipe into them to win it all back.
- Snowballs (from slope 3) roll in from the side. Watch where they are going.
- Reach the cave and the babies share out what is left of the tower. Then the next slope: faster, with the avalanche closer behind.
- Your score is every hat brought home in one run. The run ends when the avalanche gets you.

M turns the sound off, Esc pauses.

## Run it

```bash
npm install
npm run dev      # http://127.0.0.1:5179
npm test         # the rules, and that every slope can be ridden without a hit
npm run balance  # pretend players of different skill
npm run build    # dist/
```

## The leaderboard

`server/worker.js` runs on Cloudflare next to the game and keeps the scores in its own storage. The game sends the swipes of a run, not its score: the worker rides the run again with the same `src/sim.js` and counts the hats itself. When it cannot be reached the game still plays, and the run is kept and sent later.

It stores a random id made by the browser, the nickname, the best score, the slope reached and the time. Nothing else.

To use it on your own computer, run `npm run scores` in a second terminal next to `npm run dev`.

## Putting it online

The repository is connected to Cloudflare (Workers & Pages), which builds and publishes the game and the leaderboard on every push to `main`. Build command: `npm run build`. Deploy command: `npx wrangler deploy`.

Made with three.js and Vite. Everything on screen is drawn in code; the sounds are real recordings, listed in [src/sounds/README.md](src/sounds/README.md).
