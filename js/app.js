// Wizard-Zähler: Oberfläche. Die Regeln stehen in game.js.
import * as G from './game.js';

const KEY_GAME = 'wizard-zaehler:spiel:v1';
const KEY_SETUP = 'wizard-zaehler:einstellungen:v1';
const COLORS = ['#f5c451', '#7cc4ff', '#ff7ab6', '#7ee2a8', '#b99bff', '#ff9d5c'];
const HOLD_DELAY = 380; // ms, bis aus Tippen Halten wird
const HOLD_STEP = 110; // ms zwischen Schritten beim Halten

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plural = (n, one, many) => (n === 1 ? one : many);
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
const icon = (id, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;

// ---------- Zustand und Speicher ----------

const app = {
  game: loadGame(),
  setup: loadSetup(),
  forceSetup: false, // „Startseite“ aus dem Menü: ein laufendes Spiel bleibt gespeichert
  lastResultIndex: -1,
};

function loadGame() {
  try {
    return G.deserialize(localStorage.getItem(KEY_GAME) ?? '');
  } catch {
    return null;
  }
}

function loadSetup() {
  let d = null;
  try {
    d = JSON.parse(localStorage.getItem(KEY_SETUP) ?? 'null');
  } catch {
    d = null;
  }
  const names = Array.isArray(d?.names)
    ? d.names.slice(0, G.MAX_PLAYERS).map((n) => String(n).slice(0, G.NAME_MAX))
    : [];
  if (names.length === 0) names.push('', '', '', '');
  return {
    names,
    lastBidderRule: Boolean(d?.lastBidderRule),
    startDealer: Number.isInteger(d?.startDealer) ? d.startDealer : 0,
  };
}

function store(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Speicher blockiert oder voll: die Sitzung läuft trotzdem weiter.
  }
}

const saveGame = () => store(KEY_GAME, app.game ? G.serialize(app.game) : null);
const saveSetup = () => store(KEY_SETUP, JSON.stringify(app.setup));

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 2400);
}

// Führt eine Aktion aus. Regelverstöße erscheinen als Hinweis statt als Absturz.
function attempt(fn) {
  try {
    return fn();
  } catch (err) {
    toast(err.message);
    return undefined;
  }
}

// ---------- Anzeige-Grundgerüst ----------

let lastView = null;

function render() {
  pendingRender = false;
  const g = app.game;
  const view = !g || (app.forceSetup && !G.isFinished(g)) ? 'setup' : G.isFinished(g) ? 'end' : 'game';
  const focusKey = document.activeElement?.dataset?.key;
  // Scroll-Stand der Leisten merken: das Neuzeichnen darf sie nicht zurücksetzen.
  const scrollKeep = ['standings', 'history'].map((id) => {
    const el = document.getElementById(id);
    return el && { el, x: el.scrollLeft, y: el.scrollTop };
  }).filter(Boolean);
  for (const id of ['setup', 'game', 'end']) $(`#${id}`).hidden = id !== view;
  if (view === 'setup') renderSetup();
  if (view === 'game') renderGame();
  if (view === 'end') renderEnd();
  for (const k of scrollKeep) {
    k.el.scrollLeft = k.x;
    k.el.scrollTop = k.y;
  }
  document.title = view === 'game'
    ? `Runde ${G.currentRoundIndex(g) + 1} · Wizard-Zähler`
    : 'Wizard-Zähler';
  if (lastView !== null && lastView !== view) {
    // Neuer Bildschirm: oben anfangen, Fokus auf die Überschrift (Tastatur und Screenreader).
    window.scrollTo({ top: 0 });
    $(`#${view}-title`).focus({ preventScroll: true });
  } else if (focusKey) {
    document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  }
  lastView = view;
}

// ---------- Startseite ----------

