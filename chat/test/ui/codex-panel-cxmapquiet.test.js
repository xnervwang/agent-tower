// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things the pages share. A card on the agent map whose second line the map draws again as its times grow
 * (media/chat.js tickMap) has a hover text that says the same time as that line: a Codex sub-agent's "active 18m ago",
 * a Claude Code or OpenCode sub-agent's row with how long it has run at its right. And a quiet reply (only a dash or
 * [[quiet]]) is hidden on a Codex page as on the others, with its turn's figures and the calls before it: no style
 * sheet of the Codex page draws one.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');
const MX = require('../../media/agent-map-detail.js');
const { fakeEl } = require('./codex-fake-page');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const MEDIA = path.join(ROOT, 'media');
const SHEETS = fs.readdirSync(MEDIA).filter((f) => f.endsWith('.css')).map((f) => [f, chatText.sheet(f) ?? fs.readFileSync(path.join(MEDIA, f), 'utf8')]);

/* The source of the page from `from` up to the end of the function it starts, or '' where the page has none. */
function fnOf(from) {
  const a = PAGE.indexOf(from);
  if (a < 0) return '';
  const b = PAGE.indexOf('\n  }\n', a) + 4;
  return PAGE.slice(a, b);
}
/* An element as the page makes one, a text given to append() becoming a text node, as in a browser. */
function mk(tag) {
  const e = fakeEl(tag);
  const add = e.append.bind(e);
  e.append = (...kids) => add(...kids.map((k) => (typeof k === 'string' ? Object.assign(fakeEl('#text'), { _text: k }) : k)));
  return e;
}
const el = (tag, cls, text) => { const e = mk(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('span', `codicon codicon-${n}`);
/* Every element under `node` with class `map-meta` and data attribute `attr`, as bgList.querySelectorAll finds them. */
function metasUnder(node, attr, out = []) {
  for (const c of node.children || []) {
    if (/\bmap-meta\b/.test(c.className || '') && c.dataset && c.dataset[attr] !== undefined) out.push(c);
    metasUnder(c, attr, out);
  }
  return out;
}

/* The map's cards as chat.js draws them on page `agent`, at a clock the test moves (`at`): subItem, mapCard, asRow,
   tickedMeta, metaParts, cardTitle and tickMap from the page, with what they read around them made up, and the
   agent map's new look (claude-map-look.js) where the page loads it. */
function mapPage(agent) {
  const clock = { now: 10 * 60 * 1000 };
  const bgList = el('div', 'bg-list');
  bgList.querySelectorAll = (sel) => metasUnder(bgList, /data-lead/.test(sel) ? 'lead' : 'ticked');
  const KIT = { age: (ms, now) => { const m = Math.floor((now - ms) / 60000); return m < 1 ? 'now' : `${m}m`; } };
  const parts = ['  function metaParts(', '  function cardTitle(', '  function tickMap(', '  function tipAgain(', '  function mapCard(',
    '  function asRow(', '  function subItem(', '  function tickedMeta(', '  function mapEnvelope('].map(fnOf);
  /* mapEnvelope() draws an SVG, which the made-up elements stand in for. */
  const document = { createElementNS: (ns, tag) => mk(tag) };
  const make = new Function('el', 'icon', 'hoverOn', 'bgList', 'C', 'MX', 'KIT', 'hostNow', 'AGENT', 'cutTo', 'CMD_SHOWN', 'UNSEEN_NOTE',
    'SUB_REPORT_NOTE', 'agentMap', 'rowOf', 'subWaiting', 'subStep', 'subDot', 'MS', 'fillMeta', 'timedMeta', 'ML', 'document', 'SVG_NS', 'SPROG',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${parts.join('\n')}\nreturn { subItem, tickMap, mapCard, tickedMeta };`);
  const page = make(el, icon, (node, text) => { node.dataset.tip = text || ''; }, bgList, C, MX, KIT, () => clock.now, agent,
    (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t), 120, 'Has a reply you have not read.', 'Click to read its report.', null, () => '',
    () => false, () => '', () => 'working', null, () => {}, () => el('span', 'map-meta'),
    agent !== 'Codex' ? require('../../media/claude-map-look.js') : null, document, 'http://www.w3.org/2000/svg', null);
  return { ...page, bgList, at: (ms) => { clock.now = ms; } };
}
const nbsp = (t) => String(t || '').replace(/\u00a0/g, ' ');

test("a Codex sub-agent's hover text says the time its card's second line says, as that line ticks", () => {
  const p = mapPage('Codex');
  const start = 10 * 60 * 1000;
  const card = p.subItem({ key: 'sub:dirac', kind: 'subagent', id: 'dirac', title: 'Dirac', lastActiveMs: start, startMs: start - 60000, dot: 'stopped', unseen: true });
  p.bgList.append(card);
  const line = () => card.children.find((x) => /\bmap-meta\b/.test(x.className)).textContent;
  assert.equal(line(), 'active now');
  assert.equal(card.dataset.tip, 'Dirac\nHas a reply you have not read.\nactive now', 'as the card is made');
  p.at(start + 5 * 60000);
  p.tickMap();
  assert.equal(line(), 'active 5m ago');
  assert.equal(card.dataset.tip, 'Dirac\nHas a reply you have not read.\nactive 5m ago', 'five minutes on');
  p.at(start + 18 * 60000);
  p.tickMap();
  assert.equal(card.dataset.tip, 'Dirac\nHas a reply you have not read.\nactive 18m ago', 'eighteen minutes on, the hover text says what the card says');
});

for (const agent of ['Claude Code', 'OpenCode']) {
  test(`${agent === 'OpenCode' ? 'an' : 'a'} ${agent} sub-agent's row: its hover text has how long it has run as its right side says it, as it ticks`, () => {
    const p = mapPage(agent);
    const start = 10 * 60 * 1000;
    const card = p.subItem({ key: 'sub:a', kind: 'subagent', id: 'a', title: 'Explore the repo', startMs: start, ended: false });
    p.bgList.append(card);
    const right = () => nbsp(card.children.find((x) => /\bmap-nums\b/.test(x.className)).textContent);
    const made = nbsp(card.dataset.tip);
    assert.match(made, /^Explore the repo\nClick for its details\.\n.*0s$/, 'as asRow writes it when the row is made');
    p.at(start + 5 * 60000);
    p.tickMap();
    assert.equal(right(), '5m 0s');
    assert.ok(nbsp(card.dataset.tip).endsWith(' · 5m 0s'), `five minutes on, the hover text ends with the row's time: ${JSON.stringify(card.dataset.tip)}`);
    assert.equal(nbsp(card.dataset.tip).replace(/ · 5m 0s$/, ''), made.replace(/ · 0s$/, ''), 'and the rest of it is as it was made');
  });
}

test('a card whose line does not tick keeps its hover text, and a ticking line outside a card gives no hover text', () => {
  const p = mapPage('Codex');
  const plain = el('span', 'map-meta');
  plain.append('in progress');
  const card = p.mapCard('goal', 'idle', 'Ship it', plain, 'A note');
  p.bgList.append(card);
  const was = card.dataset.tip;
  const box = el('div', 'map-sub');
  box.append(p.tickedMeta(() => ['Working', '3s']));
  p.bgList.append(box);
  p.at(99 * 60000);
  p.tickMap();
  assert.equal(card.dataset.tip, was);
  assert.equal(box.dataset.tip, undefined);
});

/* The rules of `css` whose selector names `cls`: [selector, body]. */
function rulesNaming(css, cls) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) if (m[1].includes(cls)) out.push([m[1].trim().replace(/\/\*[\s\S]*?\*\//g, '').trim(), m[2]]);
  return out;
}

test("a quiet reply, its turn's figures and the calls before it are hidden on a Codex page as on the others", () => {
  const chat = SHEETS.find(([f]) => f === 'chat.css')[1];
  const hide = rulesNaming(chat, '.msg.reply.quiet').find(([s]) => /\.figures-row\.quiet/.test(s) && /\.tool\.tl\.quiet/.test(s));
  assert.ok(hide && /display:\s*none/.test(hide[1]), 'chat.css hides the three on every page');
  for (const cls of ['.msg.reply.quiet', '.figures-row.quiet', '.tool.tl.quiet']) {
    for (const [file, css] of SHEETS) {
      for (const [sel, body] of rulesNaming(css, cls)) {
        assert.ok(!/display:\s*(?!none)\w/.test(body), `${file}: ${sel} does not draw ${cls} (${body.trim()})`);
      }
    }
  }
  assert.match(PAGE, /if \(item\.kind === 'text'\) entry\.el\.classList\.toggle\('quiet', item\.quiet === true\);/, 'the page marks a quiet reply whatever the agent');
});
