// Wizard-Zähler: Spiellogik. Ohne DOM, damit `node --test` sie prüfen kann.
//
// Regeln (Standardwertung, siehe docs/regeln.md):
// - 60 Karten. Runde r bekommt r Karten je Spieler.
// - Anzahl Runden = 60 ÷ Spielerzahl, höchstens 20.
// - Ansage: Anzahl Stiche, die man glaubt zu machen (0 bis r).
// - Ansage stimmt: 20 + 10 × Stiche. Sonst: −10 × Abweichung.
//
// Ein Spiel ist eine feste Liste von Runden. Jede Runde hat eine Phase:
//   'bidding' (Ansagen) → 'playing' (Stiche) → 'done' (ausgewertet).
// Der Stand wird aus den abgeschlossenen Runden berechnet. Korrekturen sind
// deshalb jederzeit möglich: eine fertige Runde wird wieder geöffnet.

export const DECK_SIZE = 60;
export const MAX_ROUNDS = 20;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
export const NAME_MAX = 20;
export const PHASES = ['bidding', 'playing', 'done'];
const SAVE_VERSION = 1;

export function roundCount(playerCount) {
  if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new RangeError(`Spielerzahl muss zwischen ${MIN_PLAYERS} und ${MAX_PLAYERS} liegen`);
  }
  return Math.min(MAX_ROUNDS, Math.floor(DECK_SIZE / playerCount));
}

export function scoreRound(bid, tricks) {
  return bid === tricks ? 20 + 10 * tricks : -10 * Math.abs(bid - tricks);
}

export function dealerOf(roundIndex, playerCount, startDealer = 0) {
  return (startDealer + roundIndex) % playerCount;
}

// Reihenfolge der Ansagen: links vom Geber beginnend, der Geber sagt zuletzt.
export function bidOrder(dealer, playerCount) {
  return Array.from({ length: playerCount }, (_, k) => (dealer + 1 + k) % playerCount);
}

export function cleanName(raw, fallback = '') {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  return s || fallback;
}

const blank = (n) => Array.from({ length: n }, () => null);
const sumOf = (values) => values.reduce((a, v) => a + (v ?? 0), 0);

export function createGame({ names, lastBidderRule = false, startDealer = 0, startedAt = Date.now() }) {
  const count = names.length;
  const total = roundCount(count);
  if (!Number.isInteger(startDealer) || startDealer < 0 || startDealer >= count) {
    throw new RangeError('Ungültiger Geber');
  }
  return {
    version: SAVE_VERSION,
    startedAt,
    lastBidderRule: Boolean(lastBidderRule),
    startDealer,
    players: names.map((n, i) => ({ name: cleanName(n, `Spieler ${i + 1}`) })),
    rounds: Array.from({ length: total }, (_, r) => ({
      cards: r + 1,
      dealer: dealerOf(r, count, startDealer),
      phase: 'bidding',
      bids: blank(count),
      tricks: blank(count),
    })),
  };
}

// Neues Spiel mit denselben Spielern und Einstellungen.
export function rematch(game, startedAt = Date.now()) {
  return createGame({
    names: game.players.map((p) => p.name),
    lastBidderRule: game.lastBidderRule,
    startDealer: game.startDealer,
    startedAt,
  });
}

function assertPhase(round, phase) {
  if (round.phase !== phase) {
    throw new Error(`Diese Aktion ist nur in der Phase „${phase}“ erlaubt (aktuell „${round.phase}“)`);
  }
}

// ---------- Ansagen ----------

// Ist die Ansage erlaubt? Optionale Hausregel: Der Geber (letzter Ansager)
// darf die Ansagen nicht genau auf die Kartenzahl bringen.
export function bidIsAllowed(game, r, p, value) {
  const round = game.rounds[r];
  if (!Number.isInteger(value) || value < 0 || value > round.cards) return false;
  if (game.lastBidderRule && p === round.dealer) {
    const othersSet = round.bids.every((b, i) => i === p || b !== null);
    const othersSum = round.bids.reduce((a, b, i) => (i === p ? a : a + (b ?? 0)), 0);
    if (othersSet && othersSum + value === round.cards) return false;
  }
  return true;
}

export function setBid(game, r, p, value) {
  const round = game.rounds[r];
  assertPhase(round, 'bidding');
  if (!bidIsAllowed(game, r, p, value)) throw new RangeError('Diese Ansage ist nicht erlaubt');
  round.bids[p] = value;
}

// Nächster erlaubter Ansagewert in Richtung dir (+1 / −1), ohne etwas zu ändern.
// Null, wenn es in dieser Richtung keinen erlaubten Wert mehr gibt.
// Eine offene Ansage startet bei 0 (− ergibt 0, + ergibt 1).
export function nextBid(game, r, p, dir) {
  const round = game.rounds[r];
  const cur = round.bids[p];
  if (cur === null && dir < 0) return bidIsAllowed(game, r, p, 0) ? 0 : null;
  const from = cur ?? 0;
  for (let c = from + dir; c >= 0 && c <= round.cards; c += dir) {
    if (bidIsAllowed(game, r, p, c)) return c;
  }
  return null;
}