function renderSetup() {
  const s = app.setup;
  const n = s.names.length;
  $('#player-list').innerHTML = s.names.map((name, i) => `
    <li class="edit-row" style="--c:${COLORS[i]}">
      <span class="avatar" aria-hidden="true">${i + 1}</span>
      <input class="name-input" type="text" data-i="${i}" value="${esc(name)}" placeholder="Spieler ${i + 1}"
        maxlength="${G.NAME_MAX}" autocomplete="off" autocapitalize="words" enterkeyhint="next"
        aria-label="Name von Spieler ${i + 1}">
      <div class="edit-tools">
        <button type="button" class="icon-btn sm" data-act="up" data-i="${i}" aria-label="Spieler ${i + 1} nach oben" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
        <button type="button" class="icon-btn sm" data-act="down" data-i="${i}" aria-label="Spieler ${i + 1} nach unten" ${i === n - 1 ? 'disabled' : ''}>${icon('down')}</button>
        <button type="button" class="icon-btn sm danger-ghost" data-act="remove" data-i="${i}" aria-label="Spieler ${i + 1} entfernen" ${n <= G.MIN_PLAYERS ? 'disabled' : ''}>${icon('x')}</button>
      </div>
    </li>`).join('');

  $('#player-count').textContent = `${n} Spieler · ${G.roundCount(n)} Runden`;
  $('#btn-add').disabled = n >= G.MAX_PLAYERS;
  $('#opt-last-bidder').checked = s.lastBidderRule;
  renderDealerOptions();

  const g = app.game;
  const resume = $('#resume');
  resume.hidden = !(g && app.forceSetup && !G.isFinished(g));
  if (!resume.hidden) {
    $('#resume-title').textContent = `Runde ${G.currentRoundIndex(g) + 1} von ${g.rounds.length}`;
    $('#resume-players').textContent = g.players.map((p) => p.name).join(' · ');
  }
}

function renderDealerOptions() {
  const s = app.setup;
  if (s.startDealer >= s.names.length) s.startDealer = 0;
  $('#opt-dealer').innerHTML = s.names
    .map((_, i) => `<option value="${i}">${esc(setupName(i))}</option>`)
    .join('');
  $('#opt-dealer').value = String(s.startDealer);
}

const setupName = (i) => app.setup.names[i]?.trim() || `Spieler ${i + 1}`;

async function startGame() {
  // Ein noch nicht beendetes Spiel darf nicht stillschweigend verloren gehen.
  if (app.game && !G.isFinished(app.game)) {
    const ok = await confirmDialog('Das gespeicherte Spiel wird durch ein neues ersetzt.', 'Neues Spiel');
    if (!ok) return;
  }
  const names = app.setup.names.map((n, i) => G.cleanName(n, `Spieler ${i + 1}`));
  attempt(() => {
    app.game = G.createGame({
      names,
      lastBidderRule: app.setup.lastBidderRule,
      startDealer: app.setup.startDealer,
    });
  });
  app.forceSetup = false;
  app.lastResultIndex = -1;
  saveSetup();
  saveGame();
  render();
}

// ---------- Spielansicht ----------

function renderGame() {
  const g = app.game;
  const r = G.currentRoundIndex(g);
  const round = g.rounds[r];
  const total = g.rounds.length;

  $('#round-eyebrow').textContent = `Runde ${r + 1} von ${total}`;
  $('#game-title').textContent = `${round.cards} ${plural(round.cards, 'Karte', 'Karten')}`;

  $('#track').innerHTML = g.rounds
    .map((rd, i) => `<span class="dot${rd.phase === 'done' ? ' done' : ''}${i === r ? ' current' : ''}"></span>`)
    .join('');

  const phaseIndex = G.PHASES.indexOf(round.phase);
  $('#steps').innerHTML = [['Ansagen'], ['Stiche'], ['Wertung']]
    .map(([label], i) => {
      const state = i < phaseIndex ? 'past' : i === phaseIndex ? 'now' : 'next';
      return `<li class="step-item ${state}"><span>${i + 1}</span>${label}</li>`;
    })
    .join('');

  const order = G.bidOrder(round.dealer, g.players.length);
  if (round.phase === 'bidding') renderBidding(g, r, order);
  else renderTricks(g, r, order);
  renderStandings(g, r);
  renderHistory(g);
  renderFooter(round);
}

function meter(ratio, over) {
  const pct = Math.min(100, Math.max(0, ratio * 100));
  return `<div class="meter${over ? ' over' : ''}" aria-hidden="true"><span style="width:${pct}%"></span></div>`;
}

function renderBidding(g, r, order) {
  const round = g.rounds[r];
  const sum = round.bids.reduce((a, b) => a + (b ?? 0), 0);
  const open = round.bids.filter((b) => b === null).length;
  $('#round-summary').innerHTML = `
    <p>Geber <strong>${esc(g.players[round.dealer].name)}</strong> · Ansagen <strong>${sum}</strong> von ${round.cards}${open ? ` · ${open} offen` : ''}</p>
    ${meter(sum / round.cards, sum > round.cards)}`;

  $('#round-body').innerHTML = order.map((p) => {
    const value = round.bids[p];
    const hint = ruleHint(g, r, p);
    return playerCard(g, r, p, {
      kind: 'bid',
      label: 'Ansage',
      value,
      canUp: G.nextBid(g, r, p, 1) !== null,
      canDown: G.nextBid(g, r, p, -1) !== null,
      tag: round.dealer === p ? '<span class="tag">Geber</span>' : '',
      foot: value === null ? 'Ansage offen' : hint || `Ansage ${value}`,
      footCls: hint ? 'warn' : value === null ? 'muted' : '',
    });
  }).join('');
}

