// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Parts of the page that are drawn again while a turn streams keep the nodes a press may be on. The host posts an
 * update up to once a frame (src/ui/chat-panel.js FLUSH_MS); a button taken out of the page between the press and the
 * release, or moved, gets no click. Each part here is drawn twice, as two updates draw it, the second time with what
 * changes from one update to the next, and the nodes under the pointer must still be the same and never have left the
 * page:
 *   - the agent map's dialog and details (chat.js paintMap): its cards and their Stop, its Close; a card's line takes
 *     the new figures in place;
 *   - the background pill's words, as a Claude Code page splits them and as a Codex page carries two sets of them;
 *   - the Skills line under an ended turn's reply (chat.js paintSkills), its skills' links;
 *   - a running command's output folded over its middle (claude-out-lines.js paint), the count of more lines and Open
 *     in editor in the fold's row, as its output grows.
 * The page's functions run on a stand-in DOM (kept-dom.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('vm');
const chatText = require('./page-text');
const { Document, watch, detached } = require('./kept-dom');

const PAGE = chatText.script();
const MEDIA = path.join(__dirname, '..', '..', 'media');

/* The function `name` of chat.js, as the page has it. */
function cut(name) {
  const m = new RegExp(`\\n  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`).exec(PAGE);
  assert.ok(m, `chat.js has ${name}()`);
  return m[0];
}
/* The page's helper that may draw a part in place (media/keep-drawn.js), where there is one. */
function keepDrawn() {
  try { return require(path.join(MEDIA, 'keep-drawn.js')); } catch (_) { return null; }
}

/* ---------- the agent map ---------- */

/* A page's pill and the dialog under it, and paintMap run on them in a context with what it reads; `look` is the
   page's: { AGENT, LOOK, ML, CH, inTurn }. map(n) gives the map after n updates: a subagent whose tokens grow. */
function mapPage(look) {
  const doc = new Document();
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const bgEl = el('details', 'pill');
  bgEl.id = 'background';
  const bgSum = el('summary');
  const bgList = el('div', 'bg-list');
  bgEl.append(bgSum, bgList);
  doc.body.append(bgEl);
  /* The dialog as mapDialog draws it for map `m`: the subagent's card with its figures, its Stop, and Close. */
  const mapDialog = (m) => {
    const dlg = el('div', 'map-dialog');
    dlg.tabIndex = -1;
    const top = el('div', 'map-top');
    top.append(el('span', 'map-title', 'Agents'), el('button', 'map-close', '\u00d7'));
    const body = el('div', 'map-body');
    for (const s of m.subagents) {
      const card = el('div', 'map-card bg-subagent');
      card.dataset.key = s.key;
      card.dataset.detail = s.key;
      card.title = `${s.title} \u00b7 ${s.tokens} tokens`;
      const meta = el('span', 'map-meta', `${s.tokens} tokens`);
      meta.lead = [`${s.tokens} tokens`];
      meta.dataset.lead = meta.lead.join(' \u00b7 ');
      const stop = el('button', 'map-stop', 'Stop agent');
      stop.dataset.key = s.key;
      card.append(el('span', 'map-name', s.title), meta, stop);
      body.append(card);
    }
    dlg.append(top, body);
    return dlg;
  };
  const listOf = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const ctx = {
    document: doc, window: { KeepDrawn: keepDrawn() }, bgEl, bgSum, bgList, mapDialog, el, listOf,
    entriesOf: (m) => (m ? listOf(m.subagents) : []), detailTask: () => null, outputs: null, stopFailed: new Set(), unfolded: new Set(),
    mapDetail: '', listScroll: 0, outAtEnd: true, ME_KEY: 'me', MS: null, CT: null, snapMap: () => {}, lastAskedAt: () => 0,
    PILL_TITLE: { working: 'Background work is running' },
    C: {
      mapFailures: () => 0, mapDot: () => 'working', claudePillTip: () => 'Background work is running',
      mapSummary: (m, agent, inTurn) => `${m.subagents.length} subagent${inTurn ? ` \u00b7 ${inTurn} terminal` : ''}`,
    },
    MX: { pillWords: (m) => `${m.subagents.length} agent running` },
    ...look,
  };
  vm.runInNewContext(`${cut('paintMap')}\nthis.paintMap = paintMap;`, ctx);
  const map = (n) => ({ type: 'agentMap', shown: true, me: { title: 'Fix it', dot: 'working' },
    subagents: [{ key: 'sub:a1', kind: 'subagent', id: 'a1', title: 'Explore the code', tokens: 1000 + 37 * n, stop: 'engine' }] });
  return { doc, bgEl, bgSum, bgList, paint: (n) => ctx.paintMap(map(n), false) };
}
const CLAUDE_LOOK = { AGENT: 'Claude Code', LOOK: 'panel', CH: null, inTurn: 0,
  ML: { pillTip: (t) => t, pillParts: (w) => ({ count: w.split(' ')[0], rest: ` ${w.split(' ').slice(1).join(' ')}`, tail: '' }) } };

