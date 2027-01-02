// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figure on the top edge of Claude Code's open request card, as the Claude Code panel's new look draws it
 * (media/claude-perch.js and .css, the wiring in media/chat.js): 12 cells by 9, the cell 3px rounded to whole device
 * pixels, its body and hand in Claude's orange and its eyes dark; 20px in from the card's right edge with its foot on
 * the card's top; climbing up in four steps over .24s after .26s for a question or a plan and after 4s for any other
 * request, then its hand going down a cell and back twice over .36s each; not drawn under a view of 600px, on a card in
 * its tall room or in a high contrast theme, hidden while less than 97% of it is in sight; and part of its card for
 * the log's requests (claude-command-cap.js asksOnly).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { colour, resolve } = require('./palette');
const P = require('../../media/claude-perch.js');
const C = require('../../media/claude-command-cap.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-perch.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/* The declarations of the rule whose selector list is `selector`, outside any block. */
function rule(selector) {
  const flat = CSS.replace(/@(media|keyframes)[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].trim().replace(/\s+/g, ' ') !== selector) continue;
    const out = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim().replace(/\s+/g, ' '); }
    return out;
  }
  return null;
}
const B = 'body[data-agent="Claude Code"]';

/* The cells path `d` fills, as "x,y" (the path's own rectangles, M x y h w v 1 h -w z). */
function cellsOf(d) {
  const out = new Set();
  for (const m of d.matchAll(/M(-?\d+) (-?\d+)h(\d+)v1h-(\d+)z/g)) {
    const [x, y, w, back] = [m[1], m[2], m[3], m[4]].map(Number);
    assert.equal(w, back, 'each rectangle closes on itself');
    for (let i = 0; i < w; i++) out.add(`${x + i},${y}`);
  }
  assert.equal(d.replace(/M-?\d+ -?\d+h\d+v1h-\d+z/g, ''), '', 'the path is rectangles only');
  return out;
}

test('the figure is 12 cells by 9: a body of 8 by 6 with an arm at its left and four legs, a raised hand and two eyes', () => {
  assert.equal(P.FIGURE.length, P.ROWS);
  for (const line of P.FIGURE) assert.equal(line.length, P.COLS);
  const body = cellsOf(P.pathOf('b')), hand = cellsOf(P.pathOf('h')), eyes = cellsOf(P.pathOf('e'));
  const box = (x0, y0, w, h) => { const s = []; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) s.push(`${x},${y}`); return s; };
  const want = new Set([...box(2, 0, 8, 6), ...box(0, 2, 2, 2), ...box(2, 6, 1, 2), ...box(4, 6, 1, 2), ...box(7, 6, 1, 2), ...box(9, 6, 1, 2)]);
  for (const e of ['3,1', '8,1']) want.delete(e);
  assert.deepEqual([...body].sort(), [...want].sort(), 'the body, its arm and its legs');
  assert.deepEqual([...hand].sort(), box(10, -1, 2, 2).sort(), 'the hand, raised over the body at its right');
  assert.deepEqual([...eyes].sort(), ['3,1', '8,1'], 'the two eyes on the body\'s second row');
});

test('a cell is 3 CSS pixels rounded to whole device pixels, at least one', () => {
  assert.equal(P.cellOf(1), 3);
  assert.equal(P.cellOf(2), 3);
  assert.equal(P.cellOf(1.25), 4 / 1.25);
  assert.equal(P.cellOf(1.5), 4 / 1.5);
  assert.equal(P.cellOf(0.25), 1 / 0.25);
  assert.equal(P.cellOf(undefined), 3);
});

test('a question and a plan to review have their figure climb soon, any other request late', () => {
  assert.equal(P.lateFor('AskUserQuestion'), false);
  assert.equal(P.lateFor('ExitPlanMode'), false);
  for (const t of ['Bash', 'Edit', 'Write', 'mcp__ide__getDiagnostics', '', undefined]) assert.equal(P.lateFor(t), true, String(t));
});