function ruleHint(g, r, p) {
  const round = g.rounds[r];
  if (!g.lastBidderRule || p !== round.dealer) return '';
  const others = round.bids.filter((_, i) => i !== p);
  if (others.some((b) => b === null)) return '';
  const forbidden = round.cards - others.reduce((a, b) => a + b, 0);
  return forbidden >= 0 && forbidden <= round.cards ? `Hausregel: ${forbidden} ist gesperrt` : '';
}

function renderTricks(g, r, order) {
  const round = g.rounds[r];
  const st = G.trickState(round);
  $('#round-summary').innerHTML = `
    <p>Stiche <strong>${st.sum}</strong> von ${round.cards} verteilt</p>
    ${meter(st.sum / round.cards, st.sum > round.cards)}`;

  $('#round-body').innerHTML = order.map((p) => {
    const bid = round.bids[p];
    const t = round.tricks[p];
    // Sind alle Stiche verteilt, gelten offene Felder als 0.
    const effective = t ?? (st.complete ? 0 : null);
    let status = 'offen';
    let footCls = 'muted';
    if (effective !== null) {
      const diff = effective - bid;
      if (diff === 0) [status, footCls] = ['✓ erfüllt', 'ok'];
      else if (diff > 0) [status, footCls] = [`${diff} zu viel`, 'bad'];
      else [status, footCls] = [`${-diff} zu wenig`, 'warn'];
      if (t === null) status += ' (0)';
    }
    return playerCard(g, r, p, {
      kind: 'tricks',
      label: 'Stiche',
      value: t,
      canUp: (t ?? 0) < round.cards,
      canDown: t === null || t > 0,
      tag: round.dealer === p ? '<span class="tag">Geber</span>' : '',
      foot: `Ansage ${bid} · ${status}`,
      footCls,
    });
  }).join('');
}

function playerCard(g, r, p, o) {
  const round = g.rounds[r];
  const name = g.players[p].name;
  const shown = o.value === null ? '–' : String(o.value);
  const key = `${o.kind}-${p}`;
  return `
    <li class="pcard" style="--c:${COLORS[p]}">
      <div class="pcard-row">
        <span class="avatar" aria-hidden="true">${p + 1}</span>
        <div class="pmeta">
          <div class="pline"><span class="pname">${esc(name)}</span>${o.tag}</div>
          <p class="pfoot ${o.footCls ?? ''}">${o.foot}</p>
        </div>
        <div class="stepper">
          <button type="button" class="step" data-step="-1" data-kind="${o.kind}" data-p="${p}" data-key="${key}-m"
            aria-label="${o.label} für ${esc(name)} verringern" ${o.canDown ? '' : 'disabled'}>${icon('minus')}</button>
          <div class="val${o.value === null ? ' open' : ''}" role="spinbutton" tabindex="0"
            data-kind="${o.kind}" data-p="${p}" data-key="${key}-v"
            aria-label="${o.label} für ${esc(name)}" aria-valuemin="0" aria-valuemax="${round.cards}"
            ${o.value === null ? '' : `aria-valuenow="${o.value}"`}
            aria-valuetext="${o.value === null ? 'noch nicht eingetragen' : o.value}">${shown}</div>
          <button type="button" class="step" data-step="1" data-kind="${o.kind}" data-p="${p}" data-key="${key}-p"
            aria-label="${o.label} für ${esc(name)} erhöhen" ${o.canUp ? '' : 'disabled'}>${icon('plus')}</button>
        </div>
      </div>
    </li>`;
}

function renderFooter(round) {
  const status = $('#status');
  const next = $('#btn-next');
  const back = $('#btn-back');
  if (round.phase === 'bidding') {
    const open = round.bids.filter((b) => b === null).length;
    status.textContent = open ? `Noch ${open} ${plural(open, 'Ansage', 'Ansagen')} offen` : 'Alle Ansagen eingetragen';
    status.className = `status${open ? '' : ' ok'}`;
    next.innerHTML = `Stiche eintragen ${icon('next')}`;
    next.dataset.action = 'confirm-bids';
    next.disabled = open > 0;
    back.hidden = true;
    return;
  }
  const st = G.trickState(round);
  if (st.complete) {
    status.textContent = `Alle ${round.cards} ${plural(round.cards, 'Stich', 'Stiche')} verteilt`;
    status.className = 'status ok';
  } else if (st.remaining > 0) {
    status.textContent = `Noch ${st.remaining} ${plural(st.remaining, 'Stich', 'Stiche')} zu verteilen`;
    status.className = 'status warn';
  } else {
    status.textContent = `${-st.remaining} ${plural(-st.remaining, 'Stich', 'Stiche')} zu viel`;
    status.className = 'status bad';
  }
  next.innerHTML = `Runde auswerten ${icon('check')}`;
  next.dataset.action = 'finish';
  next.disabled = !st.complete;
  back.hidden = false;
}

