// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The hovers of the agent map view (media/agent-map-graph.js, media/agent-map-tables.js) and how they are given to the
 * page (media/graph-cards.js tip): this conversation's card with its state, rows, questions and the start of its turn;
 * another conversation's with its state, latest line and rows doing, which the links carry, and what it is to this
 * conversation; a subagent, background work with its process id and start, timers, a plan row, lines, counts and a
 * row's curve; the tables' column headers and the cells that say more than their words; one fact a line. Where the page
 * draws its own tips (claude-page-tip.js) a hover is the element's title, which the tip takes; elsewhere, as on a Codex
 * page, an SVG <title>.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const G = require('../../media/agent-map-graph.js');
const T = require('../../media/agent-map-tables.js');
const { Doc } = require('./home-dom');

/* Times on the local clock, as the hovers write them. */
const at = (h, m) => new Date(2026, 11, 23, h, m, 0).getTime();
const NOW = at(14, 30);
const conv = (id, title, extra = {}) => ({ key: `codex:${id}`, sourceId: 'codex', sessionId: id, title, where: { kind: 'background' }, dot: '', last: '', lastAt: 0, doing: 0, subagents: null, ...extra });
const INT = conv('int', 'Integration', { dot: 'working', last: 'Merged the half', lastAt: at(14, 25), doing: 2, subagents: 1 });
const LINKS = {
  key: 'test:tips', title: 'Steady',
  supervisors: [{ ...conv('lead', 'Plugin supervisor', { doing: 3 }), lead: true }],
  manages: [{ ...conv('m1', 'Managed one'), lead: true, waitsUser: 1 }],
  rows: [
    { number: '1', title: 'Lay out the cards', state: 'doing' },
    { number: '2', title: 'Pick a colour', state: 'waiting', waitingOn: 'user', question: 'Red or orange?' },
    { number: '3', title: 'Merge the page half', state: 'waiting', waitingOn: 'session', since: new Date(at(14, 10)).toISOString(), awaits: { kind: 'session', ...INT, mutual: true } },
    { number: '4', title: 'Name the button', state: 'waiting', waitingOn: 'user', question: 'Map or Agent map?' },
    { number: '5', title: 'Shots after', state: 'waiting', waitingOn: 'other', awaits: { kind: 'row', row: '1', title: 'Lay out the cards', state: 'doing' } },
  ],
  waitedBy: [{ ...INT, rows: [{ number: '4', title: 'Take the map' }, { number: '5', title: 'Pack the trial' }] }],
  relays: [{ ...conv('lead', 'Plugin supervisor'), direction: 'in', count: 3, at: at(14, 15) }],
  talks: [],
};
const MAP = { shown: true, now: NOW,
  subagents: [{ key: 'subagent:0:s1', kind: 'subagent', id: 's1', title: 'Explore the parser', startMs: at(14, 28), stop: 'engine', model: 'sonnet', progress: { summary: 'Reading the parser' } }],
  background: [{ key: 'command:0:b1', kind: 'command', id: 'b1', pid: 4242, command: 'npm run watch', startMs: at(14, 25), stop: 'signal' }],
  scheduled: [{ key: 'scheduled:0:c1', kind: 'scheduled', id: 'c1', prompt: 'Look at the CI run again', cron: '*/20 * * * *', recurring: true, armed: true, nextMs: at(14, 40) }],
  wakeups: [{ key: 'wakeup:0:w0', kind: 'wakeup', prompt: 'Look at the build.', everyMinutes: 30, paused: true, expiresMs: at(18, 0) }] };
const built = G.build({ map: MAP, links: LINKS, me: { title: 'Steady', dot: 'working', engine: 'claude', turnStartedAt: at(14, 20) }, lang: 'en', now: NOW });
/* The card or chip that says `words`, and its hover's lines. */
const item = (words) => [...built.cards, ...built.chips].find((x) => (x.title || x.text) === words);
const tipOf = (words) => { const x = item(words); assert.ok(x, `an item says "${words}"`); return built.nodes[x.id].tip.split('\n'); };

test('this conversation\'s card: its state and place, its engine, its rows under way, those that wait on you with their questions, and when its turn started', () => {
  assert.deepEqual(tipOf('Steady'), ['Steady', 'working · this window', 'Claude Code', 'Rows: 1 doing, 4 waiting', 'Rows that wait on your answer:',
    '2. Pick a colour · Red or orange?', '4. Name the button · Map or Agent map?', 'Turn started 14:20 (10m ago)']);
});

