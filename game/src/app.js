// BotArena app: five screens, every number produced live by duel-engine.js.
// Arena (live duel), Replay (step a finished duel by seed), Leaderboard
// (round-robin league), Version comparison (Taktik v1 vs v2), Developer
// (bot interface + duel-log JSON export/import). No network, no libraries.

import { runDuel, exportDuelLogJson, importDuelLogJson, START_CAPACITY } from './duel-engine.js';
import { referenceBots, sprintBot, taktikBotV1, taktikBotV2, botByName } from './reference-bots.js';

const LEAGUE_SEEDS = [11, 42, 97, 123, 2026];
const root = document.getElementById('screen-root');

const state = {
  screen: 'arena',
  arena: { botOne: 'Sprint', botTwo: 'Taktik v2', seed: 42, log: null, step: 0, timer: null },
  replay: { botOne: 'Marge', botTwo: 'Zufall-fix', seed: 42, log: null, step: 0 },
  versions: { opponent: 'Sprint', seed: 42 },
};

const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const flatRecords = (log) => log.playings.flatMap((p) =>
  p.records.map((r) => ({ ...r, playing: p.playing, seatAName: p.seatA, seatBName: p.seatB })));

/** Big seed + log-hash banner shown on the arena and replay screens. */
function seedHashBanner(log) {
  return `<div class="seed-banner">
    <span><span class="label">Seed</span><br><span class="value">${log.seed}</span></span>
    <span><span class="label">Duel log hash</span><br><span class="value hash">#${log.hash}</span></span>
    <span><span class="label">Tie-break</span><br><span class="value" style="font-size:30px">Seat A wins ties</span></span>
  </div>`;
}

