import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/game.js';

const names = (n) => Array.from({ length: n }, (_, i) => `P${i + 1}`);
const make = (n, opts = {}) => G.createGame({ names: names(n), startedAt: 0, ...opts });

// Hilfsfunktion: eine Runde komplett durchspielen.
function playRound(game, r, bids, tricks) {
  bids.forEach((b, p) => G.setBid(game, r, p, b));
  G.confirmBids(game, r);
  tricks.forEach((t, p) => G.setTricks(game, r, p, t));
  G.finishRound(game, r);
}

test('Rundenzahl: 60 Karten, höchstens 20 Runden', () => {
  assert.equal(G.roundCount(3), 20);
  assert.equal(G.roundCount(4), 15);
  assert.equal(G.roundCount(5), 12);
  assert.equal(G.roundCount(6), 10);
  assert.throws(() => G.roundCount(2), RangeError);
  assert.throws(() => G.roundCount(7), RangeError);
  assert.throws(() => G.roundCount(4.5), RangeError);
});

test('Wertung: richtige Ansage 20 + 10 je Stich, falsche −10 je Abweichung', () => {
  assert.equal(G.scoreRound(0, 0), 20);
  assert.equal(G.scoreRound(2, 2), 40);
  assert.equal(G.scoreRound(3, 3), 50);
  assert.equal(G.scoreRound(2, 0), -20);
  assert.equal(G.scoreRound(0, 3), -30);
  assert.equal(G.scoreRound(4, 1), -30);
});

test('Geber wandert pro Runde weiter, Ansagen beginnen links vom Geber', () => {
  const game = make(4);
  assert.deepEqual(game.rounds.map((r) => r.dealer).slice(0, 6), [0, 1, 2, 3, 0, 1]);
  assert.deepEqual(G.bidOrder(0, 4), [1, 2, 3, 0]);
  assert.deepEqual(G.bidOrder(3, 4), [0, 1, 2, 3]);
});

test('Startgeber lässt sich festlegen', () => {
  const game = make(3, { startDealer: 2 });
  assert.deepEqual(game.rounds.map((r) => r.dealer).slice(0, 3), [2, 0, 1]);
});

test('createGame: Runden 1..n Karten, leere Namen bekommen einen Standardnamen', () => {
  const game = G.createGame({ names: ['  Anna  ', '', 'Ben', 'Clara'], startedAt: 0 });
  assert.equal(game.rounds.length, 15);
  assert.deepEqual(game.rounds.slice(0, 3).map((r) => r.cards), [1, 2, 3]);
  assert.deepEqual(game.players.map((p) => p.name), ['Anna', 'Spieler 2', 'Ben', 'Clara']);
});

test('Namen werden gekürzt und Leerzeichen zusammengezogen', () => {
  assert.equal(G.cleanName('  Zwei   Worte  '), 'Zwei Worte');
  assert.equal(G.cleanName('x'.repeat(50)).length, G.NAME_MAX);
});

test('Ansagen sind auf 0 bis Kartenzahl begrenzt', () => {
  const game = make(3);
  assert.throws(() => G.setBid(game, 1, 0, 3), RangeError); // Runde 2 hat 2 Karten
  assert.throws(() => G.setBid(game, 0, 0, -1), RangeError);
  G.setBid(game, 1, 0, 2);
  assert.equal(game.rounds[1].bids[0], 2);
});

test('stepBid: erste Berührung startet bei 0, Grenzen werden eingehalten', () => {
  const game = make(3);
  assert.equal(G.stepBid(game, 1, 0, -1), 0); // unberührt, − ergibt 0
  assert.equal(G.stepBid(game, 1, 0, 1), 1);
  assert.equal(G.stepBid(game, 1, 0, 1), 2);
  assert.equal(G.stepBid(game, 1, 0, 1), 2); // Maximum = Kartenzahl
  assert.equal(G.stepBid(game, 1, 1, 1), 1); // unberührt, + ergibt 1
});