test('another conversation\'s card: who and where it is, its state, rows doing and subagents, its latest line and when, and what it is to this conversation', () => {
  assert.deepEqual(tipOf('Integration'), ['Integration', 'Codex · Agent Tower background', 'working · doing 2 · 1 subagents running', 'Latest, 14:25 (5m ago): Merged the half',
    'Its rows that wait on this conversation:', '4. Take the map', '5. Pack the trial', 'Rows of this conversation that wait on it:', '3. Merge the page half',
    'It and this conversation wait on each other']);
  assert.deepEqual(tipOf('Plugin supervisor'), ['Plugin supervisor', 'Codex · Agent Tower background', 'doing 3', 'Leads this conversation', '3 messages from it, last 14:15']);
  assert.deepEqual(tipOf('Managed one').slice(-2), ['This conversation supervises it', '1 of its rows wait on your answer']);
  /* The picture is as it was: a badge only on the conversations it supervises, whose rows the links count. */
  assert.deepEqual([item('Plugin supervisor').badges, item('Managed one').badges.map((b) => b.text)], [[], ['waits on you 1']]);
});

test('a subagent, background work with its process id and start, and timers: what each is, its state and when it comes', () => {
  assert.deepEqual(tipOf('Explore the parser'), ['Explore the parser', 'sub-agent · working', 'Started 14:28 (2m ago)', 'Model: sonnet', 'Now: Reading the parser']);
  assert.deepEqual(tipOf('npm run watch'), ['npm run watch', 'background task', 'PID 4242', 'Started 14:25 (5m ago)']);
  assert.deepEqual(tipOf('Look at the CI run again'), ['Look at the CI run again', 'scheduled prompt', 'Schedule: */20 * * * *, repeats', 'Next: 14:40']);
  assert.deepEqual(tipOf('Look at the build.'), ['Look at the build.', 'wake-up · every 30m', 'Paused', 'Expires 18:00']);
  const sub = built.nodes[item('Explore the parser').id];
  assert.equal(sub.startMs, at(14, 28), 'its start, for the tables');
});

test('a plan row: its whole words, its state, what it waits on by name, its question and since when', () => {
  assert.deepEqual(tipOf('3. Merge the page half'), ['3. Merge the page half', 'waiting', 'Waits on: Integration · wait on each other', 'Since 14:10 (20m ago)']);
  assert.deepEqual(tipOf('2. Pick a colour'), ['2. Pick a colour', 'waits on you', 'Question: Red or orange?']);
  assert.deepEqual(tipOf('5. Shots after'), ['5. Shots after', 'waiting', 'Waits on: 1. Lay out the cards']);
  assert.deepEqual(tipOf('You'), ['2. Pick a colour · Red or orange?', '4. Name the button · Map or Agent map?']);
});

test('lines, counts, a row\'s curve and the headings: what they say, by name, and what a count counts', () => {
  const sup = built.nodes[item('Plugin supervisor').id] && item('Plugin supervisor').id;
  const lead = built.edges.find((e) => e.from === sup && e.kind === 'manage');
  assert.equal(lead.tip, 'Plugin supervisor supervises Steady');
  const relay = built.edges.find((e) => e.from === sup && e.kind === 'relay');
  assert.deepEqual([relay.tip, relay.countTip], ['Plugin supervisor relayed to or messaged Steady', '3 messages\nPlugin supervisor relayed to or messaged Steady']);
  const you = built.edges.find((e) => e.kind === 'you' && e.bus);
  assert.deepEqual([you.tip, you.countTip], ['Rows that wait on You:\n2. Pick a colour\n4. Name the button', '2 rows\nRows that wait on You:\n2. Pick a colour\n4. Name the button']);
  const start = built.edges.find((e) => e.kind === 'start' && e.to === item('npm run watch').id);
  assert.equal(start.tip, 'Steady started npm run watch');
  assert.deepEqual(built.curves.map((c) => c.tip), ['5. Shots after waits on 1. Lay out the cards']);
  assert.equal(built.headings.find((h) => h.text === 'Supervised by').tip, 'Supervised by: 1');
});