test('the agent map drawn again for the next update keeps its cards, their Stop and its Close, a card taking its new figures in place', () => {
  for (const look of [CLAUDE_LOOK, { AGENT: 'Codex', LOOK: 'codex', ML: null, CH: null, inTurn: 0 }, { AGENT: 'OpenCode', LOOK: 'panel', ML: null, CH: null, inTurn: 0 }]) {
    const p = mapPage(look);
    p.paint(1);
    const dlg = watch(p.bgList.querySelector('.map-dialog'));
    const card = watch(p.bgList.querySelector('.map-card'));
    const stop = watch(p.bgList.querySelector('.map-stop'));
    const close = watch(p.bgList.querySelector('.map-close'));
    for (let n = 2; n <= 4; n++) p.paint(n);
    const what = look.AGENT;
    assert.equal(p.bgList.querySelector('.map-stop'), stop, `${what}: the card's Stop is the one the pointer was on`);
    assert.equal(p.bgList.querySelector('.map-close'), close, `${what}: Close is the one the pointer was on`);
    for (const [name, node] of [['the dialog', dlg], ['the card', card], ['its Stop', stop], ['Close', close]]) {
      assert.equal(detached(node), false, `${what}: ${name} never left the page, so a press on it is not lost`);
    }
    const meta = p.bgList.querySelector('.map-meta');
    assert.equal(meta.textContent, `${1000 + 37 * 4} tokens`, `${what}: the card says the figures of the last update`);
    assert.deepEqual(meta.lead, [`${1000 + 37 * 4} tokens`], `${what}: the card's line ticks from the last update's figures`);
    assert.equal(p.bgList.querySelector('.map-card').title, `Explore the code \u00b7 ${1000 + 37 * 4} tokens`, `${what}: and its hover`);
  }
});

test('a Claude Code page\'s pill drawn again keeps the words a press is on, and takes new words in place', () => {
  const p = mapPage(CLAUDE_LOOK);
  p.paint(1);
  const words = watch(p.bgSum.querySelector('.bg-words'));
  const mark = watch(p.bgSum.querySelector('.bg-mark'));
  for (let n = 2; n <= 4; n++) p.paint(n);
  assert.equal(p.bgSum.querySelector('.bg-words'), words, 'the words are the ones the pointer was on');
  assert.equal(detached(words), false, 'the words never left the pill');
  assert.equal(detached(mark), false, 'nor did its mark');
  assert.equal(p.bgSum.textContent, '1 agent running', 'the pill says what the map runs');
});