function botOptions(selected) {
  return [...referenceBots, taktikBotV1]
    .map((b) => `<option ${b.name === selected ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
}

function bidCell(bid, valid) {
  if (bid === null) return '<span class="bid pass">pass</span>';
  return `<span class="bid ${valid ? '' : 'invalid'}">${bid}${valid ? '' : ' ✗'}</span>`;
}

/** One bot's card: seat, name, strategy, running score, capacity bar. */
function botCard(seat, name, score, capacity, isWinner) {
  const bot = botByName(name);
  const pct = Math.round((capacity / START_CAPACITY) * 100);
  return `<div class="bot-card ${isWinner ? 'winner' : ''}">
    <div class="seat">Seat ${seat}${seat === 'A' ? ' · tie priority' : ''}</div>
    <h2>${esc(name)}</h2>
    <p class="strategy">${esc(bot.strategy)}</p>
    <div class="big-score">${score} <span style="font-size:16px;color:var(--muted)">points</span></div>
    <div class="capacity-bar"><div class="capacity-fill" style="width:${pct}%"></div></div>
    <div class="note">Capacity left: <b>${capacity}</b> / ${START_CAPACITY} units</div>
  </div>`;
}

/** The current order: size, ceiling, cost, both sealed bids revealed. */
function orderCard(record) {
  return `<div class="order-card">
    <div class="order-no">Playing ${record.playing} of 2 · Order ${record.index} of 30</div>
    <div class="order-facts"><b>${record.size}</b> capacity units · ceiling <b>${record.ceiling}</b> pts · cost <b>${record.cost}</b></div>
    <div class="bid-row"><span>${esc(record.seatAName)} (A) bid</span>${bidCell(record.bidA, record.validA)}</div>
    <div class="bid-row"><span>${esc(record.seatBName)} (B) bid</span>${bidCell(record.bidB, record.validB)}</div>
    <div class="bid-row"><span>Winner</span><b>${record.winner ? `${esc(record.winner === 'A' ? record.seatAName : record.seatBName)} +${record.points} pts` : 'nobody'}</b></div>
  </div>`;
}

function ordersTable(log, uptoStep) {
  const rows = flatRecords(log).map((r, i) => `<tr class="${i === uptoStep ? 'current' : ''}">
    <td>P${r.playing} #${r.index}</td><td>${r.size}</td><td>${r.ceiling}</td><td>${r.cost}</td>
    <td>${r.bidA ?? 'pass'}${r.validA ? '' : ' ✗'}</td><td>${r.bidB ?? 'pass'}${r.validB ? '' : ' ✗'}</td>
    <td>${r.winner ? esc(r.winner === 'A' ? r.seatAName : r.seatBName) : '—'}</td><td>${r.points || ''}</td>
    <td>${r.scoreAAfter} : ${r.scoreBAfter}</td><td>${r.capacityAAfter} / ${r.capacityBAfter}</td></tr>`).join('');
  return `<table><thead><tr><th>Order</th><th>Size</th><th>Ceiling</th><th>Cost</th>
    <th>Bid A</th><th>Bid B</th><th>Winner</th><th>Pts</th><th>Score A:B</th><th>Capacity A/B</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}

/** Running duel totals across both playings up to the current step. */
function duelTotalsStrip(log, uptoStep) {
  let totalOne = 0; let totalTwo = 0;
  flatRecords(log).slice(0, uptoStep + 1).forEach((r) => {
    if (!r.winner) return;
    const winnerName = r.winner === 'A' ? r.seatAName : r.seatBName;
    if (winnerName === log.botOne) totalOne += r.points; else totalTwo += r.points;
  });
  const leader = totalOne === totalTwo ? 'level' : `${totalOne > totalTwo ? log.botOne : log.botTwo} leads`;
  return `<div class="reason" style="border-left-color:var(--accent2)">
    Duel totals so far — <b>${esc(log.botOne)} ${totalOne} : ${totalTwo} ${esc(log.botTwo)}</b> (${esc(leader)}).
    Final: ${log.totalOne} : ${log.totalTwo}.</div>`;
}

const rulesStrip = `<div class="rules-strip">
  <span><b>30 orders</b>, size 1–5, ceiling 8–28</span>
  <span><b>24 capacity</b> per bot per playing</span>
  <span>Valid bid: integer, <b>&gt; cost</b> (3/unit), <b>≤ ceiling</b>, capacity enough</span>
  <span><b>Lowest</b> valid bid wins · tie → <b>Seat A</b></span>
  <span>Same orders <b>twice, seats swapped</b> · higher total wins</span>
</div>`;

/** Arena screen: pick two bots and a seed, then play the duel order by order. */
export function renderArenaScreen() {
  const a = state.arena;
  if (!a.log) { a.log = runDuel(botByName(a.botOne), botByName(a.botTwo), a.seed); a.step = 17; }
  const records = flatRecords(a.log);
  const record = records[Math.min(a.step, records.length - 1)];
  const finished = a.step >= records.length - 1;
  root.innerHTML = `
    <div class="controls">
      <label>Bot one<select id="arena-bot-one">${botOptions(a.botOne)}</select></label>
      <label>Bot two<select id="arena-bot-two">${botOptions(a.botTwo)}</select></label>
      <label>Seed<input id="arena-seed" type="number" value="${a.seed}" style="width:110px"></label>
      <button class="action" id="arena-run">Run duel</button>
      <button class="ghost" id="arena-back" ${a.step === 0 ? 'disabled' : ''}>◀ Step back</button>
      <button class="ghost" id="arena-play">${a.timer ? '⏸ Pause' : '▶ Play'}</button>
      <button class="ghost" id="arena-forward" ${finished ? 'disabled' : ''}>Step forward ▶</button>
      <span class="note">Order ${a.step + 1} of 60 (30 orders × 2 playings, seats swapped)</span>
    </div>
    ${seedHashBanner(a.log)}
    <div class="versus">
      ${botCard('A', record.seatAName, record.scoreAAfter, record.capacityAAfter, record.winner === 'A')}
      ${orderCard(record)}
      ${botCard('B', record.seatBName, record.scoreBAfter, record.capacityBAfter, record.winner === 'B')}
    </div>
    <div class="reason">${esc(record.reason)}${finished
      ? ` <b>Duel result: ${a.log.draw ? 'draw' : `${esc(a.log.winner)} wins`} — ${esc(a.log.botOne)} ${a.log.totalOne} : ${a.log.totalTwo} ${esc(a.log.botTwo)}.</b>` : ''}</div>
    ${duelTotalsStrip(a.log, a.step)}
    ${ordersTable(a.log, a.step)}
    ${rulesStrip}`;
  const rerun = () => {
    a.botOne = document.getElementById('arena-bot-one').value;
    a.botTwo = document.getElementById('arena-bot-two').value;
    a.seed = Number(document.getElementById('arena-seed').value) || 0;
    stopArenaTimer();
    a.log = runDuel(botByName(a.botOne), botByName(a.botTwo), a.seed);
    a.step = 0;
    renderArenaScreen();
  };
  document.getElementById('arena-run').onclick = rerun;
  document.getElementById('arena-back').onclick = () => { a.step = Math.max(0, a.step - 1); renderArenaScreen(); };
  document.getElementById('arena-forward').onclick = () => { a.step = Math.min(59, a.step + 1); renderArenaScreen(); };
  document.getElementById('arena-play').onclick = () => {
    if (a.timer) { stopArenaTimer(); renderArenaScreen(); return; }
    a.timer = setInterval(() => {
      if (a.step >= 59) { stopArenaTimer(); renderArenaScreen(); return; }
      a.step += 1; renderArenaScreen();
    }, 900);
    renderArenaScreen();
  };
}

function stopArenaTimer() {
  if (state.arena.timer) { clearInterval(state.arena.timer); state.arena.timer = null; }
}

/** Replay screen: reopen a finished duel from its seed and step every order. */
export function renderReplayScreen() {
  const r = state.replay;
  if (!r.log) { r.log = runDuel(botByName(r.botOne), botByName(r.botTwo), r.seed); r.step = 23; }
  const records = flatRecords(r.log);
  const record = records[Math.min(r.step, records.length - 1)];
  root.innerHTML = `
    <div class="controls">
      <label>Bot one<select id="replay-bot-one">${botOptions(r.botOne)}</select></label>
      <label>Bot two<select id="replay-bot-two">${botOptions(r.botTwo)}</select></label>
      <label>Seed<input id="replay-seed" type="number" value="${r.seed}" style="width:110px"></label>
      <button class="action" id="replay-load">Open replay from seed</button>
      <button class="ghost" id="replay-back" ${r.step === 0 ? 'disabled' : ''}>◀ Previous order</button>
      <button class="ghost" id="replay-forward" ${r.step >= 59 ? 'disabled' : ''}>Next order ▶</button>
      <span class="note">Deterministic: this seed always replays to hash #${r.log.hash}</span>
    </div>
    ${seedHashBanner(r.log)}
    <div class="versus">
      ${botCard('A', record.seatAName, record.scoreAAfter, record.capacityAAfter, record.winner === 'A')}
      ${orderCard(record)}
      ${botCard('B', record.seatBName, record.scoreBAfter, record.capacityBAfter, record.winner === 'B')}
    </div>
    <div class="reason"><b>Why:</b> ${esc(record.reason)}</div>
    <p class="note">Final totals — ${esc(r.log.botOne)} <b>${r.log.totalOne}</b> : <b>${r.log.totalTwo}</b> ${esc(r.log.botTwo)}
      (${r.log.draw ? 'draw' : `${esc(r.log.winner)} wins the duel`}). Imported logs land here too, hash-verified.</p>
    ${ordersTable(r.log, r.step)}
    ${rulesStrip}`;
  document.getElementById('replay-load').onclick = () => {
    r.botOne = document.getElementById('replay-bot-one').value;
    r.botTwo = document.getElementById('replay-bot-two').value;
    r.seed = Number(document.getElementById('replay-seed').value) || 0;
    r.log = runDuel(botByName(r.botOne), botByName(r.botTwo), r.seed);
    r.step = 0;
    renderReplayScreen();
  };
  document.getElementById('replay-back').onclick = () => { r.step = Math.max(0, r.step - 1); renderReplayScreen(); };
  document.getElementById('replay-forward').onclick = () => { r.step = Math.min(59, r.step + 1); renderReplayScreen(); };
}

/** Round-robin league: every ordered pair, fixed seeds, 3/1/0 league points. */
export function computeLeaderboard() {
  const table = new Map(referenceBots.map((b) => [b.name,
    { name: b.name, played: 0, wins: 0, draws: 0, losses: 0, leaguePoints: 0, scoreSum: 0 }]));
  for (const one of referenceBots) for (const two of referenceBots) {
    if (one === two) continue;
    for (const seed of LEAGUE_SEEDS) {
      const log = runDuel(one, two, seed);
      const rowOne = table.get(one.name); const rowTwo = table.get(two.name);
      rowOne.played += 1; rowTwo.played += 1;
      rowOne.scoreSum += log.totalOne; rowTwo.scoreSum += log.totalTwo;
      if (log.draw) { rowOne.draws += 1; rowTwo.draws += 1; rowOne.leaguePoints += 1; rowTwo.leaguePoints += 1; }
      else if (log.winner === one.name) { rowOne.wins += 1; rowTwo.losses += 1; rowOne.leaguePoints += 3; }
      else { rowTwo.wins += 1; rowOne.losses += 1; rowTwo.leaguePoints += 3; }
    }
  }
  return [...table.values()]
    .map((row) => ({ ...row, averageScore: row.scoreSum / row.played }))
    .sort((x, y) => y.leaguePoints - x.leaguePoints || y.averageScore - x.averageScore);
}

/** Leaderboard screen: the league table plus each bot's strategy in one line. */
export function renderLeaderboardScreen() {
  const rows = computeLeaderboard().map((row, i) => `<tr>
    <td>${i + 1}. <b>${esc(row.name)}</b></td><td>${row.played}</td><td>${row.wins}</td>
    <td>${row.draws}</td><td>${row.losses}</td><td><b>${row.leaguePoints}</b></td>
    <td>${row.averageScore.toFixed(1)}</td></tr>`).join('');
  const strategies = referenceBots.map((b) =>
    `<p class="note"><b style="color:var(--ink)">${esc(b.name)}</b> — ${esc(b.strategy)}</p>`).join('');
  root.innerHTML = `
    <h2 style="margin-top:0">Round-robin leaderboard</h2>
    <p class="note">Every built-in bot meets every other in both seat orders
      (each duel already swaps seats for its second playing) over the fixed seeds
      <b>${LEAGUE_SEEDS.join(', ')}</b> — stable and reproducible.
      League points: <b>3</b> for a duel win, <b>1</b> for a draw.</p>
    <table><thead><tr><th>Bot</th><th>Duels</th><th>Wins</th><th>Draws</th><th>Losses</th>
      <th>League points</th><th>Average score</th></tr></thead><tbody>${rows}</tbody></table>
    ${strategies}${rulesStrip}`;
}

/** Taktik v1 vs v2 against the same three opponents on the same seeds. */
export function compareTaktikVersions() {
  const opponents = referenceBots.filter((b) => b.name !== taktikBotV2.name);
  return opponents.map((opponent) => {
    let v1Total = 0; let v2Total = 0; let v1Wins = 0; let v2Wins = 0;
    for (const seed of LEAGUE_SEEDS) {
      const logV1 = runDuel(taktikBotV1, opponent, seed);
      const logV2 = runDuel(taktikBotV2, opponent, seed);
      v1Total += logV1.totalOne; v2Total += logV2.totalOne;
      if (logV1.winner === taktikBotV1.name) v1Wins += 1;
      if (logV2.winner === taktikBotV2.name) v2Wins += 1;
    }
    return { opponent: opponent.name, v1Total, v2Total, delta: v2Total - v1Total, v1Wins, v2Wins };
  });
}

/** Orders whose outcome changed between the v1 and v2 duel (same opponent, same seed). */
export function changedOrdersBetweenVersions(opponentName, seed) {
  const opponent = botByName(opponentName);
  const recordsV1 = flatRecords(runDuel(taktikBotV1, opponent, seed));
  const recordsV2 = flatRecords(runDuel(taktikBotV2, opponent, seed));
  const changed = [];
  recordsV1.forEach((r1, i) => {
    const r2 = recordsV2[i];
    const taktikBid = (r) => (r.seatAName.startsWith('Taktik') ? r.bidA : r.bidB);
    const taktikWon = (r) => (r.winner === 'A') === r.seatAName.startsWith('Taktik') && r.winner !== null;
    if (taktikBid(r1) !== taktikBid(r2) || taktikWon(r1) !== taktikWon(r2) || r1.points !== r2.points) {
      changed.push({ playing: r1.playing, index: r1.index, size: r1.size, ceiling: r1.ceiling,
        v1Bid: taktikBid(r1), v2Bid: taktikBid(r2),
        v1Outcome: taktikWon(r1) ? `won +${r1.points}` : 'lost/passed',
        v2Outcome: taktikWon(r2) ? `won +${r2.points}` : 'lost/passed' });
    }
  });
  return changed;
}

/** Version comparison screen: aggregate delta plus the changed-order diff. */
export function renderVersionComparisonScreen() {
  const v = state.versions;
  const summary = compareTaktikVersions();
  const totalDelta = summary.reduce((sum, row) => sum + row.delta, 0);
  const changed = changedOrdersBetweenVersions(v.opponent, v.seed);
  const summaryRows = summary.map((row) => `<tr><td>vs ${esc(row.opponent)}</td>
    <td>${row.v1Total} (${row.v1Wins} wins)</td><td>${row.v2Total} (${row.v2Wins} wins)</td>
    <td class="${row.delta >= 0 ? 'delta-pos' : 'delta-neg'}">${row.delta >= 0 ? '+' : ''}${row.delta}</td></tr>`).join('');
  const changedRows = changed.map((c) => `<tr class="changed">
    <td>Playing ${c.playing} · order ${c.index}</td><td>${c.size}</td><td>${c.ceiling}</td>
    <td>${c.v1Bid ?? 'pass'}</td><td>${c.v2Bid ?? 'pass'}</td>
    <td>${c.v1Outcome}</td><td>${c.v2Outcome}</td></tr>`).join('');
  root.innerHTML = `
    <h2 style="margin-top:0">Version comparison — Taktik v1 vs Taktik v2</h2>
    <p class="note">v1 bids a flat margin (3, or 6 when capacity is scarce); v2 bids a share of each
      order's headroom, guards scarce capacity for fat orders, and spends leftovers in the
      endgame. Both versions face the same
      three opponents on the same fixed seeds <b>${LEAGUE_SEEDS.join(', ')}</b>.
      Overall delta: <span class="${totalDelta >= 0 ? 'delta-pos' : 'delta-neg'}">${totalDelta >= 0 ? '+' : ''}${totalDelta} points</span> for v2.</p>
    <table><thead><tr><th>Opponent</th><th>Taktik v1 total</th><th>Taktik v2 total</th><th>Delta (v2 − v1)</th></tr></thead>
      <tbody>${summaryRows}</tbody></table>
    <div class="controls" style="margin-top:18px">
      <label>Diff against opponent<select id="versions-opponent">
        ${summary.map((row) => `<option ${row.opponent === v.opponent ? 'selected' : ''}>${esc(row.opponent)}</option>`).join('')}
      </select></label>
      <label>Seed<input id="versions-seed" type="number" value="${v.seed}" style="width:110px"></label>
      <button class="action" id="versions-diff">Show changed orders</button>
      <span class="note">${changed.length} of 60 orders changed outcome or bid</span>
    </div>
    <table><thead><tr><th>Order</th><th>Size</th><th>Ceiling</th><th>v1 bid</th><th>v2 bid</th>
      <th>v1 outcome</th><th>v2 outcome</th></tr></thead><tbody>${changedRows}</tbody></table>
    ${rulesStrip}`;
  document.getElementById('versions-diff').onclick = () => {
    v.opponent = document.getElementById('versions-opponent').value;
    v.seed = Number(document.getElementById('versions-seed').value) || 0;
    renderVersionComparisonScreen();
  };
}

/** Developer screen: bot interface, example bot, duel-log export and import. */
export function renderDeveloperScreen() {
  const sample = state.arena.log ?? runDuel(sprintBot, taktikBotV2, 42);
  root.innerHTML = `
    <h2 style="margin-top:0">Developer — write your own bot</h2>
    <p>A bot is a plain object with a <b>name</b> and one function,
      <b>decideBid(visibleState)</b>, returning an <b>integer bid</b> or <b>null</b> to pass.
      The visible state is everything the rules let a bot see — never the rival's sealed bid:</p>
    <pre>visibleState = {
  seed, orderIndex, ordersTotal: 30, ordersLeft,
  orderSize,          // capacity units this order needs (1-5)
  priceCeiling,       // highest legal bid (8-28)
  costPerUnit: 3, orderCost,   // orderSize * 3
  ownCapacityLeft, ownScore, rivalScore,
  seat: 'A' | 'B', seatPriority: 'A',   // equal bids go to Seat A
  history: [ /* resolved orders so far this playing */ ]
}
// Valid bid: integer, &gt; orderCost, &lt;= priceCeiling, ownCapacityLeft &gt;= orderSize.
// Lowest valid bid wins; winner scores bid - orderCost and spends orderSize capacity.</pre>
    <p>Example — a cautious bot that only enters fat orders:</p>
    <pre>export const cautiousBot = {
  name: 'Cautious',
  strategy: 'Only bids when the ceiling leaves 6+ points of headroom.',
  decideBid(state) {
    if (state.ownCapacityLeft &lt; state.orderSize) return null;
    if (state.priceCeiling - state.orderCost &lt; 6) return null;
    return state.orderCost + 3;
  },
};
// Register it by adding it to referenceBots in src/reference-bots.js —
// it then appears in the arena pickers and the round-robin leaderboard.</pre>
    <div class="two-col">
      <div>
        <h3>Export duel log (JSON)</h3>
        <p class="note">Full log of ${esc(sample.botOne)} vs ${esc(sample.botTwo)}, seed ${sample.seed},
          hash #${sample.hash} — orders, both playings, every bid and reason.</p>
        <textarea id="export-text" readonly>${esc(exportDuelLogJson(sample))}</textarea>
        <p><button class="action" id="export-download">Download duel-log.json</button></p>
      </div>
      <div>
        <h3>Import duel log (JSON)</h3>
        <p class="note">Paste a log or choose a file. The hash is verified before the
          replay opens; a tampered log is refused.</p>
        <textarea id="import-text" placeholder="Paste botarena-duel-log/v1 JSON here"></textarea>
        <p><input type="file" id="import-file" accept=".json,application/json">
           <button class="action" id="import-load">Import &amp; open replay</button></p>
        <p class="note" id="import-status"></p>
      </div>
    </div>
    ${rulesStrip}`;
  document.getElementById('export-download').onclick = () => {
    const blob = new Blob([exportDuelLogJson(sample)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `botarena-duel-seed${sample.seed}-${sample.hash}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const loadImport = (text) => {
    const status = document.getElementById('import-status');
    try {
      const log = importDuelLogJson(text);
      state.replay = { botOne: log.botOne, botTwo: log.botTwo, seed: log.seed, log, step: 0 };
      status.textContent = `Imported seed ${log.seed}, hash #${log.hash} verified — opening replay…`;
      showScreen('replay');
    } catch (err) {
      status.textContent = `Import refused: ${err.message}`;
    }
  };
  document.getElementById('import-load').onclick = () =>
    loadImport(document.getElementById('import-text').value);
  document.getElementById('import-file').onchange = (event) => {
    const file = event.target.files[0];
    if (file) file.text().then(loadImport);
  };
}

const renderers = {
  arena: renderArenaScreen,
  replay: renderReplayScreen,
  leaderboard: renderLeaderboardScreen,
  versions: renderVersionComparisonScreen,
  developer: renderDeveloperScreen,
};

function showScreen(name) {
  state.screen = name;
  stopArenaTimer();
  document.querySelectorAll('#screen-nav button').forEach((button) =>
    button.classList.toggle('active', button.dataset.screen === name));
  renderers[name]();
}

document.querySelectorAll('#screen-nav button').forEach((button) => {
  button.onclick = () => showScreen(button.dataset.screen);
});

// Screenshot / deep-link mode: ?shot=arena|replay|leaderboard|versions&seed=42&step=17
const params = new URLSearchParams(location.search);
if (params.has('seed')) {
  state.arena.seed = Number(params.get('seed')) || 0;
  state.replay.seed = state.arena.seed;
}
if (params.has('step')) {
  state.arena.step = Math.min(59, Math.max(0, Number(params.get('step')) || 0));
  state.replay.step = state.arena.step;
}
showScreen(renderers[params.get('shot')] ? params.get('shot') : 'arena');