// Ein Stepper-Schritt. Gibt zurück, ob sich etwas geändert hat (für das Halten).
function step(kind, p, dir) {
  const g = app.game;
  const r = G.currentRoundIndex(g);
  const round = g.rounds[r];
  const current = () => (kind === 'bid' ? round.bids[p] : round.tricks[p]);
  const before = current();
  const changed = attempt(() => {
    if (kind === 'bid') G.stepBid(g, r, p, dir);
    else G.stepTricks(g, r, p, dir);
    return current() !== before;
  });
  if (!changed) return false;
  navigator.vibrate?.(6);
  saveGame();
  render();
  return true;
}

function confirmBids() {
  const r = G.currentRoundIndex(app.game);
  attempt(() => G.confirmBids(app.game, r));
  saveGame();
  render();
}

async function backToBids() {
  const r = G.currentRoundIndex(app.game);
  const round = app.game.rounds[r];
  if (round.tricks.some((t) => t !== null)) {
    const ok = await confirmDialog('Die eingetragenen Stiche dieser Runde werden verworfen. Die Ansagen bleiben erhalten.', 'Ansagen ändern');
    if (!ok) return;
  }
  attempt(() => G.backToBids(app.game, r));
  saveGame();
  render();
}

function finishRound() {
  const r = G.currentRoundIndex(app.game);
  const done = attempt(() => {
    G.finishRound(app.game, r);
    return true;
  });
  if (!done) return;
  app.lastResultIndex = r;
  saveGame();
  render();
  openResult(r);
}

function openResult(r) {
  const g = app.game;
  const round = g.rounds[r];
  const pts = G.roundPoints(round);
  const totals = G.totals(g);
  $('#result-eyebrow').textContent = `Runde ${r + 1} von ${g.rounds.length} · ${round.cards} ${plural(round.cards, 'Karte', 'Karten')}`;
  $('#result-body').innerHTML = g.players.map((pl, p) => `
    <tr style="--c:${COLORS[p]}">
      <th scope="row"><span class="avatar sm" aria-hidden="true">${p + 1}</span>${esc(pl.name)}</th>
      <td class="num">${round.bids[p]} / ${round.tricks[p]}</td>
      <td class="num ${pts[p] >= 0 ? 'pos' : 'neg'}"><strong>${signed(pts[p])}</strong></td>
      <td class="num">${totals[p]}</td>
    </tr>`).join('');
  $('#btn-result-next').textContent = G.isFinished(g) ? 'Endstand anzeigen' : 'Nächste Runde';
  $('#dlg-result').showModal();
}

// ---------- Auswertung (alle Runden) ----------