export function stepBid(game, r, p, dir) {
  const round = game.rounds[r];
  assertPhase(round, 'bidding');
  const next = nextBid(game, r, p, dir);
  if (next !== null) round.bids[p] = next;
  return round.bids[p];
}

export function confirmBids(game, r) {
  const round = game.rounds[r];
  assertPhase(round, 'bidding');
  if (round.bids.some((b) => b === null)) throw new Error('Nicht alle Ansagen sind gesetzt');
  if (game.lastBidderRule && sumOf(round.bids) === round.cards) {
    throw new Error('Die Summe der Ansagen darf nicht genau der Kartenzahl entsprechen');
  }
  round.phase = 'playing';
  round.tricks = blank(round.bids.length);
}

// Zurück zu den Ansagen. Die Ansagen bleiben erhalten, die Stiche werden verworfen.
export function backToBids(game, r) {
  const round = game.rounds[r];
  assertPhase(round, 'playing');
  round.phase = 'bidding';
  round.tricks = blank(round.bids.length);
}

// ---------- Stiche ----------

export function setTricks(game, r, p, value) {
  const round = game.rounds[r];
  assertPhase(round, 'playing');
  if (!Number.isInteger(value) || value < 0 || value > round.cards) {
    throw new RangeError('Stichzahl außerhalb des Bereichs');
  }
  round.tricks[p] = value;
}

// +1 / −1 auf die Stiche. Eine unberührte Zahl startet bei 0 (− ergibt 0, + ergibt 1).
export function stepTricks(game, r, p, dir) {
  const round = game.rounds[r];
  const cur = round.tricks[p];
  const next = cur === null && dir < 0 ? 0 : Math.min(round.cards, Math.max(0, (cur ?? 0) + dir));
  setTricks(game, r, p, next);
  return next;
}

// Summe der eingetragenen Stiche. Offene Felder zählen als 0.
export function trickState(round) {
  const sum = sumOf(round.tricks);
  return { sum, remaining: round.cards - sum, complete: sum === round.cards };
}

export function finishRound(game, r) {
  const round = game.rounds[r];
  assertPhase(round, 'playing');
  if (!trickState(round).complete) throw new Error('Die Stiche ergeben nicht die Kartenzahl');
  round.tricks = round.tricks.map((t) => t ?? 0);
  round.phase = 'done';
}

// Eine fertige Runde zur Korrektur wieder öffnen.
export function reopenRound(game, r) {
  const round = game.rounds[r];
  assertPhase(round, 'done');
  round.phase = 'playing';
}

// ---------- Abfragen ----------

export function currentRoundIndex(game) {
  return game.rounds.findIndex((round) => round.phase !== 'done');
}

export function isFinished(game) {
  return game.rounds.every((round) => round.phase === 'done');
}

export function roundPoints(round) {
  if (round.phase !== 'done') return null;
  return round.bids.map((bid, i) => scoreRound(bid, round.tricks[i]));
}

export function totals(game) {
  const sums = game.players.map(() => 0);
  for (const round of game.rounds) {
    const pts = roundPoints(round);
    if (pts) pts.forEach((v, i) => { sums[i] += v; });
  }
  return sums;
}

// Rangliste mit geteilten Plätzen bei Gleichstand (1, 1, 3, …).
export function ranking(game) {
  const sorted = totals(game)
    .map((total, index) => ({ index, name: game.players[index].name, total }))
    .sort((a, b) => b.total - a.total || a.index - b.index);
  let rank = 0;
  let prev = null;
  return sorted.map((entry, pos) => {
    if (entry.total !== prev) {
      rank = pos + 1;
      prev = entry.total;
    }
    return { ...entry, rank };
  });
}

export function playerStats(game) {
  return game.players.map((_, p) => {
    let exact = 0;
    let played = 0;
    let best = null;
    let worst = null;
    for (const round of game.rounds) {
      const pts = roundPoints(round);
      if (!pts) continue;
      played += 1;
      if (round.bids[p] === round.tricks[p]) exact += 1;
      best = best === null ? pts[p] : Math.max(best, pts[p]);
      worst = worst === null ? pts[p] : Math.min(worst, pts[p]);
    }
    return { exact, played, best, worst };
  });
}

// ---------- Speichern ----------

export function serialize(game) {
  return JSON.stringify(game);
}

export function deserialize(text) {
  let game;
  try {
    game = JSON.parse(text);
  } catch {
    return null;
  }
  return isValidGame(game) ? game : null;
}

function isValidGame(g) {
  if (!g || g.version !== SAVE_VERSION || !Array.isArray(g.players)) return false;
  const n = g.players.length;
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) return false;
  if (!Array.isArray(g.rounds) || g.rounds.length !== roundCount(n)) return false;
  return g.rounds.every((r, i) =>
    r &&
    r.cards === i + 1 &&
    PHASES.includes(r.phase) &&
    Array.isArray(r.bids) && r.bids.length === n &&
    Array.isArray(r.tricks) && r.tricks.length === n,
  );
}