test('a Codex page\'s pill that carries its words with and without the turn\'s commands keeps both while they stay', () => {
  const p = mapPage({ AGENT: 'Codex', LOOK: 'codex', ML: null, CH: {}, inTurn: 1 });
  p.paint(1);
  const all = p.bgSum.querySelector('.cx-pill-all');
  assert.ok(all, 'the pill has its words with the turn\'s commands');
  watch(all);
  const own = watch(p.bgSum.querySelector('.cx-pill-own'));
  for (let n = 2; n <= 4; n++) p.paint(n);
  assert.equal(p.bgSum.querySelector('.cx-pill-all'), all, 'the words with the commands are the ones the pointer was on');
  assert.equal(detached(all), false, 'they never left the pill');
  assert.equal(detached(own), false, 'nor did the words without them');
});

/* ---------- the Skills line ---------- */

test('the Skills line of an ended turn drawn again for one of its calls keeps its skills\' links', () => {
  const doc = new Document();
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const acts = el('div', 'reply-acts');
  doc.body.append(acts);
  const sent = [];
  const ctx = {
    document: doc, window: { KeepDrawn: keepDrawn() }, el, api: { postMessage: (m) => sent.push(m) }, AGENT: 'Claude Code',
    skillLines: new Map(), endedTurns: new Set(['t1']), figuresHost: () => ({ acts }),
    ordered: [{ item: { id: 'i1', turn: 't1', kind: 'tool', name: 'Skill' } }, { item: { id: 'i2', turn: 't1', kind: 'tool', name: 'Agent' } }],
    O: { turnSkills: () => [{ name: 'review', file: '/s/review/SKILL.md' }, { name: 'lint', file: '/s/lint/SKILL.md' }] },
  };
  vm.runInNewContext(`${cut('paintSkills')}\nthis.paintSkills = paintSkills;`, ctx);
  ctx.paintSkills('t1');
  const links = acts.querySelectorAll('a.reply-skill-name');
  assert.equal(links.length, 2, 'the line links both skills');
  for (const a of links) watch(a);
  for (let n = 0; n < 3; n++) ctx.paintSkills('t1');
  acts.querySelectorAll('a.reply-skill-name').forEach((a, i) => assert.equal(a, links[i], `${a.textContent}: the link is the one the pointer was on`));
  for (const a of links) assert.equal(detached(a), false, `${a.textContent}: its link never left the line`);
  assert.equal(acts.querySelector('.reply-skills').textContent, 'Skills: review\u00b7 lint', 'the line names the skills');
});

/* ---------- a running command's folded output ---------- */

test('a running command\'s output folded over its middle keeps the row\'s count of more lines and Open in editor as it grows', () => {
  const L = require(path.join(MEDIA, 'claude-out-lines.js'));
  const doc = new Document();
  const box = doc.createElement('div');
  box.className = 'tool-row tool-out';
  const pre = doc.createElement('pre');
  const foot = doc.createElement('div');
  foot.className = 'out-foot';
  const entry = { outPre: pre, outBox: box, outMore: doc.createElement('button'), outOpen: doc.createElement('button') };
  entry.outMore.className = 'out-more';
  entry.outOpen.className = 'out-open';
  foot.append(entry.outMore, entry.outOpen);
  box.append(pre, foot);
  doc.body.append(box);
  /* The output after n updates: n lines, folded as the page folds it (claude-out-tail.js foldOf): the first three,
     the last five, and the rest in the row. */
  const lines = (n) => Array.from({ length: n }, (_, i) => `out ${i + 1}`);
  const draw = (n) => {
    const all = lines(n);
    L.paint(entry, all.slice(0, 3).join('\n'), 'make all', true, false, { total: n, tail: all.slice(-5).join('\n'), rest: all.slice(3, -5).join('\n') });
  };
  draw(40);
  const row = pre.querySelector(':scope > .out-fold');
  assert.ok(row, 'the output is folded over its middle');
  assert.equal(entry.outMore.parentNode, row, 'the count of more lines is in the fold\'s row');
  assert.equal(entry.outOpen.parentNode, row, 'so is Open in editor');
  watch(entry.outMore);
  watch(entry.outOpen);
  for (let n = 41; n <= 44; n++) draw(n);
  assert.equal(entry.outMore.parentNode, pre.querySelector(':scope > .out-fold'), 'the count is still in the fold\'s row');
  assert.equal(detached(entry.outMore), false, 'the count of more lines never left the page, so a press on it is not lost');
  assert.equal(detached(entry.outOpen), false, 'nor did Open in editor');
  assert.equal(pre.querySelector(':scope > .out-fold').outRest, lines(44).slice(3, -5).join('\n'), 'the row holds the lines the last update leaves out');
  assert.match(pre.textContent, /out 44$/, 'the box ends with the last line printed');
});