test('the figure is not drawn under a view of 600px, nor on a card in its tall room', () => {
  assert.equal(P.offOf({ view: 599.5, scale: 1 }), 'view');
  assert.equal(P.offOf({ view: 600, scale: 1 }), '');
  assert.equal(P.offOf({ view: 800, scale: 1, takesTop: true }), 'tall');
  assert.equal(P.offOf({ view: 650, scale: 1, over: true }), '', 'at the chat\'s 13px a card over its room keeps it');
  assert.equal(P.offOf({ view: 650, scale: 1.2, over: true }), 'tall', 'with larger text, a card over its room under 600px times the scale');
  assert.equal(P.offOf({ view: 750, scale: 1.2, over: true }), '');
  assert.equal(P.offOf({ view: 650, scale: 1.2, over: false }), '');
});

test('the stage is 12 cells by 9, 20px in from the card\'s right edge with its foot on the card\'s top, its figure in Claude\'s orange with dark eyes', () => {
  const stage = rule(`${B} .cc-perch-stage`);
  assert.equal(stage.width, 'calc(12 * var(--cc-cell, 3px))');
  assert.equal(stage.height, 'calc(9 * var(--cc-cell, 3px))');
  assert.equal(stage.right, 'calc(var(--cc-perch-end, 0px) + 20px)');
  assert.equal(stage.bottom, '0');
  assert.equal(stage.overflow, 'hidden');
  assert.equal(resolve(rule(`${B} .cc-perch-stage > svg`).fill), `var(--cc-orange, ${colour('claude-code', 'orange')})`);
  assert.equal(rule(`${B} .cc-perch-eyes`).fill, 'var(--cc-clawd-eye)');
  assert.equal(rule(B)['--cc-clawd-eye'], '#20110a');
  const strip = rule(`${B} .cc-perch::before`);
  assert.equal(strip.left, 'var(--cc-perch-start, 0px)');
  assert.equal(strip.right, 'var(--cc-perch-end, 0px)');
  assert.equal(strip.height, 'calc(27px + max(4px, 9 * var(--cc-cell, 3px) - 23px))');
  assert.equal(strip.background, 'linear-gradient(transparent, var(--at-bg) 8px)');
});

