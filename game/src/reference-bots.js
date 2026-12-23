// BotArena reference bots. Every bot is a plain object with a name, a short
// strategy note, and decideBid(visibleState) returning an integer bid or
// null to pass. All four are deterministic: same visible state, same bid.

import { createSeededRandom } from './duel-engine.js';

/** Shared guard: never bid on an order that cannot be served or cannot profit. */
function servable(state) {
  return state.ownCapacityLeft >= state.orderSize && state.priceCeiling > state.orderCost;
}

/**
 * Sprint — volume hunter. Bids two points above cost on almost everything it
 * can carry, trusting that winning many thin orders beats winning few fat
 * ones. Only the bulkiest size-5 orders are skipped; capacity burns fast.
 */
export const sprintBot = {
  name: 'Sprint',
  strategy: 'Bids cost + 2 on nearly every order up to size 4; wins on volume.',
  decideBid(state) {
    if (!servable(state) || state.orderSize > 4) return null;
    return Math.min(state.priceCeiling, state.orderCost + 2);
  },
};

/**
 * Marge — margin keeper. Only enters when the ceiling leaves at least five
 * points of headroom, then bids halfway between cost and ceiling so every
 * win pays properly. Skips thin orders Sprint would happily swallow.
 */
export const margeBot = {
  name: 'Marge',
  strategy: 'Enters only with 5+ points of headroom; bids mid-way to the ceiling.',
  decideBid(state) {
    if (!servable(state)) return null;
    const headroom = state.priceCeiling - state.orderCost;
    if (headroom < 5) return null;
    return state.orderCost + Math.ceil(headroom / 2);
  },
};

/**
 * Taktik — adaptive capacity manager. Compares remaining capacity with the
 * orders still to come: while capacity is plentiful it enters most orders;
 * once capacity turns scarce it saves units for orders whose headroom per
 * capacity unit is fat, and bids a share of the headroom rather than a flat
 * margin, because the winner scores bid - cost.
 */
export function makeTaktikBotV1() {
  return {
    name: 'Taktik v1',
    strategy: 'Adaptive v1: flat margin 3, or 6 once capacity turns scarce.',
    decideBid(state) {
      if (!servable(state)) return null;
      const scarce = state.ownCapacityLeft / Math.max(1, state.ordersLeft + 1) < 1.1;
      const wantedMargin = scarce ? 6 : 3;
      if (state.priceCeiling - state.orderCost < wantedMargin) return null;
      return Math.min(state.priceCeiling, state.orderCost + wantedMargin);
    },
  };
}

export function makeTaktikBotV2() {
  return {
    name: 'Taktik v2',
    strategy: 'Adaptive v2: bids a share of the headroom; guards scarce capacity for fat orders.',
    decideBid(state) {
      if (!servable(state)) return null;
      const headroom = state.priceCeiling - state.orderCost;
      const headroomPerUnit = headroom / state.orderSize;
      const scarce = state.ownCapacityLeft / Math.max(1, state.ordersLeft + 1) < 0.9;
      if (scarce && headroomPerUnit < 2.2) return null;
      if (!scarce && headroom < 3) return null;
      let margin = Math.max(2, Math.round(headroom * (scarce ? 0.72 : 0.55)));
      if (state.ordersLeft <= 3) margin = Math.max(1, Math.round(headroom * 0.4));
      return Math.min(state.priceCeiling, state.orderCost + margin);
    },
  };
}

/** Taktik v1: patient, flat margins, the predecessor version. */
export const taktikBotV1 = makeTaktikBotV1();

/**
 * Taktik v2: the tuned successor. Instead of v1's flat margin it bids a
 * share of each order's headroom (points are bid - cost, so fat orders are
 * worth bidding up), filters by headroom per capacity unit when capacity is
 * scarce, and spends leftover capacity in the endgame.
 */
export const taktikBotV2 = makeTaktikBotV2();

/** The arena's Taktik seat runs the current version. */
export const taktikBot = taktikBotV2;

/**
 * Zufall-fix — seeded pseudo-random bidder. Its "random" margin comes from
 * a PRNG seeded by duel seed + order index + seat, so a replay reproduces
 * every bid exactly. Sometimes passes on a whim; never bids above ceiling.
 */
export const zufallFixBot = {
  name: 'Zufall-fix',
  strategy: 'Seeded pseudo-random margin (replay-safe); occasionally passes.',
  decideBid(state) {
    if (!servable(state)) return null;
    const seatSalt = state.seat === 'A' ? 101 : 202;
    const random = createSeededRandom(state.seed * 100003 + state.orderIndex * 9176 + seatSalt);
    const roll = random();
    if (roll < 0.12) return null;
    const headroom = state.priceCeiling - state.orderCost;
    const margin = 1 + Math.floor(random() * headroom);
    return state.orderCost + margin;
  },
};

/** The four built-in bots that fill the arena and the leaderboard. */
export const referenceBots = [sprintBot, margeBot, taktikBot, zufallFixBot];

/** Look a built-in bot up by name (arena pickers, version comparison). */
export function botByName(name) {
  return [...referenceBots, taktikBotV1].find((bot) => bot.name === name) ?? sprintBot;
}
