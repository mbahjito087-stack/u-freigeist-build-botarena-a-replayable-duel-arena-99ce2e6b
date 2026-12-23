// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// One duel = exactly 30 delivery orders, played twice with the seats swapped.
// Each bot starts each playing with 24 capacity units. A bid is valid only when
// it is an integer above the bot's cost (3 points per capacity unit), at or
// below the order's price ceiling, and the bot still holds enough capacity.
// The lowest valid bid wins; equal bids go to Seat A (fixed seat priority).
// The winner spends the capacity and scores bid - cost. Same seed + same bots
// always produce the identical duel log, sealed by a short hash.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 'A'; // equal valid bids: Seat A wins, always.

/** Deterministic seeded PRNG (mulberry32): same seed, same stream, everywhere. */
export function createSeededRandom(seed) {
  let state = (Number(seed) >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 delivery orders of a duel seed: size 1-5 units, ceiling 8-28 points. */
export function generateOrders(seed) {
  const random = createSeededRandom(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i + 1,
      size: 1 + Math.floor(random() * 5),
      ceiling: 8 + Math.floor(random() * 21),
    });
  }
  return orders;
}

/** Cost in points of serving an order: 3 points per capacity unit. */
export function orderCost(order) {
  return order.size * COST_PER_UNIT;
}

/**
 * Judge one submitted bid. Returns { valid, reason } where reason names exactly
 * why a bid cannot win: 'pass', 'not-integer', 'at-or-below-cost',
 * 'above-ceiling', or 'insufficient-capacity'.
 */
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined || bid === 'pass') return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not-integer' };
  if (capacityLeft < order.size) return { valid: false, reason: 'insufficient-capacity' };
  if (bid <= orderCost(order)) return { valid: false, reason: 'at-or-below-cost' };
  if (bid > order.ceiling) return { valid: false, reason: 'above-ceiling' };
  return { valid: true, reason: 'valid' };
}

/**
 * Resolve one order from the two sealed bids. Lowest valid bid wins; a tie
 * goes to Seat A. The returned record carries both bids, each bid's validity,
 * the winner (or null), the points scored, and a human-readable reason.
 */
export function resolveOrder(order, bidA, bidB, capacityA, capacityB) {
  const checkA = validateBid(bidA, order, capacityA);
  const checkB = validateBid(bidB, order, capacityB);
  const cost = orderCost(order);
  let winner = null;
  let reason;
  if (checkA.valid && checkB.valid) {
    if (bidA < bidB) { winner = 'A'; reason = `Seat A wins: lower valid bid (${bidA} < ${bidB}).`; }
    else if (bidB < bidA) { winner = 'B'; reason = `Seat B wins: lower valid bid (${bidB} < ${bidA}).`; }
    else { winner = SEAT_PRIORITY; reason = `Equal bids (${bidA} = ${bidB}): fixed seat priority gives the order to Seat A.`; }
  } else if (checkA.valid) {
    winner = 'A';
    reason = `Seat A wins: only valid bid (${bidA}); Seat B ${describeInvalidBid(bidB, checkB.reason, order)}.`;
  } else if (checkB.valid) {
    winner = 'B';
    reason = `Seat B wins: only valid bid (${bidB}); Seat A ${describeInvalidBid(bidA, checkA.reason, order)}.`;
  } else {
    reason = `Nobody wins: Seat A ${describeInvalidBid(bidA, checkA.reason, order)}; Seat B ${describeInvalidBid(bidB, checkB.reason, order)}.`;
  }
  const winningBid = winner === 'A' ? bidA : winner === 'B' ? bidB : null;
  return {
    index: order.index,
    size: order.size,
    ceiling: order.ceiling,
    cost,
    bidA: bidA ?? null,
    bidB: bidB ?? null,
    validA: checkA.valid,
    validB: checkB.valid,
    invalidReasonA: checkA.valid ? null : checkA.reason,
    invalidReasonB: checkB.valid ? null : checkB.reason,
    winner,
    points: winner ? winningBid - cost : 0,
    reason,
  };
}

/** Plain words for why a bid could not win, used in replay explanations. */
export function describeInvalidBid(bid, reason, order) {
  switch (reason) {
    case 'pass': return 'passed';
    case 'insufficient-capacity': return `bid ${bid} but lacks the ${order.size} capacity units`;
    case 'at-or-below-cost': return `bid ${bid}, not above its cost of ${orderCost(order)}`;
    case 'above-ceiling': return `bid ${bid}, above the ceiling of ${order.ceiling}`;
    case 'not-integer': return `bid ${bid}, not an integer`;
    default: return `bid ${bid} (${reason})`;
  }
}