// Tabelle aller Runden. Wird im Verlauf und im Dialog verwendet.
function boardHtml(g) {
  const totals = G.totals(g);
  const leaders = new Set(G.ranking(g).filter((e) => e.rank === 1).map((e) => e.index));
  const current = G.isFinished(g) ? -1 : G.currentRoundIndex(g);
  const head = `<thead><tr>
      <th scope="col"><span class="w-long">Runde</span><span class="w-short">Nr.</span></th>
      ${g.players.map((pl, p) => `<th scope="col" style="--c:${COLORS[p]}"><span class="avatar sm" aria-hidden="true">${p + 1}</span><span class="th-name">${esc(pl.name)}</span></th>`).join('')}
      <th scope="col"><span class="sr-only">Aktion</span></th>
    </tr></thead>`;
  const rows = g.rounds.map((round, ri) => {
    const pts = G.roundPoints(round);
    const cells = round.bids.map((bid, p) => {
      if (pts) {
        return `<td><div class="cell"><small>${bid} / ${round.tricks[p]}</small><strong class="${pts[p] >= 0 ? 'pos' : 'neg'}">${signed(pts[p])}</strong></div></td>`;
      }
      const shownBid = bid ?? '–';
      // Bei vollständigen Stichen gelten offene Felder als 0, wie in der Stichansicht.
      const complete = round.phase === 'playing' && G.trickState(round).complete;
      const shownTricks = round.phase === 'playing' ? (round.tricks[p] ?? (complete ? 0 : '–')) : '–';
      return `<td><div class="cell open"><small>${shownBid} / ${shownTricks}</small></div></td>`;
    }).join('');
    const action = pts
      ? `<button type="button" class="icon-btn sm" data-act="reopen" data-r="${ri}" aria-label="Runde ${ri + 1} korrigieren" title="Runde korrigieren">${icon('edit')}</button>`
      : '';
    const cls = ri === current ? 'current' : round.phase === 'bidding' && ri > current ? 'future' : '';
    return `<tr class="${cls}">
      <th scope="row"><div class="rowhead"><span class="rnum">${ri + 1}</span><small>${round.cards} ${plural(round.cards, 'Karte', 'Karten')}</small></div></th>
      ${cells}<td class="action">${action}</td></tr>`;
  }).join('');
  const foot = `<tfoot><tr>
      <th scope="row"><span class="w-long">Summe</span><span class="w-short">Σ</span></th>
      ${totals.map((v, p) => `<td class="total${leaders.has(p) ? ' lead' : ''}">${leaders.has(p) ? icon('crown', 'crown') : ''}<strong>${v}</strong></td>`).join('')}
      <td></td></tr></tfoot>`;
  return `<table class="board">${head}<tbody>${rows}</tbody>${foot}</table>`;
}