test('the tables: Count, Rows and Time say what they count; a cell says more than its words where it has more', () => {
  const list = T.tables(built, { lang: 'en', numbers: (info) => (info.kind === 'sub' ? ['2m 00s', '1.2k tokens'] : ['5m 00s']) });
  const of = (key) => list.find((t) => t.key === key);
  const cols = Object.fromEntries(list.flatMap((t) => t.columns).map((c) => [c.key, c.tip]));
  assert.deepEqual([cols.count, cols.rows, cols.ran, cols.name], ['Count: the rows on its line, or the messages', 'Rows: the rows of this conversation that wait on it', 'Time: how long it has run', '']);
  const rows = of('rows').rows;
  assert.equal(rows.find((r) => r.cells.name === '3. Merge the page half').tips.waits, 'Integration\nSince 2026-12-23 14:10');
  assert.equal(rows.find((r) => r.cells.name === '2. Pick a colour').tips.waits, 'You\nQuestion: Red or orange?');
  const you = of('waitsOn').rows.find((r) => r.cells.name === 'You');
  assert.deepEqual([you.tips.rows, you.tips.count], ['2. Pick a colour\n4. Name the button', '2 rows on its line']);
  assert.equal(of('manages').rows[0].tips.state, 'waits on you 1\nwaits on you 1: its rows that wait on your answer');
  assert.equal(of('subagents').rows[0].tips.ran, '2m 00s\nStarted 2026-12-23 14:28');
  assert.equal(of('work').rows[0].tips.started, '2026-12-23 14:25');
});

test('the zh words: one fact a line, in the page\'s language', () => {
  const zh = G.build({ map: MAP, links: LINKS, me: { title: 'Steady', dot: 'working', engine: 'claude', turnStartedAt: at(14, 20) }, lang: 'zh-cn', now: NOW });
  const meCard = zh.cards.find((c) => c.title === 'Steady');
  assert.deepEqual(zh.nodes[meCard.id].tip.split('\n').slice(-1), ['本轮开始于 14:20（10m前）']);
  assert.ok(T.tables(zh, { lang: 'zh' }).flatMap((t) => t.columns).some((c) => c.tip === '次数：它那条线上的行数，或消息条数'));
});

/* graph-cards.js on a page of the stand-in DOM: with or without the page's tips, and on a Codex page. */
function cardsOn({ tips, look }) {
  const doc = new Doc();
  if (look) doc.body.setAttribute('data-look', look);
  doc.body.dataset.look = look || '';
  const root = { document: doc, getComputedStyle: () => ({ fontFamily: 'sans-serif' }), ...(tips ? { ClaudePageTip: {} } : {}) };
  const El = doc.createElement('div').constructor;
  El.prototype.getContext = function () { return { font: '', measureText: (s) => ({ width: String(s).length * 6.5 }) }; };
  const had = Object.getOwnPropertyDescriptor(globalThis, 'self');
  globalThis.self = root;
  const f = path.join(__dirname, '..', '..', 'media', 'graph-cards.js');
  try { delete require.cache[require.resolve(f)]; return { doc, GC: require(f) }; } finally { if (had) Object.defineProperty(globalThis, 'self', had); else delete globalThis.self; }
}

test('where the page draws its own tips a card\'s hover is its title, which the tip takes; on a Codex page, or one without them, an SVG <title>', () => {
  for (const [opts, attr] of [[{ tips: true, look: 'panel' }, true], [{ tips: true, look: 'codex' }, false], [{ tips: false, look: 'panel' }, false]]) {
    const { doc, GC } = cardsOn(opts);
    const svg = doc.createElementNS('', 'svg');
    doc.body.append(svg);
    const g = GC.card(svg, { x: 100, y: 30, title: 'A card', meta: 'where', tip: 'A card\nwhere it is' });
    const child = g.childNodes.find((c) => c.tagName === 'TITLE');
    assert.deepEqual([g.getAttribute('title'), child ? child.textContent : null], attr ? ['A card\nwhere it is', null] : [null, 'A card\nwhere it is'], JSON.stringify(opts));
    GC.tip(g, 'New words');
    const again = g.childNodes.filter((c) => c.tagName === 'TITLE');
    assert.deepEqual([g.getAttribute('title'), again.map((c) => c.textContent)], attr ? ['New words', []] : [null, ['New words']], `${JSON.stringify(opts)}: written again in place`);
  }
});