test('Hausregel: der Geber darf die Ansagen nicht auf die Kartenzahl bringen', () => {
  const game = make(3, { lastBidderRule: true });
  // Runde Index 3: 4 Karten, Geber ist Spieler 0 (20 Runden, Start bei 0)
  const r = 3;
  assert.equal(game.rounds[r].dealer, 0);
  assert.equal(game.rounds[r].cards, 4);
  G.setBid(game, r, 1, 2);
  G.setBid(game, r, 2, 1);
  assert.equal(G.bidIsAllowed(game, r, 0, 1), false); // 2+1+1 = 4 verboten
  assert.equal(G.bidIsAllowed(game, r, 0, 0), true);
  assert.equal(G.stepBid(game, r, 0, 1), 2); // unberührt, + springt über die verbotene 1
  assert.equal(G.stepBid(game, r, 0, -1), 0);
  assert.throws(() => G.setBid(game, r, 0, 1), RangeError);
});

test('Hausregel gilt nur für den Geber, nicht für andere Spieler', () => {
  const game = make(3, { lastBidderRule: true });
  G.setBid(game, 2, 1, 1);
  G.setBid(game, 2, 2, 1);
  assert.equal(G.bidIsAllowed(game, 2, 1, 1), true);
});

test('Hausregel wird beim Bestätigen der Ansagen nochmals geprüft', () => {
  const game = make(3, { lastBidderRule: true });
  G.setBid(game, 0, 0, 0);
  G.setBid(game, 0, 1, 1); // Runde 1 hat 1 Karte: Summe 1 = Kartenzahl
  G.setBid(game, 0, 2, 0);
  assert.throws(() => G.confirmBids(game, 0), /Kartenzahl/);
});

test('Phasen: Ansagen → Stiche → ausgewertet, mit Prüfungen', () => {
  const game = make(3);
  assert.throws(() => G.confirmBids(game, 0), /Nicht alle Ansagen/);
  G.setBid(game, 0, 0, 0);
  G.setBid(game, 0, 1, 1);
  G.setBid(game, 0, 2, 0);
  G.confirmBids(game, 0);
  assert.equal(game.rounds[0].phase, 'playing');
  assert.throws(() => G.setBid(game, 0, 0, 0), /Phase/);
  assert.throws(() => G.finishRound(game, 0), /Kartenzahl/);
  G.setTricks(game, 0, 1, 1);
  G.finishRound(game, 0);
  assert.equal(game.rounds[0].phase, 'done');
  assert.deepEqual(game.rounds[0].tricks, [0, 1, 0]);
});

test('Offene Stichfelder zählen beim Auswerten als 0, wenn die Summe passt', () => {
  const game = make(3);
  [1, 0, 1].forEach((b, p) => G.setBid(game, 1, p, b));
  G.confirmBids(game, 1);
  G.setTricks(game, 1, 0, 2); // Runde hat 2 Karten, die anderen bleiben offen
  G.finishRound(game, 1);
  assert.deepEqual(game.rounds[1].tricks, [2, 0, 0]);
});

test('Stiche mit falscher Summe lassen sich nicht auswerten', () => {
  const game = make(3);
  G.setBid(game, 0, 0, 1);
  G.setBid(game, 0, 1, 0);
  G.setBid(game, 0, 2, 0);
  G.confirmBids(game, 0);
  G.setTricks(game, 0, 0, 0);
  assert.equal(G.trickState(game.rounds[0]).remaining, 1);
  assert.throws(() => G.finishRound(game, 0), /Kartenzahl/);
  G.stepTricks(game, 0, 0, 1);
  G.finishRound(game, 0);
  assert.equal(game.rounds[0].phase, 'done');
});

test('stepTricks: unberührt startet bei 0 und begrenzt auf die Kartenzahl', () => {
  const game = make(3);
  G.setBid(game, 0, 0, 0);
  G.setBid(game, 0, 1, 0);
  G.setBid(game, 0, 2, 0);
  G.confirmBids(game, 0);
  assert.equal(G.stepTricks(game, 0, 0, -1), 0);
  assert.equal(G.stepTricks(game, 0, 0, 1), 1);
  assert.equal(G.stepTricks(game, 0, 0, 1), 1); // Kartenzahl 1
});

test('backToBids verwirft Stiche, behält Ansagen', () => {
  const game = make(3);
  G.setBid(game, 0, 0, 1);
  G.setBid(game, 0, 1, 0);
  G.setBid(game, 0, 2, 0);
  G.confirmBids(game, 0);
  G.setTricks(game, 0, 0, 1);
  G.backToBids(game, 0);
  assert.equal(game.rounds[0].phase, 'bidding');
  assert.deepEqual(game.rounds[0].bids, [1, 0, 0]);
  assert.deepEqual(game.rounds[0].tricks, [null, null, null]);
});