// Verlauf in den Blick holen. Auf dem Handy liegt er unter der Eingabe.
function showHistory() {
  $('#history-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function openBoard() {
  if (!app.game) return;
  $('#board-table').innerHTML = boardHtml(app.game);
  $('#dlg-board').showModal();
}

// Zwischenstand: immer sichtbar oben. Zeigt Rang, Summe und die laufende Runde.
function renderStandings(g, r) {
  const round = g.rounds[r];
  const bar = $('#standings');
  // Ab fünf Spielern wird die Leiste auf schmalen Geräten dreispaltig und kompakter.
  bar.classList.toggle('many', g.players.length > 4);
  bar.innerHTML = G.ranking(g).map((e) => {
    const p = e.index;
    const bid = round.bids[p];
    const tricks = round.tricks[p] ?? '–';
    const long = round.phase === 'bidding'
      ? (bid === null ? 'Ansage offen' : `Ansage ${bid}`)
      : `Ansage ${bid} · ${tricks} Stiche`;
    const short = round.phase === 'bidding'
      ? (bid === null ? 'A. offen' : `A. ${bid}`)
      : `A. ${bid} · ${tricks} St.`;
    return `
      <div class="stand-chip${e.rank === 1 ? ' lead' : ''}" style="--c:${COLORS[p]}">
        <div class="stand-top"><span class="stand-rank">${e.rank}.</span><span class="stand-name">${esc(e.name)}</span></div>
        <div class="stand-bottom">
          <strong class="stand-score${e.total < 0 ? ' neg' : ''}">${e.total}</strong>
          <small class="stand-live"><span class="l-long">${long}</span><span class="l-short">${short}</span></small>
        </div>
      </div>`;
  }).join('');
}

// Verlauf: alle Runden. Fertige Runden lassen sich hier korrigieren.
function renderHistory(g) {
  const done = g.rounds.filter((rd) => rd.phase === 'done').length;
  $('#history-count').textContent = `${done} von ${g.rounds.length} Runden`;
  $('#history').innerHTML = boardHtml(g);
}

async function reopenRound(ri) {
  const ok = await confirmDialog(
    `Runde ${ri + 1} wird wieder geöffnet, damit du Ansagen oder Stiche korrigieren kannst. Danach wird neu ausgewertet.`,
    'Korrigieren',
  );
  if (!ok) return;
  attempt(() => G.reopenRound(app.game, ri));
  $('#dlg-board').close();
  app.lastResultIndex = -1;
  saveGame();
  render();
}

// ---------- Menü ----------

function openMenu() {
  const g = app.game;
  const round = g.rounds[G.currentRoundIndex(g)];
  const items = [
    ['history', 'table', 'Verlauf zeigen', 'Alle Runden, Punkte und Korrektur'],
    round.phase === 'playing' ? ['back', 'back', 'Ansagen dieser Runde ändern', 'Stiche verwerfen, Ansagen bleiben'] : null,
    ['home', 'back', 'Zur Startseite', 'Das Spiel bleibt gespeichert'],
    ['cancel', 'trash', 'Spiel abbrechen', 'Verwirft den Stand unwiderruflich'],
  ].filter(Boolean);
  $('#menu-list').innerHTML = items.map(([id, ic, title, sub]) => `
    <button type="button" class="menu-item${id === 'cancel' ? ' danger-item' : ''}" data-menu="${id}">
      ${icon(ic)}<span><strong>${title}</strong><small>${sub}</small></span>
    </button>`).join('');
  $('#dlg-menu').showModal();
}

async function menuAction(id) {
  $('#dlg-menu').close();
  if (id === 'history') return showHistory();
  if (id === 'back') return backToBids();
  if (id === 'home') {
    app.forceSetup = true;
    return render();
  }
  if (id === 'cancel') {
    const ok = await confirmDialog('Das laufende Spiel wird gelöscht. Das lässt sich nicht rückgängig machen.', 'Spiel löschen');
    if (!ok) return;
    discardGame();
  }
}

function discardGame() {
  app.game = null;
  app.forceSetup = false;
  app.lastResultIndex = -1;
  saveGame();
  render();
}

// ---------- Bestätigungsdialog ----------

function confirmDialog(text, okLabel) {
  const dlg = $('#dlg-confirm');
  $('#confirm-text').textContent = text;
  $('#btn-confirm-yes').textContent = okLabel;
  return new Promise((resolve) => {
    const ac = new AbortController();
    const finish = (value) => {
      ac.abort();
      dlg.close();
      resolve(value);
    };
    $('#btn-confirm-yes').addEventListener('click', () => finish(true), { signal: ac.signal });
    $('#btn-confirm-no').addEventListener('click', () => finish(false), { signal: ac.signal });
    // Escape, Hintergrund-Klick oder ein anderer Schließweg zählt als „Nein“.
    dlg.addEventListener('close', () => finish(false), { signal: ac.signal });
    dlg.showModal();
  });
}

// ---------- Endstand ----------

function renderEnd() {
  const g = app.game;
  const rank = G.ranking(g);
  const stats = G.playerStats(g);
  $('#end-sub').textContent = `Nach ${g.rounds.length} Runden · ${g.players.length} Spieler`;

  const podium = [2, 1, 3]
    .map((k) => ({ k, entries: rank.filter((e) => e.rank === k) }))
    .filter((group) => group.entries.length);
  $('#podium').innerHTML = podium.map(({ k, entries }) => `
    <li class="pod pod-${k}">
      <span class="eyebrow">${k}. Platz</span>
      ${entries.map((e) => `<span class="avatar big" style="--c:${COLORS[e.index]}" aria-hidden="true">${e.index + 1}</span><span class="pod-name">${esc(e.name)}</span><strong class="pod-score">${e.total}</strong>`).join('')}
    </li>`).join('');

  $('#ranking').innerHTML = rank.map((e) => `
    <li style="--c:${COLORS[e.index]}">
      <span class="rank">${e.rank}.</span>
      <span class="avatar sm" aria-hidden="true">${e.index + 1}</span>
      <span class="pname">${esc(e.name)}</span>
      <strong class="score">${e.total}</strong>
    </li>`).join('');

  $('#stats').innerHTML = g.players.map((pl, p) => {
    const s = stats[p];
    const share = s.played ? `${s.exact} von ${s.played}` : '–';
    return `<li class="stat" style="--c:${COLORS[p]}">
      <h3>${esc(pl.name)}</h3>
      <dl>
        <dt>Ansage erfüllt</dt><dd>${share}</dd>
        <dt>Beste Runde</dt><dd>${s.best === null ? '–' : signed(s.best)}</dd>
        <dt>Schlechteste</dt><dd>${s.worst === null ? '–' : signed(s.worst)}</dd>
      </dl>
    </li>`;
  }).join('');

  const sparkles = $('.sparkles');
  if (!sparkles.childElementCount) {
    sparkles.innerHTML = Array.from({ length: 22 }, (_, i) =>
      `<span style="left:${(i * 37) % 100}%;animation-delay:${(i * 0.23) % 2.4}s;--s:${0.6 + ((i * 13) % 10) / 10}"></span>`,
    ).join('');
  }
}

// ---------- Ereignisse ----------

function setupEvents() {
  // Startseite: Namen und Einstellungen
  $('#setup').addEventListener('input', (e) => {
    if (!e.target.matches('.name-input')) return;
    app.setup.names[Number(e.target.dataset.i)] = e.target.value;
    saveSetup();
    renderDealerOptions();
  });
  $('#setup').addEventListener('change', (e) => {
    if (e.target.id === 'opt-dealer') app.setup.startDealer = Number(e.target.value);
    if (e.target.id === 'opt-last-bidder') app.setup.lastBidderRule = e.target.checked;
    saveSetup();
  });
  $('#btn-add').addEventListener('click', () => {
    if (app.setup.names.length >= G.MAX_PLAYERS) return;
    app.setup.names.push('');
    saveSetup();
    renderSetup();
    $(`.name-input[data-i="${app.setup.names.length - 1}"]`)?.focus();
  });
  $('#player-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn || btn.disabled) return;
    const i = Number(btn.dataset.i);
    const names = app.setup.names;
    if (btn.dataset.act === 'up') [names[i - 1], names[i]] = [names[i], names[i - 1]];
    if (btn.dataset.act === 'down') [names[i + 1], names[i]] = [names[i], names[i + 1]];
    if (btn.dataset.act === 'remove' && names.length > G.MIN_PLAYERS) names.splice(i, 1);
    saveSetup();
    renderSetup();
  });
  $('#btn-start').addEventListener('click', startGame);
  $('#btn-resume').addEventListener('click', () => {
    app.forceSetup = false;
    render();
  });
  $('#btn-discard').addEventListener('click', async () => {
    const ok = await confirmDialog('Das gespeicherte Spiel wird gelöscht.', 'Verwerfen');
    if (ok) discardGame();
  });

  // Spielansicht
  $('#btn-next').addEventListener('click', (e) => {
    // Nur eine Aktion pro Klick: confirmBids() ändert danach den Knopf selbst.
    const action = e.currentTarget.dataset.action;
    if (action === 'confirm-bids') confirmBids();
    else if (action === 'finish') finishRound();
  });
  $('#btn-back').addEventListener('click', backToBids);
  $('#btn-to-history').addEventListener('click', showHistory);
  $('#btn-menu').addEventListener('click', openMenu);

  // Endstand
  $('#btn-end-board').addEventListener('click', openBoard);
  $('#btn-rematch').addEventListener('click', () => {
    app.game = G.rematch(app.game);
    app.lastResultIndex = -1;
    saveGame();
    render();
  });
  $('#btn-new').addEventListener('click', discardGame);

  // Dialoge: Schließen per Knopf oder Klick auf den Hintergrund
  document.querySelectorAll('dialog.sheet').forEach((dlg) => {
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg || e.target.closest('[data-close]')) dlg.close();
    });
  });

  // Menü und Auswertung: dynamische Schaltflächen
  $('#menu-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-menu]');
    if (btn) menuAction(btn.dataset.menu);
  });
  // „Korrigieren“ gibt es im Verlauf auf der Spielseite und im Auswertungsdialog
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act="reopen"]');
    if (btn) reopenRound(Number(btn.dataset.r));
  });

  setupStepper();
  setupValueEdit();
}