/* ---------- a Codex page's Stop all background terminals ---------- */

/* codex-composer.js's Stop all buttons (the state they share, the set of them it keeps, withStopAll()) run on a list of
   the stand-in DOM, and the card of one terminal drawn `updates` times as the map draws it for each update, its Stop
   all put on it, and drawn in place as paintMap draws the map: { list, kept() (the set's size), posted }. */
async function stopAllAfter(updates) {
  const KD = keepDrawn();
  assert.ok(KD, 'media/keep-drawn.js');
  const src = require('fs').readFileSync(path.join(MEDIA, 'codex-composer.js'), 'utf8');
  const from = src.indexOf("    let stoppingAll = '';");
  const end = '      return item;\n    }\n';
  const to = src.indexOf(end, from);
  assert.ok(from > 0 && to > from, 'codex-composer.js draws its Stop all buttons');
  const doc = new Document();
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => { const i = el('i', `codicon codicon-${name}`); i.setAttribute('aria-hidden', 'true'); return i; };
  const posted = [];
  const ctx = { el, icon, api: { postMessage: (m) => posted.push(m) }, queueMicrotask, setTimeout };
  vm.runInNewContext(`${src.slice(from, to + end.length)}\nthis.withStopAll = withStopAll; this.kept = () => stopAllButtons.size;`, ctx);
  const list = el('div', 'bg-list');
  doc.body.append(list);
  for (let n = 0; n < updates; n++) {
    const card = el('div', 'map-card bg-command');
    card.dataset.key = 'command:4242:t1';
    const acts = el('div', 'map-acts');
    acts.append(el('button', 'map-act map-stop', 'Stop'));
    card.append(el('span', 'map-name', 'npm run watch'), el('span', 'map-meta', `${n}s`), acts);
    ctx.withStopAll(card, 'command:4242:t1');
    KD.keep(list, [card]);
    if (n % 50 === 49) await new Promise((r) => setTimeout(r, 0));
  }
  await new Promise((r) => setTimeout(r, 0));
  return { list, kept: ctx.kept, posted };
}

test('a Codex page\'s map drawn again for each update of a long turn shows one Stop all background terminals and holds no more of them', async () => {
  const UPDATES = 300;
  const p = await stopAllAfter(UPDATES);
  assert.equal(p.list.querySelectorAll('.cx-stop-all').length, 1, 'the page shows one Stop all on the card');
  assert.ok(p.kept() <= 2, `after ${UPDATES} updates the page keeps ${p.kept()} Stop all buttons, not one for each update`);
});

test('the Stop all background terminals kept through the updates turns its own icon when pressed', async () => {
  const p = await stopAllAfter(20);
  const b = p.list.querySelector('.cx-stop-all');
  assert.equal(b.glyph && b.glyph.parentNode, b, 'the icon the button turns is the one shown in it');
  b.click();
  assert.match(b.querySelector('i').className, /codicon-loading/, 'pressed, the icon shown turns');
  assert.equal(b.disabled, true, 'and the button waits');
  assert.deepEqual(JSON.parse(JSON.stringify(p.posted)), [{ type: 'codexStopAll' }], 'Codex is asked to stop them all');
});