test('Summen und Rangliste über mehrere Runden', () => {
  const game = make(3);
  playRound(game, 0, [0, 1, 0], [0, 0, 1]); // P1: 20; P2: −10; P3: −10
  playRound(game, 1, [1, 1, 0], [1, 0, 1]); // P1: 30; P2: −10; P3: −10
  assert.deepEqual(G.totals(game), [50, -20, -20]);
  const rank = G.ranking(game);
  assert.deepEqual(rank.map((e) => [e.name, e.total, e.rank]), [
    ['P1', 50, 1],
    ['P2', -20, 2],
    ['P3', -20, 2],
  ]);
});

test('Offene Runden zählen nicht in die Summe', () => {
  const game = make(3);
  G.setBid(game, 0, 0, 0);
  assert.deepEqual(G.totals(game), [0, 0, 0]);
  assert.equal(G.roundPoints(game.rounds[0]), null);
});

test('currentRoundIndex und isFinished', () => {
  const game = make(3);
  assert.equal(G.currentRoundIndex(game), 0);
  for (let r = 0; r < game.rounds.length; r++) {
    const cards = game.rounds[r].cards;
    playRound(game, r, [cards, 0, 0], [cards, 0, 0]);
  }
  assert.equal(G.currentRoundIndex(game), -1);
  assert.equal(G.isFinished(game), true);
});

test('reopenRound öffnet eine fertige Runde zur Korrektur', () => {
  const game = make(3);
  playRound(game, 0, [0, 1, 0], [0, 1, 0]);
  playRound(game, 1, [0, 0, 0], [1, 1, 0]);
  assert.throws(() => G.reopenRound(game, 2), /Phase/);
  G.reopenRound(game, 0);
  assert.equal(game.rounds[0].phase, 'playing');
  assert.equal(G.currentRoundIndex(game), 0);
  G.setTricks(game, 0, 0, 0);
  G.setTricks(game, 0, 1, 0);
  G.setTricks(game, 0, 2, 1);
  G.finishRound(game, 0);
  // Ansagen [0,1,0], Stiche [0,0,1]: 20, −10, −10
  assert.deepEqual(G.roundPoints(game.rounds[0]), [20, -10, -10]);
});

test('playerStats zählt genaue Treffer und Extremwerte', () => {
  const game = make(3);
  playRound(game, 0, [0, 1, 0], [0, 1, 0]); // P1 0/0 ✓ 20, P2 1/1 ✓ 30, P3 0/0 ✓ 20
  playRound(game, 1, [2, 0, 0], [0, 1, 1]); // P1 −20, P2 −10, P3 −10
  const s = G.playerStats(game);
  assert.deepEqual(s[0], { exact: 1, played: 2, best: 20, worst: -20 });
  assert.deepEqual(s[1], { exact: 1, played: 2, best: 30, worst: -10 });
});

test('Speichern und Laden: Roundtrip und Ablehnung defekter Daten', () => {
  const game = make(4);
  G.setBid(game, 0, 0, 1);
  const copy = G.deserialize(G.serialize(game));
  assert.deepEqual(copy, game);
  assert.equal(G.deserialize('{kaputt'), null);
  assert.equal(G.deserialize(JSON.stringify({ ...game, version: 99 })), null);
  assert.equal(G.deserialize(JSON.stringify({ ...game, rounds: game.rounds.slice(1) })), null);
  const broken = JSON.parse(G.serialize(game));
  broken.rounds[0].phase = 'irgendwas';
  assert.equal(G.deserialize(JSON.stringify(broken)), null);
});

test('rematch behält Namen und Einstellungen, setzt Stand zurück', () => {
  const game = make(3, { lastBidderRule: true, startDealer: 1 });
  playRound(game, 0, [0, 0, 0], [0, 0, 1]); // Geber ist Spieler 1, Summe 0 ≠ 1
  const next = G.rematch(game, 5);
  assert.deepEqual(next.players, game.players);
  assert.equal(next.lastBidderRule, true);
  assert.equal(next.startDealer, 1);
  assert.deepEqual(G.totals(next), [0, 0, 0]);
  assert.equal(next.startedAt, 5);
});