// Stepper: Tippen, Halten zum Wiederholen, Pfeiltasten bei Fokus auf dem Wert.
function setupStepper() {
  let holdTimer = 0;
  let holdRepeat = 0;
  let holding = false;
  let suppressClick = false; // nur der Klick direkt nach einem Halten wird verschluckt

  const stopHold = () => {
    clearTimeout(holdTimer);
    clearInterval(holdRepeat);
    holdTimer = 0;
    holdRepeat = 0;
    if (holding) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 50); // der Klick folgt sofort auf das Loslassen
    }
    holding = false;
  };

  document.addEventListener('pointerdown', (e) => {
    suppressClick = false;
    const btn = e.target.closest('.step');
    if (!btn || btn.disabled || e.button > 0) return;
    const kind = btn.dataset.kind;
    const p = Number(btn.dataset.p);
    const dir = Number(btn.dataset.step);
    holdTimer = setTimeout(() => {
      holding = true;
      step(kind, p, dir);
      holdRepeat = setInterval(() => {
        if (!step(kind, p, dir)) stopHold();
      }, HOLD_STEP);
    }, HOLD_DELAY);
  });
  window.addEventListener('pointerup', stopHold);
  window.addEventListener('pointercancel', stopHold);

  document.addEventListener('click', (e) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const btn = e.target.closest('.step');
    if (!btn || btn.disabled) return;
    step(btn.dataset.kind, Number(btn.dataset.p), Number(btn.dataset.step));
  });

  document.addEventListener('keydown', (e) => {
    const val = e.target.closest?.('.val[role="spinbutton"]');
    if (!val || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    step(val.dataset.kind, Number(val.dataset.p), e.key === 'ArrowUp' ? 1 : -1);
  });
}

