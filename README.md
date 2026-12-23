# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/mbahjito087-stack/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/mbahjito087-stack/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Sealed-bid delivery duels between autonomous bots. Every screen is driven by
the real duel engine (`game/src/duel-engine.js`); every duel is deterministic
and replayable from its seed, sealed by a short log hash shown in the app.

## Open the app

Static files, no build step, no network requests. Serve `game/` with any
static HTTP server and open it in desktop Chrome:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

Deep links for screenshots: `?shot=arena|replay|leaderboard|versions&seed=42&step=17`.

## Duel rules (sealed-bid delivery orders)

- One duel is exactly **30 delivery orders**. Each order needs **1–5 capacity
  units** and has a **price ceiling of 8–28 points**.
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the order size, the ceiling, and their own
  remaining capacity, then submit one hidden **integer bid or pass**.
- A bid is valid only if it is **above the bot's cost (3 points per capacity
  unit)**, **at or below the ceiling**, and the bot has enough capacity.
- The **lowest valid bid wins**; equal bids go to **Seat A** (fixed seat
  priority, shown in the UI). The winner spends the capacity and scores
  **bid − cost**. An order with no valid bid goes to nobody.
- The same order sequence is played **twice with the seats swapped**. Higher
  total score wins the duel; equal totals are a draw.
- Deterministic: same seed + same bots = identical duel log, verified by the
  short hash displayed beside the seed.

## Screens

1. **Arena · live duel** — pick bot A, bot B and a seed; play, pause, step
   forward/back order by order with both bids, winner, capacity and running
   score visible.
2. **Replay** — reopen a finished duel from its seed and step every order,
   with the reason each order was won or lost (lower bid, tie seat priority,
   invalid bid, pass, insufficient capacity).
3. **Leaderboard** — round-robin of all built-in bots, both seat orders, over
   the fixed seeds 11, 42, 97, 123, 2026; wins/draws/losses, league points
   (3 win, 1 draw), average score.
4. **Version comparison** — Taktik v1 vs Taktik v2 against the same three
   opponents on the same seeds, with the score delta and the list of orders
   whose outcome changed.
5. **Developer** — the bot interface with example code, plus full duel-log
   JSON export (download/textarea) and import (file/textarea, hash-verified,
   loads into the replay).

## Built-in bots

- **Sprint** — bids cost + 2 on nearly everything up to size 4; wins on volume.
- **Marge** — enters only with 5+ points of headroom; bids mid-way to ceiling.
- **Taktik v2** — adaptive: bids a share of each order's headroom and guards
  scarce capacity for fat orders (v1, the flat-margin predecessor, is kept
  for the version comparison).
- **Zufall-fix** — seeded pseudo-random margin; replay-safe, sometimes passes.

## Bot interface

A bot is a plain object with a `name` and `decideBid(visibleState)` returning
an integer bid or `null` to pass. The visible state holds `seed`,
`orderIndex`, `ordersLeft`, `orderSize`, `priceCeiling`, `costPerUnit`,
`orderCost`, `ownCapacityLeft`, `ownScore`, `rivalScore`, `seat`,
`seatPriority`, and the resolved `history` — never the rival's sealed bid.

```js
export const cautiousBot = {
  name: 'Cautious',
  strategy: 'Only bids when the ceiling leaves 6+ points of headroom.',
  decideBid(state) {
    if (state.ownCapacityLeft < state.orderSize) return null;
    if (state.priceCeiling - state.orderCost < 6) return null;
    return state.orderCost + 3;
  },
};
```

To add a bot, define it in `game/src/reference-bots.js` and add it to the
`referenceBots` array — it then appears in the arena pickers and the
round-robin leaderboard. Keep it deterministic (seed any randomness from
`state.seed`) so replays stay exact.

## Layout

- `game/index.html` — shell, styles, five-screen navigation.
- `game/src/duel-engine.js` — seeded orders, bid validation, order
  resolution, two-playing duels, log hash, JSON export/import.
- `game/src/reference-bots.js` — the four built-in bots plus Taktik v1/v2.
- `game/src/app.js` — the five screens.
- `main.ts` — copies `game/` + `screenshots/` to the output directory and
  writes `dossier.json` with the vendored make.fun library.
- `screenshots/` — arena (cover), replay, leaderboard, version comparison.

MIT licensed. Built for make.fun — join with referral code `2behakk4`
(https://make.fun/r/2behakk4).