test('it climbs in four steps over .24s after .26s, 4s for a late request, then waves twice; with motion reduced it does not move', () => {
  assert.equal(rule(`${B} .cc-perch-stage`)['--delay'], '.26s');
  assert.equal(rule(`${B} .cc-perch-stage[data-late]`)['--delay'], '4s');
  const svg = rule(`${B} .cc-perch-stage > svg`);
  assert.equal(svg.animation, '.24s steps(4, end) backwards cc-perch-climb');
  assert.equal(svg['animation-delay'], 'var(--delay)');
  const hand = rule(`${B} .cc-perch-hand`);
  assert.equal(hand.animation, '.36s step-end 2 cc-perch-wave');
  assert.equal(hand['animation-delay'], 'calc(var(--delay) + .36s)');
  assert.match(CSS, /@keyframes cc-perch-climb\s*\{\s*0%\s*\{\s*transform:\s*translateY\(100%\);\s*\}\s*\}/);
  assert.match(CSS, /@keyframes cc-perch-wave\s*\{\s*50%\s*\{\s*transform:\s*translateY\(1px\);\s*\}\s*\}/);
  assert.match(CSS, /@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*\.cc-perch-hand\s*\{\s*animation:\s*none;/);
  assert.equal(rule(`${B} .cc-perch-stage:is([data-still], .vscode-reduce-motion *) .cc-perch-hand`).animation, 'none');
  assert.equal(rule(`${B} .cc-perch-stage:is([data-still], .vscode-reduce-motion *) > svg`)['animation-duration'], '0s');
});

test('in the log the figure\'s room is 35px over the card, 28px while it is not drawn; over the message box it adds 7px', () => {
  const log = rule(`${B} #log > .cc-perch`);
  assert.equal(log.position, 'sticky');
  assert.equal(log.bottom, 'var(--cc-perch-under, 0px)');
  assert.equal(log.height, '35px');
  assert.equal(log['margin-top'], 'auto');
  assert.equal(rule(`${B} #log > .cc-perch + :is(.permission, .question):not(.settled)`)['margin-top'], '0');
  assert.equal(rule(`${B} #log > .cc-perch[data-off], body.vscode-high-contrast${B.slice(4)} #log > .cc-perch`).height, '28px');
  assert.equal(rule(`${B} #dock > .cc-perch`).height, '7px');
  assert.equal(rule(`${B} #dock > .cc-perch[data-off], body.vscode-high-contrast${B.slice(4)} #dock > .cc-perch`).display, 'none');
  assert.equal(rule(`${B} .cc-perch-stage[data-cut], ${B} .cc-perch:is([data-off], .vscode-high-contrast *)::before, ${B} .cc-perch:is([data-off], .vscode-high-contrast *) > .cc-perch-stage`).visibility, 'hidden');
});

test('with several cards waiting only the one held over the message box has its figure drawn, as the panel draws one', () => {
  const G = require('../../media/claude-card-gap.js');
  assert.equal(G.AFTER, 'data-cc-card-after', 'the mark claude-card-gap.js gives each card drawn after the held one');
  assert.deepEqual(rule(`${B} #log > .cc-perch:has(+ :is(.permission, .question)[${G.AFTER}]:not(.settled))`), { display: 'none' },
    'the figures of the cards drawn after the held one stay where the cards were, over the held one, so they are not drawn');
});

test('the page loads the figure after the command\'s measures and before chat.js, and its sheet after chat.css', () => {
  assert.ok(at('claude-perch.js') > at('claude-command-cap.js'));
  assert.ok(at('claude-perch.js') < at('chat.js'));
  assert.ok(at('claude-perch.css') > at('chat.css'));
  const chat = chatText.script();
  assert.match(chat, /const PERCH = AGENT === 'Claude Code' && window\.ClaudePerch \? window\.ClaudePerch : null;/);
  assert.equal((chat.match(/PERCH\.paint\(entry\.el, \{ on: NEW_LOOK && !decided && !entry\.el\.hidden,/g) || []).length, 2, 'a request card and a question card');
});

/* ---------- paint, on a page of stand-in elements ---------- */

function fakePage() {
  const make = (tag) => {
    const e = {
      tagName: tag, attrs: {}, dataset: {}, children: [], parentNode: null, className: '',
      style: { props: {}, setProperty(k, v) { this.props[k] = v; }, getPropertyValue(k) { return this.props[k] || ''; } },
      classList: { contains: (c) => e.className.split(/\s+/).includes(c) },
      setAttribute(k, v) { e.attrs[k] = String(v); },
      getAttribute(k) { return k in e.attrs ? e.attrs[k] : null; },
      hasAttribute(k) { return k in e.attrs; },
      toggleAttribute(k, on) { if (on) e.attrs[k] = ''; else delete e.attrs[k]; return !!on; },
      append(...kids) { for (const k of kids) { k.remove(); k.parentNode = e; e.children.push(k); } },
      remove() { const p = e.parentNode; if (!p) return; p.children.splice(p.children.indexOf(e), 1); e.parentNode = null; },
      before(k) { const p = e.parentNode; k.remove(); k.parentNode = p; p.children.splice(p.children.indexOf(e), 0, k); },
      get previousElementSibling() { const p = e.parentNode; if (!p) return null; const i = p.children.indexOf(e); return i > 0 ? p.children[i - 1] : null; },
      get isConnected() { let n = e; while (n.parentNode) n = n.parentNode; return n === doc.root; },
      contains(k) { for (let n = k; n; n = n.parentNode) if (n === e) return true; return false; },
      getBoundingClientRect: () => e.rect || { left: 0, right: 0, top: 0, bottom: 0 },
      getClientRects: () => (e.gone ? [] : [e.getBoundingClientRect()]),
      offsetHeight: 0, scrollHeight: 0, clientHeight: 0,
      matches: (s) => s === '[data-command-takes~="top"]' && /\btop\b/.test(e.dataset.commandTakes || ''),
    };
    return e;
  };
  const win = { devicePixelRatio: 1, getComputedStyle: () => ({ fontSize: '13px', marginTop: '0px', marginBottom: '0px' }), ClaudeCommandCap: { viewFor: () => win.view }, view: 667 };
  const doc = { root: make('html'), defaultView: win, createElement: make, createElementNS: (ns, tag) => make(tag), getElementById: (id) => doc.byId[id] || null, byId: {} };
  win.document = doc;
  const log = make('main');
  doc.root.append(log);
  doc.byId.log = log;
  return { doc, win, log, make };
}

test('paint puts the figure right before an open card, once, and takes it away once the card is answered', () => {
  const { doc, log, make } = fakePage();
  const row = make('div');
  const card = make('div');
  card.className = 'permission';
  log.append(row, card);
  card.rect = { left: 16, right: 1066, top: 437.1875, bottom: 683, height: 245.8125 };
  card.offsetHeight = 246;
  const perch = P.paint(card, { on: true, tool: 'Bash', doc });
  assert.ok(perch, 'a figure');
  perch.rect = { left: 16, right: 1037, top: 402.1875, bottom: 437.1875, height: 35 };
  assert.equal(card.previousElementSibling, perch, 'right before its card');
  assert.equal(perch.getAttribute('aria-hidden'), 'true');
  assert.equal(perch.dataset.perch, '');
  const stage = perch.children[0];
  assert.ok(stage.hasAttribute('data-late'), 'a command\'s figure climbs late');
  assert.equal(stage.children[0].getAttribute('viewBox'), '0 -1 12 9');
  assert.equal(stage.children[0].getAttribute('shape-rendering'), 'crispEdges');
  assert.equal(P.paint(card, { on: true, tool: 'Bash', doc }), perch, 'painting again keeps the same figure');
  assert.equal(log.children.filter((e) => e.dataset.perch !== undefined).length, 1);
  assert.equal(perch.style.getPropertyValue('--cc-perch-under'), '245.8125px', 'held over the card by the card\'s height, not rounded');
  assert.equal(perch.style.getPropertyValue('--cc-perch-start'), '0px');
  assert.equal(perch.style.getPropertyValue('--cc-perch-end'), '-29px', 'the card reaching past the strip\'s right edge');
  assert.equal(perch.style.getPropertyValue('--cc-cell'), '3px');
  assert.equal(perch.dataset.off, undefined, 'drawn on a view of 667px');
  P.paint(card, { on: false, doc });
  assert.equal(perch.parentNode, null, 'answered, the figure goes');
  assert.equal(P.perchOf(card), null);
});

test('a question\'s figure climbs soon, and a short view or a command in the tall room has none drawn', () => {
  const { doc, win, log, make } = fakePage();
  const card = make('div');
  log.append(card);
  const perch = P.paint(card, { on: true, tool: 'AskUserQuestion', doc });
  assert.ok(!perch.children[0].hasAttribute('data-late'));
  win.view = 560;
  P.paint(card, { on: true, tool: 'AskUserQuestion', doc });
  assert.equal(perch.dataset.off, 'view');
  win.view = 700;
  card.dataset.commandTakes = 'room top';
  P.paint(card, { on: true, tool: 'Bash', doc });
  assert.equal(perch.dataset.off, 'tall');
  delete card.dataset.commandTakes;
  P.paint(card, { on: true, tool: 'Bash', doc, still: true });
  assert.equal(perch.dataset.off, undefined);
  assert.ok(perch.children[0].hasAttribute('data-still'));
  P.paint(card, { on: false, doc });
});

test('the figure is part of its card for a log of requests alone', () => {
  const { doc, log, make } = fakePage();
  const card = make('div');
  card.className = 'permission';
  log.append(card);
  const perch = P.paint(card, { on: true, tool: 'Bash', doc });
  log.children = log.children.map((e) => Object.assign(e, { id: e.id || '', hidden: false }));
  assert.equal(log.children[0], perch);
  assert.equal(C.asksOnly(log), true, 'a waiting card with its figure is still a log of requests alone');
  P.paint(card, { on: false, doc });
});

test('a card that lists the steps of its view decides the short view, and the figure is held at the card\'s own inset', () => {
  const { doc, win, log, make } = fakePage();
  const card = make('div');
  card.className = 'permission';
  log.append(card);
  card.rect = { left: 16, right: 1066, top: 455.5, bottom: 701.5, height: 246 };
  win.view = 700;
  card.attrs['data-view-under'] = '600';
  const style = win.getComputedStyle;
  win.getComputedStyle = (e) => (e === card ? { fontSize: '13px', marginTop: '0px', marginBottom: '0px', bottom: '-18px' } : style(e));
  const perch = P.paint(card, { on: true, tool: 'Bash', doc });
  assert.equal(perch.dataset.off, 'view', 'under 600 by the card\'s own steps');
  assert.equal(perch.style.getPropertyValue('--cc-perch-under'), '228px', 'its height less the 18px the card reaches below the log\'s padding');
  card.attrs['data-view-under'] = '';
  win.view = 560;
  P.paint(card, { on: true, tool: 'Bash', doc });
  assert.equal(perch.dataset.off, undefined, 'a card that lists no step is drawn');
  win.getComputedStyle = style;
  P.paint(card, { on: false, doc });
});
