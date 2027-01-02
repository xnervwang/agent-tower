// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's request card waiting in the log, 6px over the message box as the Claude Code panel's new look
 * holds its card (media/claude-card-gap.css, media/claude-card-gap.js): the card reaches that far down into the strip
 * at the top of the bar under the log, in its flow and in its sticky place alike; while the log holds it the bar's strip
 * is clear where the card is and the page's ground in the 6px under it, and the button to the latest message stands
 * 8px over the card. Of requests waiting at once, which all come last in the log, one after the other, only the last
 * reaches into the strip: the script marks each with another under it, and the sheet ends that one the gap over the
 * next; and only the first stays over the box as the log scrolls, the script marking the others, which the sheet leaves
 * in the log's flow, so that none is laid over another. Of those, the keys answer the one with the focus in it, else
 * the first, and the script marks the answers of the others, which are drawn with none lit. The script marks the bar
 * while such a card waits and gives the button the card's height; it
 * starts itself on a Claude Code page, on an OpenCode page, whose request or question waiting in the log stands on the
 * bar with no gap of its own and has the button 8px over it too, and on a Codex page, whose approval or plan waits there
 * the same way over the hidden message box. No other rule of the sheet reaches another page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { at } = require('./page-order');
const pageFiles = require('../../src/ui/page-files');
const G = require('../../media/claude-card-gap.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const CSS = read('claude-card-gap.css');
const RULES = rulesOf(CSS);
const CHAT = rulesOf(chatText.style());
const PAGE = chatText.script();
const SOURCE = read('claude-card-gap.js');

const P = 'body[data-agent="Claude Code"]';
const CARD = `${P} #log > .permission:not(.settled)`;
const HOLDS = `${P} #bottom.cc-holds-card`;
const JUMP = `${HOLDS} #toBottom`;
const OC_JUMP = 'body[data-agent="OpenCode"] #bottom.cc-holds-card #toBottom';
const CX_JUMP = 'body[data-look="codex"] #bottom.cc-holds-card #toBottom';

test('the page loads the sheet after chat.css and the script among its scripts', () => {
  assert.ok(at('claude-card-gap.css') > at('chat.css'), 'the sheet after chat.css');
  assert.ok(pageFiles.STYLES.some((e) => e[1] === 'claude-card-gap.css'));
  assert.ok(pageFiles.SCRIPTS.some((e) => e[0] === 'media' && e[1] === 'claude-card-gap.js'), 'the script');
});

test('the gap is the panel\'s 6px, and every rule of the sheet is for a Claude Code page alone but where an OpenCode or a Codex page\'s button stands', () => {
  assert.equal(of(RULES, P)['--cc-card-gap'], '6px');
  for (const r of RULES.filter((x) => x.selector !== OC_JUMP && x.selector !== CX_JUMP)) assert.match(r.selector, /^body(?:\.[\w-]+)*\[data-agent="Claude Code"\](?:\s|$)/, `${r.selector}: a Claude Code page's`);
  assert.deepEqual(RULES.filter((x) => !/data-agent="Claude Code"/.test(x.selector)).map((x) => x.selector), [OC_JUMP, CX_JUMP], 'the one rule of an OpenCode page and the one of a Codex page');
  assert.ok(!/[+~]/.test(RULES.map((r) => r.selector).join('\n')), 'no sibling combinator');
  assert.ok(!/:has\(/.test(CSS), 'no :has(): the script marks the bar');
});

test('the card reaches into the bar\'s strip by its sticky inset, its margin a pixel further, over chat.css\'s rule for it', () => {
  const base = '.permission:not(.settled)';
  const chat = of(CHAT, base);
  assert.equal(chat.position, 'sticky');
  assert.equal(chat.bottom, '0');
  assert.match(chat.margin, /^auto \S.* 0 0$/, 'chat.css stands the card at the log\'s end: no bottom margin');
  const card = of(RULES, CARD);
  assert.equal(card.bottom, 'calc(var(--cc-card-gap) - var(--fade) + var(--cc-bar-rest, 0px))');
  /* A pixel further in the flow, so that the inset always holds it: sticky lifts a box, it never lowers one. */
  assert.equal(card['margin-bottom'], 'calc(var(--cc-card-gap) - var(--fade) + var(--cc-bar-rest, 0px) - 1px)');
  assert.deepEqual(Object.keys(card).sort(), ['bottom', 'box-shadow', 'margin-bottom'], 'and nothing else of its place');
  assert.ok(compare(specificity(CARD), specificity(base)) > 0, 'outweighs chat.css\'s rule');
  /* The log's bottom padding, which the card stands on, is the bar's height; the bar's top padding is the strip. */
  assert.match(PAGE, /const h = `\$\{bottom\.offsetHeight\}px`;/);
  assert.match(PAGE, /log\.style\.paddingBottom = h;/);
  assert.equal(of(CHAT, ':root')['--fade'], '24px');
  assert.match(of(CHAT, '#bottom').padding, /^var\(--fade\) /, 'the strip is the bar\'s top padding');
});

test('of requests waiting at once, one with another under it ends the gap over it, in any state, by the script\'s mark', () => {
  const next = `${P} #log > .permission[data-cc-card-next]:not(.settled)`;
  const opened = `${P} #log > .permission[data-cc-card-next][data-card-state]:not(.settled)`;
  for (const sel of [next, opened]) {
    assert.deepEqual(of(RULES, sel), { 'margin-bottom': 'var(--cc-card-gap)' }, `${sel}: the gap, and nothing else of its place`);
    assert.ok(compare(specificity(sel), specificity(CARD)) > 0, 'over the rule that reaches into the strip');
  }
  const STATES_OPENED = `${P} #log > .permission[data-card-state="opened"]:not(.settled)`;
  assert.equal(of(rulesOf(read('claude-card-states.css')), STATES_OPENED)['margin-bottom'], '-1px', 'the card opened in the box\'s place reaches a pixel down');
  assert.ok(compare(specificity(opened), specificity(STATES_OPENED)) > 0, 'and over that one, whichever sheet comes later');
  assert.equal(G.NEXT, 'data-cc-card-next');
  /* The log's waiting requests all come last (chat-log.css), so the one under a marked one is the next. */
  const last = of(CHAT, '#log > .permission:not(.settled)');
  assert.deepEqual([last.order, last['margin-bottom']], ['1', '-2px'], 'last in the log, its flow 2px under its inset on every page');
  assert.deepEqual(of(CHAT, '#log > .question:not(.settled)'), last, 'a question waiting in the log as well');
  for (const kind of ['permission', 'question']) {
    const sel = `#log > .${kind}[data-cc-card-next]:not(.settled)`;
    assert.equal(of(CHAT, sel)['margin-bottom'], '2px', `${sel}: ends as far over the next as the next is lifted at most`);
    assert.ok(compare(specificity(sel), specificity(`#log > .${kind}:not(.settled)`)) > 0);
    assert.ok(compare(specificity(CARD), specificity(sel)) > 0, 'a Claude Code page\'s own rules over both');
  }
});

test('the card stands its 6px over the box: the bar\'s height less the strip, and the gap', () => {
  /* At a page's foot: the bar is the strip, the box and the room under the box; the card's bottom is the log's padding,
     less what it reaches down into the strip. */
  const fade = 24, gap = 6;
  for (const [box, below] of [[75.5, 16], [106, 16], [75.5, 8]]) {
    const bar = fade + box + below;
    const cardFoot = bar - (fade - gap);
    const boxTop = box + below;
    assert.equal(cardFoot - boxTop, gap, `box ${box}, ${below} under it`);
  }
});

test('while the log holds the card, the bar\'s strip is clear over it, and the ground in the gap is under the card\'s shadow', () => {
  const base = of(CHAT, '#bottom');
  assert.equal(base.background, 'linear-gradient(transparent, var(--page-bg) var(--fade)) left top / calc(100% - var(--sb, 0px)) 100% no-repeat');
  assert.equal(of(RULES, HOLDS).background, 'linear-gradient(transparent var(--fade), var(--page-bg) 0) left top / calc(100% - var(--sb, 0px)) 100% no-repeat',
    'the strip clear, the bar its ground from the box down as before');
  assert.ok(compare(specificity(HOLDS), specificity('#bottom')) > 0);
  /* The ground: the card's shape grown by the gap and moved down by it, last of its shadows so that they fall on it. */
  const GROUND = '0 var(--cc-card-gap) 0 var(--cc-card-gap) var(--page-bg)';
  assert.equal(of(RULES, CARD)['box-shadow'], `var(--cc-card-shadow), ${GROUND}`);
  const HC = `body.vscode-high-contrast[data-agent="Claude Code"] #log > .permission:not(.settled)`;
  assert.deepEqual(of(RULES, HC), { 'box-shadow': GROUND }, 'a high contrast theme\'s card has the ground alone');
  assert.ok(compare(specificity(HC), specificity(CARD)) > 0);
  const LOOK = rulesOf(read('claude-look.css'));
  assert.equal(of(LOOK, 'body[data-agent] .permission:not(.settled)')['box-shadow'], 'var(--cc-card-shadow)', 'the card\'s own shadow');
  assert.equal(of(LOOK, 'body.vscode-high-contrast[data-look="panel"]')['--cc-card-shadow'], 'none', 'none in a high contrast theme');
  assert.ok(compare(specificity(CARD), specificity('body[data-agent] .permission:not(.settled)')) > 0, 'over claude-look.css\'s rule');
  assert.ok(at('claude-card-gap.css') > at('claude-look.css'));
  assert.equal(of(LOOK, 'body[data-agent] .permission:not(.settled)')['border-radius'], '12px');
});

test('the ground covers the gap under the card\'s rounded corners, out to the card\'s sides', () => {
  /* Grown by the gap g and moved down by it, a corner of radius r is a circle of radius r + g centred g under the card's
     corner centre; the far corner of the gap at the card's side, (r, r) from that centre, is inside it while
     r * sqrt(2) <= r + g. Every other point of the gap within the card's sides is nearer. */
  const inside = (r, g) => {
    for (let x = 0; x <= r; x += 0.5) for (let y = 0; y <= g; y += 0.5) {
      const dx = r - x, dy = r - g + y;
      if (Math.hypot(dx, dy) > r + g + 1e-9) return false;
    }
    return true;
  };
  assert.equal(inside(12, 6), true, 'the 12px corners over a 6px gap');
  assert.equal(inside(12, 4), false, 'not over a gap under 0.42 of the radius');
});

test('on an OpenCode page the button stands 8px over the request held at the log\'s foot, which stands on the bar with no gap', () => {
  /* chat.css holds the card at the log's padding, which is the bar's height: the card's foot is --float-h over the
     page's foot, its top the card's height higher. */
  assert.equal(of(RULES, OC_JUMP).bottom, 'calc(var(--float-h, var(--fade)) + var(--cc-held-card, 0px) + 8px)');
  assert.deepEqual(Object.keys(of(RULES, OC_JUMP)), ['bottom'], 'and nothing else');
  assert.ok(compare(specificity(OC_JUMP), specificity('body #toBottom')) > 0);
  /* Its foot 8px over the card's top: the page 833px high, the bar 177px, a card 246px high. */
  const page = 833, floatH = 177, card = 246;
  const buttonFoot = page - (floatH + card + 8);
  assert.equal((page - floatH - card) - buttonFoot, 8);
});

test('on a Codex page the button stands 8px over the approval or plan held at the log\'s foot, which stands on the bar as an OpenCode page\'s does', () => {
  assert.equal(of(RULES, CX_JUMP).bottom, 'calc(var(--float-h, var(--fade)) + var(--cc-held-card, 0px) + 8px)');
  assert.deepEqual(Object.keys(of(RULES, CX_JUMP)), ['bottom'], 'and nothing else');
  assert.ok(compare(specificity(CX_JUMP), specificity('body #toBottom')) > 0);
  /* As read on a Codex page 799px high: the bar 80px high with the box hidden under the card, the card 225.8px high,
     its foot 80px over the page's foot. Without the rule the button stood 8px over the bar's top less its 24px strip,
     its foot 64px over the page's foot, 16px into the card. */
  const page = 799, floatH = 80, card = 225.8, fade = 24;
  const cardFoot = page - floatH;
  const before = page - (floatH - fade + 8);
  assert.equal(before - cardFoot, 16, 'the button\'s foot 16px under the card\'s foot: on its lower edge');
  const buttonFoot = page - (floatH + card + 8);
  assert.equal(Math.round(((cardFoot - card) - buttonFoot) * 10) / 10, 8, '8px over the card\'s top');
});

test('the button to the latest message stands 8px over the held card, as over the bar without one', () => {
  const base = of(CHAT, 'body #toBottom');
  assert.equal(base.bottom, 'calc(var(--float-h, var(--fade)) - var(--fade) + 8px)');
  assert.equal(of(RULES, JUMP).bottom, 'calc(var(--float-h, var(--fade)) + var(--cc-bar-rest, 0px) - var(--fade) + var(--cc-card-gap) + var(--cc-held-card, 0px) + 8px)');
  assert.ok(compare(specificity(JUMP), specificity('body #toBottom')) > 0);
  assert.equal(G.HEIGHT, '--cc-held-card');
  assert.equal(G.HOLDS, 'cc-holds-card');
});

/* ---------- the script, on a page of fakes ---------- */

function elementOf(id, classes = [], extra = {}) {
  const set = new Set(classes);
  const props = new Map();
  const e = {
    id, nodeType: 1, hidden: false, children: [],
    classList: {
      contains: (c) => set.has(c),
      toggle: (c, on) => { const v = on === undefined ? !set.has(c) : !!on; if (v) set.add(c); else set.delete(c); e.toggles++; return v; },
      add: (c) => set.add(c), remove: (c) => set.delete(c),
    },
    style: { getPropertyValue: (n) => props.get(n) || '', setProperty: (n, v) => props.set(n, v), removeProperty: (n) => props.delete(n) },
    toggles: 0, set, props, ...extra,
  };
  return e;
}

function pageOf(agent = 'Claude Code') {
  const log = elementOf('log');
  const bar = elementOf('bottom');
  const jump = elementOf('toBottom');
  const byId = { log, bottom: bar, toBottom: jump };
  const body = { dataset: { agent } };
  const doc = { body, getElementById: (id) => byId[id] || null };
  const watched = [];
  const observers = [];
  class Mutations {
    constructor(fn) { this.fn = fn; observers.push(this); }
    observe(target, opts) { watched.push({ target, opts, by: this }); }
    disconnect() { for (let i = watched.length - 1; i >= 0; i--) if (watched[i].by === this) watched.splice(i, 1); }
  }
  const sized = [];
  let sizes = null;
  class Sizes {
    constructor(fn) { this.fn = fn; sizes = this; }
    observe(t) { sized.push(t); }
    unobserve(t) { const i = sized.indexOf(t); if (i >= 0) sized.splice(i, 1); }
    disconnect() { sized.length = 0; }
  }
  /* What the browser does: tells the observer about a change. */
  const mutate = (records) => { for (const o of observers) o.fn(records); };
  const resize = (target, height) => sizes.fn([{ target, borderBoxSize: [{ blockSize: height, inlineSize: 700 }] }]);
  const add = (e) => { log.children.push(e); mutate([{ type: 'childList', target: log, addedNodes: [e], removedNodes: [] }]); };
  const remove = (e) => { log.children.splice(log.children.indexOf(e), 1); mutate([{ type: 'childList', target: log, addedNodes: [], removedNodes: [e] }]); };
  const change = (e) => mutate([{ type: 'attributes', target: e, attributeName: 'class', addedNodes: [], removedNodes: [] }]);
  return { doc, body, log, bar, jump, watched, sized, Mutations, Sizes, add, remove, change, resize };
}

test('heldCard: the request card in the log that waits, not one answered, hidden, nested or a question', () => {
  const p = pageOf();
  assert.equal(G.heldCard(p.log), null);
  const row = elementOf('', ['msg', 'user']);
  const answered = elementOf('', ['permission', 'settled', 'tl']);
  const hidden = elementOf('', ['permission'], { hidden: true });
  const question = elementOf('', ['question']);
  p.log.children.push(row, answered, hidden, question);
  assert.equal(G.heldCard(p.log), null);
  const card = elementOf('', ['permission', 'folded']);
  p.log.children.push(card);
  assert.equal(G.heldCard(p.log), card);
  assert.equal(G.heldCard(null), null);
});

test('heldCard on an OpenCode page: the request or the question in the log that waits, a question among them', () => {
  const p = pageOf('OpenCode');
  const kinds = G.HELD.OpenCode;
  assert.deepEqual([...kinds].sort(), ['permission', 'question']);
  assert.deepEqual(G.HELD['Claude Code'], ['permission'], 'a Claude Code page puts its questions in the message box\'s place');
  assert.deepEqual(G.HELD.Codex, ['permission'], 'a Codex page puts its questions and forms over the message box, in the dock');
  const answered = elementOf('', ['question', 'settled']);
  p.log.children.push(elementOf('', ['msg', 'user']), answered);
  assert.equal(G.heldCard(p.log, kinds), null);
  const question = elementOf('', ['question']);
  p.log.children.push(question);
  assert.equal(G.heldCard(p.log, kinds), question);
  assert.equal(G.heldCard(p.log), null, 'with no kinds given, a Claude Code page\'s: the request alone');
});

test('follow on an OpenCode page marks the bar while a question waits in the log and gives the button its height', () => {
  const p = pageOf('OpenCode');
  const g = G.follow(p.doc, p.Mutations, p.Sizes);
  const question = elementOf('', ['question']);
  p.add(question);
  assert.equal(p.bar.set.has(G.HOLDS), true, 'the question waits: the bar is marked');
  assert.equal(g.card(), question);
  assert.deepEqual(p.watched[1], { target: question, opts: { attributes: true, attributeFilter: ['class', 'hidden'] }, by: p.watched[0].by }, 'watched for its classes and hidden');
  p.resize(question, 230.5);
  assert.equal(p.jump.props.get(G.HEIGHT), '230.5px');
  question.set.add('settled');
  p.change(question);
  assert.deepEqual([p.bar.set.has(G.HOLDS), p.jump.props.has(G.HEIGHT)], [false, false], 'answered: the mark and the height go');
});

test('follow on a Codex page marks the bar while its approval or plan waits in the log, not for a question over the box nor an approval held back', () => {
  const p = pageOf('Codex');
  const g = G.follow(p.doc, p.Mutations, p.Sizes);
  /* Codex's own question waits over the message box, in the dock: it is not in the log. One in the log is answered,
     or held back until its turn (hidden), as is an approval held back while another request is shown. */
  const question = elementOf('', ['question']);
  question.hidden = true;
  p.add(question);
  const later = elementOf('', ['permission']);
  later.hidden = true;
  p.add(later);
  assert.equal(p.bar.set.has(G.HOLDS), false, 'nothing that waits shown in the log: no mark');
  const plan = elementOf('', ['permission']);
  p.add(plan);
  assert.equal(p.bar.set.has(G.HOLDS), true, 'the plan waits in the log: the bar is marked');
  assert.equal(g.card(), plan);
  p.resize(plan, 212);
  assert.equal(p.jump.props.get(G.HEIGHT), '212px', 'and the button gets its height');
  plan.set.add('settled');
  p.change(plan);
  assert.deepEqual([p.bar.set.has(G.HOLDS), p.jump.props.has(G.HEIGHT)], [false, false], 'answered: the mark and the height go');
  later.hidden = false;
  p.change(later);
  assert.equal(g.card(), later, 'the approval held back, shown in its turn, is followed');
  p.resize(later, 140);
  assert.equal(p.jump.props.get(G.HEIGHT), '140px');
  question.hidden = false;
  p.change(question);
  assert.equal(g.card(), later, 'a question shown in the log is not a Codex page\'s held card');
});

test('heightOf: the border box\'s block size a resize entry gives', () => {
  assert.equal(G.heightOf({ borderBoxSize: [{ blockSize: 39, inlineSize: 739 }] }), 39);
  assert.equal(G.heightOf({ borderBoxSize: { blockSize: 268.13 } }), 268.13);
  assert.equal(G.heightOf({}), null);
  assert.equal(G.heightOf(null), null);
});

test('follow marks the bar while a request card waits in the log and gives the button its height', () => {
  const p = pageOf();
  const g = G.follow(p.doc, p.Mutations, p.Sizes);
  assert.ok(g);
  assert.equal(p.bar.set.has(G.HOLDS), false, 'no card: no mark');
  assert.deepEqual(p.watched.map((w) => [w.target.id, w.opts]), [['log', { childList: true }]], 'the log\'s rows');

  const row = elementOf('', ['msg', 'user']);
  p.add(row);
  assert.equal(p.watched.length, 1, 'a row that is not a card is not watched');
  assert.equal(p.bar.set.has(G.HOLDS), false);

  const card = elementOf('', ['permission']);
  p.add(card);
  assert.equal(p.bar.set.has(G.HOLDS), true, 'the card waits: the bar is marked');
  assert.equal(g.card(), card);
  assert.deepEqual(p.watched[1], { target: card, opts: { attributes: true, attributeFilter: ['class', 'hidden'] }, by: p.watched[0].by }, 'the card watched for its classes and hidden');
  assert.deepEqual(p.sized, [p.bar, card], 'and for its size, with the bar');
  p.resize(card, 268.13);
  assert.equal(p.jump.props.get(G.HEIGHT), '268.13px');
  card.set.add('folded');
  p.change(card);
  p.resize(card, 39);
  assert.equal(p.jump.props.get(G.HEIGHT), '39px', 'folded: its height follows');
  assert.equal(p.watched.length, 2, 'watched once');
  /* A row going in under the card leaves the mark as it is. */
  const toggles = p.bar.toggles;
  p.add(elementOf('', ['tool']));
  assert.equal(p.bar.toggles, toggles, 'the mark is not set again');

  card.set.add('settled');
  p.change(card);
  assert.equal(p.bar.set.has(G.HOLDS), false, 'answered: the mark goes');
  assert.equal(p.jump.props.has(G.HEIGHT), false, 'and the button\'s height');
  assert.deepEqual(p.sized, [p.bar], 'its size is no longer followed; the bar\'s still is');
  p.resize(card, 50);
  assert.equal(p.jump.props.has(G.HEIGHT), false, 'a late resize of a card no longer held changes nothing');
});

test('follow: a hidden card, one taken out of the log, and the next one', () => {
  const p = pageOf();
  const first = elementOf('', ['permission']);
  p.log.children.push(first);
  const g = G.follow(p.doc, p.Mutations, p.Sizes);
  assert.equal(p.bar.set.has(G.HOLDS), true, 'a card already in the log when it starts');
  assert.equal(p.watched.some((w) => w.target === first), true, 'and watched');
  first.hidden = true;
  p.change(first);
  assert.equal(p.bar.set.has(G.HOLDS), false, 'hidden: no mark');
  first.hidden = false;
  p.change(first);
  assert.equal(p.bar.set.has(G.HOLDS), true, 'shown again');
  p.remove(first);
  assert.equal(p.bar.set.has(G.HOLDS), false, 'taken out of the log');
  const next = elementOf('', ['permission']);
  p.add(next);
  assert.equal(g.card(), next);
  p.resize(first, 80);
  assert.equal(p.jump.props.has(G.HEIGHT), false, 'the earlier card\'s size is not the held one\'s');
  p.resize(next, 39);
  assert.equal(p.jump.props.get(G.HEIGHT), '39px');
  g.stop();
  assert.equal(p.watched.length, 0, 'stop lets the log and the cards go');
  assert.equal(p.bar.set.has(G.HOLDS), false);
  assert.equal(p.jump.props.has(G.HEIGHT), false);
});

test('follow marks NEXT on each request waiting with another under it, none answered, hidden or taken out, until it stops', () => {
  const p = pageOf();
  const withAttr = () => {
    const attrs = new Set();
    return { toggleAttribute: (n, on) => { if (on) attrs.add(n); else attrs.delete(n); return on; }, attrs };
  };
  const card = (name) => elementOf(name, ['permission'], withAttr());
  const a = card('a');
  p.log.children.push(a);
  const g = G.follow(p.doc, p.Mutations, p.Sizes);
  const marked = () => p.log.children.filter((e) => e.attrs && e.attrs.has(G.NEXT)).map((e) => e.id);
  assert.deepEqual(marked(), [], 'one waiting: no mark');
  const b = card('b');
  p.add(b);
  assert.deepEqual(marked(), ['a'], 'two: the first has another under it');
  const c = card('c');
  p.add(c);
  assert.deepEqual(marked(), ['a', 'b'], 'three: all but the last');
  assert.equal(g.card(), a, 'the held card is still the first');
  c.hidden = true;
  p.change(c);
  assert.deepEqual(marked(), ['a'], 'the last hidden: the one over it is the last shown');
  a.set.add('settled');
  p.change(a);
  assert.deepEqual(marked(), [], 'the first answered: b waits alone');
  assert.equal(g.card(), b);
  c.hidden = false;
  p.change(c);
  assert.deepEqual(marked(), ['b'], 'c shown again under b');
  p.remove(c);
  assert.deepEqual(marked(), [], 'c taken out');
  const d = card('d');
  p.add(d);
  assert.deepEqual(marked(), ['b']);
  g.stop();
  assert.deepEqual(marked(), [], 'stop takes the marks away');
  /* A page whose rows have no attributes to toggle (as the other tests' are) is left alone. */
  const q = pageOf();
  q.log.children.push(elementOf('', ['permission']), elementOf('', ['permission']));
  assert.doesNotThrow(() => G.follow(q.doc, q.Mutations, q.Sizes));
});

test('of requests waiting at once only one stays over the box as the log scrolls; the others stay in the log\'s flow after it, on every page', () => {
  const after = '#log > .permission[data-cc-card-after]:not(.settled)';
  assert.deepEqual(of(CHAT, after), { order: '2', position: 'relative', bottom: 'auto' }, 'out of the sticky place, where it would be laid over the one before it, and after the one held');
  assert.deepEqual(of(CHAT, '#log > .question[data-cc-card-after]:not(.settled)'), { order: '2', position: 'relative', bottom: 'auto' }, 'a question waiting in the log as well');
  assert.equal(of(CHAT, '.permission:not(.settled), .question:not(.settled)').position || of(CHAT, '.permission:not(.settled)').position, 'sticky', 'over chat.css\'s sticky card');
  assert.ok(compare(specificity(after), specificity('.permission:not(.settled)')) > 0);
  const claude = `${P} #log > .permission[data-cc-card-after]:not(.settled)`;
  assert.deepEqual(of(RULES, claude), { bottom: 'auto' }, 'on a Claude Code page none of its inset either');
  assert.ok(compare(specificity(claude), specificity(CARD)) > 0, 'over the rule that gives the inset');
  assert.equal(G.AFTER, 'data-cc-card-after');
});

test('follow marks each request waiting but the first with AFTER, and the answers of each but the one the keys answer with IDLE, the one with the focus in it else the first, again as the focus moves', () => {
  const p = pageOf();
  const listeners = [];
  p.doc.addEventListener = (type, fn, capture) => listeners.push({ type, fn, capture });
  p.doc.removeEventListener = (type, fn, capture) => { const i = listeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === capture); if (i >= 0) listeners.splice(i, 1); };
  const attrsOf = () => {
    const attrs = new Set();
    return { toggleAttribute: (n, on) => { if (on) attrs.add(n); else attrs.delete(n); return on; }, attrs };
  };
  const card = (name) => {
    const answers = { ...attrsOf(), id: `${name}-answers` };
    const inner = { id: `${name}-yes` };
    const e = elementOf(name, ['permission'], { ...attrsOf(), answers, inner,
      querySelector: (sel) => (sel === '.perm-actions' ? answers : null), contains: (x) => x === e || x === answers || x === inner });
    return e;
  };
  const idle = (...cards) => cards.map((e) => e.answers.attrs.has(G.IDLE));
  const after = (...cards) => cards.map((e) => e.attrs.has(G.AFTER));
  const [a, b, c] = [card('a'), card('b'), card('c')];
  p.log.children.push(a);
  const g = G.follow(p.doc, p.Mutations, p.Sizes);
  assert.deepEqual(listeners.map((l) => [l.type, l.capture]), [['focusin', true], ['focusout', true]], 'it follows the focus as it moves');
  assert.deepEqual([idle(a), after(a)], [[false], [false]], 'one waiting: nothing marked');
  p.add(b);
  p.add(c);
  assert.deepEqual(after(a, b, c), [false, true, true], 'every one after the first stays in the log\'s flow');
  assert.deepEqual(idle(a, b, c), [false, true, true], 'with the focus nowhere in them, the keys answer the first');
  assert.equal(g.card(), a, 'the held card, whose height the button stands over, is the first');
  const focus = (type, where) => { for (const l of listeners.filter((x) => x.type === type)) l.fn(type === 'focusin' ? { type, target: where } : { type, relatedTarget: where }); };
  focus('focusin', b.inner);
  assert.deepEqual(idle(a, b, c), [true, false, true], 'the focus into the second: the keys answer it, the first\'s answers are marked');
  focus('focusout', null);
  assert.deepEqual(idle(a, b, c), [false, true, true], 'the focus out of it to nowhere: the first again');
  focus('focusout', c.inner);
  assert.deepEqual(idle(a, b, c), [true, true, false], 'out of one into another, named by where it goes next');
  /* Being answered moves the marks on. */
  c.set.add('settled');
  p.doc.activeElement = null;
  p.change(c);
  assert.deepEqual([idle(a, b, c), after(a, b, c)], [[false, true, false], [false, true, false]], 'c answered: a takes the keys, c keeps no mark');
  a.set.add('settled');
  p.change(a);
  assert.deepEqual([idle(a, b), after(a, b)], [[false, false], [false, false]], 'a answered too: b waits alone, first, with nothing marked');
  assert.equal(g.card(), b);
  p.add(c);
  c.set.delete('settled');
  p.change(c);
  assert.deepEqual([after(b, c), idle(b, c)], [[false, true], [false, true]]);
  g.stop();
  assert.deepEqual([after(b, c), idle(b, c), listeners], [[false, false], [false, false], []], 'stop takes the marks away and lets the focus go');
});

test('of requests waiting at once, only the one the keys answer draws its lit answer: the others\' answers, marked, as their other answers', () => {
  const LOOK = rulesOf(read('claude-look.css'));
  const A = 'body[data-agent] .permission:not(.settled, .cx-link) .perm-actions';
  const HC = 'body.vscode-high-contrast[data-agent] .permission:not(.settled, .cx-link) .perm-actions';
  const lit = `${A} > button.primary[data-decision]`;
  const plain = of(LOOK, `${A} > button[data-decision]`);
  const base = of(CHAT, 'body .permission:not(.settled) .perm-actions button[data-decision]');
  for (const sel of [`${A}[data-cc-idle] > button.primary[data-decision]`, `${A}[data-cc-idle]:not([data-lit]) > button[data-decision]:first-child`]) {
    const r = of(LOOK, sel);
    assert.deepEqual([r.background, r.color, r['box-shadow']], [base.background, plain.color, plain['box-shadow']], `${sel}: drawn as the card's other answers are`);
    assert.ok(compare(specificity(sel), specificity(`${lit}:hover`)) >= 0, 'as heavy as the rules that light it, under the pointer too');
  }
  assert.equal(of(LOOK, `${A}[data-cc-idle] > button.primary[data-decision]:hover`).background, 'var(--at-fill-hover)', 'under the pointer as the others are');
  assert.equal(of(LOOK, `${A}[data-cc-idle] > button.primary[data-esc="Esc"]::after`).color, 'var(--cc-quiet)', 'its Esc in the quiet ink');
  const words = 'body[data-look="panel"] .permission:not(.settled) .perm-actions[data-cc-idle] > button.primary[data-decision] .perm-words b';
  assert.equal(of(LOOK, words).color, 'var(--at-ink-strong)', 'what it allows in the strong ink, on the pages whose answers say it');
  assert.ok(compare(specificity(words), specificity('body[data-look="panel"] .permission:not(.settled) .perm-actions > button.primary[data-decision] .perm-words b')) > 0, 'over the lit one\'s');
  const hcPlain = of(LOOK, `${HC} > button[data-decision]`);
  for (const sel of [`${HC}[data-cc-idle] > button.primary[data-decision]`, `${HC}[data-cc-idle]:not([data-lit]) > button[data-decision]:first-child`]) {
    const r = of(LOOK, sel);
    assert.deepEqual([r.background, r['box-shadow'], r['-webkit-text-stroke-width']], [hcPlain.background, hcPlain['box-shadow'], '0'], `${sel}: in a high contrast theme as the others are there`);
    assert.ok(compare(specificity(sel), specificity(`${HC} > button.primary[data-decision]`)) > 0, 'over the rule that lights it there');
  }
  const text = read('claude-look.css');
  assert.ok(text.indexOf(`\n${lit}:hover {`) < text.indexOf(`\n${A}[data-cc-idle] > button.primary[data-decision],`), 'after the rule for the lit one under the pointer, which weighs as much');
  assert.equal(G.IDLE, 'data-cc-idle');
  /* A number key answers the card with the focus in it, else the first, as Enter and Esc do. */
  assert.match(PAGE, /const entry = keyRequest\(\);/, 'a number key answers the card the rule picks (keyRequest), as Enter and Esc do');
});

test('keyCard: of the rows waiting, the one with the focus in it, else the first request, else the first row: the one the keys answer and the one held over the box', () => {
  const row = (name, kind) => {
    const inner = { id: `${name}-inner` };
    const e = elementOf(name, [kind], { inner, contains: (x) => x === e || x === inner });
    return e;
  };
  const q = row('q', 'question');
  const p1 = row('p1', 'permission');
  const p2 = row('p2', 'permission');
  assert.equal(G.keyCard([q, p1, p2], null), p1, 'a question came first: with the focus in none, the first request, not the question');
  assert.equal(G.keyCard([q, p1, p2], q.inner), q, 'the focus in the question: the question, so that no key answers a request');
  assert.equal(G.keyCard([q, p1, p2], p2.inner), p2, 'the focus in the second request: that one');
  assert.equal(G.keyCard([q], { id: 'elsewhere' }), q, 'a question alone');
  assert.equal(G.keyCard([], null), null);
  assert.equal(G.keyCard([p1, p2], p1.inner), p1);
});

test('on an OpenCode page with a question waiting before a request, the request is the one held over the box, drawn first, with its answers the keys\' and lit; the focus in the question leaves none lit', () => {
  const p = pageOf('OpenCode');
  const listeners = [];
  p.doc.addEventListener = (type, fn, capture) => listeners.push({ type, fn, capture });
  p.doc.removeEventListener = () => {};
  const attrsOf = () => {
    const attrs = new Set();
    return { toggleAttribute: (n, on) => { if (on) attrs.add(n); else attrs.delete(n); return on; }, attrs };
  };
  const card = (name, kind) => {
    const answers = { ...attrsOf(), id: `${name}-answers` };
    const inner = { id: `${name}-inner` };
    const e = elementOf(name, [kind], { ...attrsOf(), answers, inner,
      querySelector: (sel) => (sel === '.perm-actions' ? answers : null), contains: (x) => x === e || x === answers || x === inner });
    return e;
  };
  const q = card('q', 'question');
  const r = card('r', 'permission');
  p.log.children.push(q, r);
  const g = G.follow(p.doc, p.Mutations, p.Sizes);
  assert.equal(g.card(), r, 'the request is held over the box, the one the keys answer with the focus in no card');
  assert.deepEqual([q.attrs.has(G.AFTER), r.attrs.has(G.AFTER)], [true, false], 'the question waits in the log\'s flow, after it');
  assert.deepEqual([r.attrs.has(G.NEXT), q.attrs.has(G.NEXT)], [true, false], 'drawn first, the request ends the gap over the question, the last drawn');
  assert.equal(r.answers.attrs.has(G.IDLE), false, 'its answers, the keys\', are lit');
  assert.deepEqual(p.sized, [p.bar, r], 'the button stands over the request');
  const focus = (type, where) => { for (const l of listeners.filter((x) => x.type === type)) l.fn(type === 'focusin' ? { type, target: where } : { type, relatedTarget: where }); };
  focus('focusin', q.inner);
  assert.equal(r.answers.attrs.has(G.IDLE), true, 'the focus in the question: no key answers the request, whose answers are then none lit');
  focus('focusout', null);
  assert.equal(r.answers.attrs.has(G.IDLE), false);
  g.stop();
});

test('the rows after the one held over the box are drawn after it, and the page\'s keys answer by the same rule', () => {
  const after = '#log > .permission[data-cc-card-after]:not(.settled)';
  assert.equal(of(CHAT, after).order, '2', 'after the one held, which stays first of them whichever came first');
  assert.equal(of(CHAT, '#log > .question[data-cc-card-after]:not(.settled)').order, '2');
  assert.equal(of(CHAT, '#log > .permission:not(.settled)').order, '1', 'every row waiting after the log\'s other rows');
  /* The number keys and Left and Right answer keyRequest(): the rule above over the rows waiting in the log, a question
     with the focus in it answering no request. */
  assert.match(PAGE, /function keyRequest\(\) \{[\s\S]*?const el = CGAP\.keyCard\(held, at\);\n\s*return el \? openPermission\(el\) : null;/);
  assert.match(PAGE, /const entry = keyRequest\(\);\n\s*\/\* The button the key is written on/);
  assert.match(PAGE, /const at = keyRequest\(\);\n\s*if \(at && \(at\.places \|\| \[\]\)\.length && document\.activeElement === at\.decide\[1\]\)/);
});

test('heldCards: every request waiting in the log, in its order', () => {
  const log = { children: [elementOf('1', ['permission']), elementOf('2', ['tool']), elementOf('3', ['permission', 'settled']), elementOf('4', ['permission']), elementOf('5', ['question'])] };
  assert.deepEqual(G.heldCards(log).map((e) => e.id), ['1', '4']);
  assert.deepEqual(G.heldCards(log, G.HELD.OpenCode).map((e) => e.id), ['1', '4', '5']);
  assert.deepEqual(G.heldCards(null), []);
  assert.equal(G.heldCard(log).id, '1');
});

test('follow on a page without a log or a bar, or without observers', () => {
  assert.equal(G.follow({ getElementById: () => null }), null);
  const p = pageOf();
  const card = elementOf('', ['permission']);
  p.log.children.push(card);
  const g = G.follow(p.doc);
  assert.ok(g);
  assert.equal(p.bar.set.has(G.HOLDS), true, 'marked once as it starts');
});

test('the page starts it as it loads the file, on a Claude Code, an OpenCode, a Codex and an Antigravity page and on no other', () => {
  for (const agent of ['Claude Code', 'OpenCode', 'Codex', 'Antigravity', 'Other']) {
    const p = pageOf(agent);
    p.log.children.push(elementOf('', ['permission']));
    const ctx = vm.createContext({ document: p.doc, MutationObserver: p.Mutations, ResizeObserver: p.Sizes });
    ctx.self = ctx;
    vm.runInContext(SOURCE, ctx);
    assert.equal(typeof ctx.ClaudeCardGap.follow, 'function', `${agent}: window.ClaudeCardGap`);
    assert.equal(p.bar.set.has(G.HOLDS), agent !== 'Other', `${agent}: the bar marked`);
    assert.equal(p.watched.length, agent !== 'Other' ? 2 : 0, `${agent}: the log and its card watched`);
  }
});