// ---------- Direkte Eingabe im Zahlenfeld ----------
// Klick (oder Enter/Leertaste, oder eine Ziffer, auch vom Num-Block) öffnet das Feld.
// Enter übernimmt den Wert, Escape verwirft ihn, Verlassen des Feldes übernimmt gültige Werte.
// Berührung auf einen Stepper oder ein Zahlenfeld: Verlässt das Eingabefeld
// dadurch, wird nicht die ganze Seite neu gezeichnet (der Klick würde verloren
// gehen). Stattdessen wird das Zahlenfeld zurückgesetzt und danach neu gezeichnet.
let tapOnControl = false;
let tapAt = 0;
let pendingRender = false;

// Ersetzt das Eingabefeld wieder durch das Zahlenfeld, ohne die Seite neu zu zeichnen.
function restoreVal(input, val, value) {
  val.textContent = value === null ? '–' : String(value);
  val.classList.toggle('open', value === null);
  if (value === null) val.removeAttribute('aria-valuenow');
  else val.setAttribute('aria-valuenow', String(value));
  val.setAttribute('aria-valuetext', value === null ? 'noch nicht eingetragen' : String(value));
  input.replaceWith(val);
}

function startEdit(val, seed = null) {
  if (!val || val.tagName === 'INPUT') return;
  const kind = val.dataset.kind;
  const p = Number(val.dataset.p);
  const r = G.currentRoundIndex(app.game);
  if (r < 0) return;
  const round = app.game.rounds[r];
  const cur = kind === 'bid' ? round.bids[p] : round.tricks[p];

  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'numeric';
  input.pattern = '[0-9]*';
  input.maxLength = 2;
  input.autocomplete = 'off';
  input.enterKeyHint = 'done';
  input.className = 'val-input';
  input.dataset.key = val.dataset.key;
  input.dataset.kind = kind;
  input.dataset.p = String(p);
  input.setAttribute('aria-label', val.getAttribute('aria-label'));
  input.placeholder = '–';
  input.value = seed ?? (cur === null ? '' : String(cur));
  input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, ''); });

  let done = false;
  // Schließt das Feld. Ohne Berührung eines Bedienelements wird neu gezeichnet;
  // sonst wird nur das Zahlenfeld wiederhergestellt und beim nächsten Klick neu gezeichnet.
  const close = (value, changed, quiet) => {
    done = true;
    if (changed) {
      saveGame();
      navigator.vibrate?.(6);
    }
    if (quiet) {
      restoreVal(input, val, value);
      pendingRender = true;
    } else {
      render();
    }
  };
  const commit = (mode) => {
    if (done) return;
    const quiet = mode === 'blur' && tapOnControl && performance.now() - tapAt < 800;
    const text = input.value.trim();
    if (mode === 'cancel' || text === '') return close(cur, false, quiet);
    const n = Number(text);
    const ok = attempt(() => {
      if (n < 0 || n > round.cards) throw new RangeError(`Erlaubt sind 0 bis ${round.cards}`);
      if (kind === 'bid') G.setBid(app.game, r, p, n);
      else G.setTricks(app.game, r, p, n);
      return true;
    });
    if (ok) return close(n, true, quiet);
    // Ungültig: beim Verlassen verwerfen, sonst Feld offen lassen
    if (mode === 'blur') return close(cur, false, quiet);
    input.select();
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); commit('enter'); }
    else if (e.key === 'Escape') { e.preventDefault(); commit('cancel'); }
  });
  input.addEventListener('blur', () => commit('blur'));

  val.replaceWith(input);
  input.focus();
  if (seed === null) input.select();
  else input.setSelectionRange(input.value.length, input.value.length);
}

function setupValueEdit() {
  document.addEventListener('pointerdown', (e) => {
    tapOnControl = !!e.target.closest?.('.step, .val');
    tapAt = performance.now();
  }, true);
  document.addEventListener('click', (e) => {
    const target = e.target.closest?.('.val[role="spinbutton"]');
    const key = target?.dataset.key;
    if (pendingRender) render();
    if (target) startEdit(document.querySelector(`[data-key="${CSS.escape(key)}"]`));
  });
  document.addEventListener('keydown', (e) => {
    const val = e.target.closest?.('.val[role="spinbutton"]');
    if (!val) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      startEdit(val);
    } else if (/^[0-9]$/.test(e.key)) {
      // Ziffern auch vom Num-Block (e.key bleibt dort 0–9)
      e.preventDefault();
      startEdit(val, e.key);
    }
  });
}

// ---------- Start ----------

setupEvents();
render();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