/**
 * Play one pass over the order sequence: seatA/seatB are bot objects with a
 * decideBid(visibleState) function. Both start at 24 capacity. Returns the
 * per-order records plus each seat's score and leftover capacity.
 */
export function playOrderSequence(orders, seatABot, seatBBot, seed) {
  let capacityA = START_CAPACITY;
  let capacityB = START_CAPACITY;
  let scoreA = 0;
  let scoreB = 0;
  const records = [];
  for (const order of orders) {
    const visibleFor = (seat, ownCapacity, ownScore, rivalScore) => ({
      seed,
      orderIndex: order.index,
      ordersTotal: orders.length,
      ordersLeft: orders.length - order.index,
      orderSize: order.size,
      priceCeiling: order.ceiling,
      costPerUnit: COST_PER_UNIT,
      orderCost: orderCost(order),
      ownCapacityLeft: ownCapacity,
      ownScore,
      rivalScore,
      seat,
      seatPriority: SEAT_PRIORITY,
      history: records.map((r) => ({ ...r })),
    });
    const bidA = seatABot.decideBid(visibleFor('A', capacityA, scoreA, scoreB));
    const bidB = seatBBot.decideBid(visibleFor('B', capacityB, scoreB, scoreA));
    const record = resolveOrder(order, bidA, bidB, capacityA, capacityB);
    if (record.winner === 'A') { capacityA -= order.size; scoreA += record.points; }
    if (record.winner === 'B') { capacityB -= order.size; scoreB += record.points; }
    record.capacityAAfter = capacityA;
    record.capacityBAfter = capacityB;
    record.scoreAAfter = scoreA;
    record.scoreBAfter = scoreB;
    records.push(record);
  }
  return { records, scoreA, scoreB, capacityA, capacityB };
}

/**
 * Run a full duel: the same 30 orders twice, seats swapped for the second
 * playing, so neither bot keeps the tie-break seat. Totals decide the duel;
 * equal totals are a draw. The log carries the seed and a short hash.
 */
export function runDuel(botOne, botTwo, seed) {
  const orders = generateOrders(seed);
  const first = playOrderSequence(orders, botOne, botTwo, seed);
  const second = playOrderSequence(orders, botTwo, botOne, seed);
  const totalOne = first.scoreA + second.scoreB;
  const totalTwo = first.scoreB + second.scoreA;
  const log = {
    format: 'botarena-duel-log/v1',
    seed: Number(seed),
    botOne: botOne.name,
    botTwo: botTwo.name,
    seatPriority: SEAT_PRIORITY,
    ordersPerDuel: ORDERS_PER_DUEL,
    startCapacity: START_CAPACITY,
    costPerUnit: COST_PER_UNIT,
    orders,
    playings: [
      { playing: 1, seatA: botOne.name, seatB: botTwo.name, ...first },
      { playing: 2, seatA: botTwo.name, seatB: botOne.name, ...second },
    ],
    totalOne,
    totalTwo,
    winner: totalOne > totalTwo ? botOne.name : totalTwo > totalOne ? botTwo.name : null,
    draw: totalOne === totalTwo,
  };
  log.hash = hashDuelLog(log);
  return log;
}

/** Short stable hash of a duel log (FNV-1a over its canonical JSON). */
export function hashDuelLog(log) {
  const { hash, ...unsigned } = log;
  const text = JSON.stringify(unsigned);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Export a finished duel log as pretty JSON text for download or copy-paste. */
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

/**
 * Import a duel log from JSON text and verify it: format tag, 30 orders,
 * two playings, and the stored hash must match the recomputed hash.
 */
export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (!log || log.format !== 'botarena-duel-log/v1') throw new Error('Not a botarena-duel-log/v1 document.');
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL) throw new Error('Duel log must hold exactly 30 orders.');
  if (!Array.isArray(log.playings) || log.playings.length !== 2) throw new Error('Duel log must hold two playings (seats swapped).');
  if (hashDuelLog(log) !== log.hash) throw new Error(`Hash mismatch: log says ${log.hash}, contents hash to ${hashDuelLog(log)}.`);
  return log;
}
