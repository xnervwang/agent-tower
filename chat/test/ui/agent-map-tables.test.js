// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The agent map view's tables (media/agent-map-tables.js): the picture's sections as tables, in their order, with what
   the cards, chips and lines say, Started here split into subagents, background work and timers, none for a section
   with nothing in it, and what ended only with Show ended. */
const test = require('node:test');
const assert = require('node:assert');
const G = require('../../media/agent-map-graph.js');
const T = require('../../media/agent-map-tables.js');

const NOW = 1_800_000_000_000;
const links = () => ({
  supervisors: [{ key: 'claude-code:lead', sourceId: 'claude-code', sessionId: 'lead', title: 'Plugin supervisor', lead: true, where: { kind: 'window', label: 'tower' } }],
  manages: [{ key: 'codex:m1', sourceId: 'codex', sessionId: 'm1', title: 'Managed one', where: { kind: 'here' }, waitsUser: 2 }],
  rows: [
    { number: '1', title: 'Lay out the cards', state: 'doing' },
    { number: '2', title: 'Pick a colour', state: 'waiting', waitingOn: 'user', question: 'Red?' },
    { number: '3', title: 'Merge', state: 'waiting', waitingOn: 'session', awaits: { kind: 'session', key: 'codex:m1', sourceId: 'codex', sessionId: 'm1', title: 'Managed one' } },
    { number: '4', title: 'Name it', state: 'waiting', waitingOn: 'user', question: 'A or B?' },
    { number: '5', title: 'Shots', state: 'waiting', waitingOn: 'other', awaits: { kind: 'row', row: '1', title: 'Lay out the cards', state: '' } },
  ],
  waitedBy: [{ key: 'opencode:w1', sourceId: 'opencode', sessionId: 'w1', title: 'Waiter', rows: [{ number: '4', title: 'a' }, { number: '5', title: 'b' }] }],
  relays: [{ key: 'codex:peer', sourceId: 'codex', sessionId: 'peer', title: 'Peer', direction: 'out', count: 3 }],
});
const map = () => ({
  subagents: [{ key: 'subagent:0:s1', kind: 'subagent', title: 'Explore the parser', startMs: NOW - 120000 },
    { key: 'subagent:0:s0', kind: 'subagent', title: 'Old look', dot: 'stopped', ended: true }],
  background: [{ key: 'command:0:b1', kind: 'command', command: 'npm run watch', startMs: NOW - 300000 }],
  scheduled: [{ key: 'scheduled:0:c1', prompt: 'Look at CI again' }, { key: 'scheduled:0:c2', prompt: 'Check the build', armed: false, durable: true },
    { key: 'scheduled:0:c3', prompt: 'Read the log', armed: false, durable: false }],
});
const built = (extra = {}) => G.build({ map: map(), links: links(), me: { title: 'Main', dot: 'working' }, now: NOW, ...extra });
const byKey = (ts) => Object.fromEntries(ts.map((t) => [t.key, t]));

test('one table a section, in the picture\'s order, Started here as three, none for a section with nothing in it', () => {
  const ts = T.tables(built());
  assert.deepStrictEqual(ts.map((t) => t.key), ['supervisedBy', 'waitingOnThis', 'messages', 'rows', 'subagents', 'work', 'timers', 'manages', 'waitsOn']);
  assert.deepStrictEqual(ts.map((t) => t.title), ['Supervised by', 'Waiting on this', 'Messages', 'Under way', 'Subagents', 'Background tasks', 'Scheduled', 'Manages', 'Waits on']);
  const bare = T.tables(G.build({ links: { rows: [{ number: '1', title: 'Only this', state: 'doing' }] }, me: {} }));
  assert.deepStrictEqual(bare.map((t) => t.key), ['rows'], 'only the sections the picture draws');
  assert.deepStrictEqual(T.tables(G.build({ me: { title: 'Alone' } })), [], 'this conversation\'s own card has no table');
  assert.deepStrictEqual(T.tables(null), []);
});

test('the rows say what the cards, chips and lines say', () => {
  const t = byKey(T.tables(built()));
  const rows = (k) => t[k].rows.map((r) => t[k].columns.map((c) => r.cells[c.key]));
  assert.deepStrictEqual(t.supervisedBy.columns.map((c) => c.key), ['name', 'details', 'acts'], 'a column empty in every row is left out');
  assert.deepStrictEqual(rows('supervisedBy'), [['Plugin supervisor', 'lead · tower', '']]);
  assert.deepStrictEqual(rows('waitingOnThis'), [['Waiter', 'not open', '2', '']], 'the count on its line: the rows that wait');
  assert.deepStrictEqual(rows('messages'), [['Peer', 'not open', '3', '']], 'and the messages');
  assert.deepStrictEqual(rows('rows'), [['1. Lay out the cards', 'doing', ''], ['2. Pick a colour', 'waits on you', 'You'], ['3. Merge', 'waiting', 'Managed one'],
    ['4. Name it', 'waits on you', 'You'], ['5. Shots', 'waiting', '1. Lay out the cards']], 'what each row waits on, by its line, its bus or its curve');
  assert.deepStrictEqual(rows('manages'), [['Managed one', 'this window', 'waits on you 2', '']], 'its badge as its state');
  assert.deepStrictEqual(t.waitsOn.columns.map((c) => c.key), ['name', 'rows', 'count', 'acts']);
  assert.deepStrictEqual(rows('waitsOn'), [['You', '2, 4', '2', '']], 'the rows that wait on it, and their count');
  assert.deepStrictEqual([t.timers.columns.map((c) => c.key), rows('timers')], [['name', 'details', 'acts'], [['Look at CI again', 'scheduled prompt', ''],
    ['Check the build', 'scheduled prompt · will not be delivered', ''], ['Read the log', 'scheduled prompt · paused until a turn starts', '']]],
    'a timer has a column for its buttons (a wake-up\'s Remove, a scheduled task\'s Pause or Resume), which the view fills; a scheduled prompt that will not be delivered says so');
  for (const k of Object.keys(t)) for (const r of t[k].rows) assert.ok(r.info && r.info.kind, `${k}: each row carries what a click on it picks`);
});

test('a timer\'s row says when it comes next, or that it waits for a turn: a wake-up and a scheduled prompt', () => {
  const at = (h, m) => { const d = new Date(NOW); d.setHours(h, m, 0, 0); return d.getTime(); };
  const m = {
    scheduled: [{ key: 'scheduled:0:c1', prompt: 'Look at CI again', cron: '*/20 * * * *', recurring: true, armed: true, nextMs: at(14, 40) }],
    wakeups: [{ key: 'wakeup:0:w1', kind: 'wakeup', prompt: 'Look at the build.', everyMinutes: 1, nextMs: at(14, 5), expiresMs: at(18, 0), paused: false },
      { key: 'wakeup:0:w2', kind: 'wakeup', prompt: 'Read the log.', everyMinutes: 30, nextMs: 0, expiresMs: at(18, 0), paused: true }],
  };
  const details = (lang) => T.tables(G.build({ map: m, links: { rows: [] }, me: {}, now: NOW, lang }), { lang })
    .find((t) => t.key === 'timers').rows.map((r) => r.cells.details);
  assert.deepStrictEqual(details('en'), ['scheduled prompt · next 14:40', 'wake-up · every 1m · next 14:05', 'wake-up · every 30m · paused until a turn starts']);
  assert.deepStrictEqual(details('zh'), ['定时提示 · 下次 14:40', '唤醒 · 每 1 分钟 · 下次 14:05', '唤醒 · 每 30 分钟 · 暂停，等下一轮开始']);
  /* The picture's card draws the first of its ways that fits it whole, so a narrow card still says when. */
  const b = G.build({ map: m, links: { rows: [] }, me: {}, now: NOW });
  const metaOf = (title) => b.cards.find((c) => c.title === title).meta;
  assert.deepStrictEqual(metaOf('Look at the build.'), ['wake-up · every 1m · next 14:05', 'every 1m · next 14:05', 'next 14:05']);
  assert.deepStrictEqual(metaOf('Look at CI again'), ['scheduled prompt · next 14:40', 'next 14:40']);
});

test('a subagent\'s and background work\'s time and tokens come from numbers(); what ended is in its table only with Show ended', () => {
  const asked = [];
  const numbers = (info) => { asked.push(info.kind); return info.kind === 'sub' ? ['2m 0s', '1.2k tokens'] : ['5m 0s']; };
  const t = byKey(T.tables(built(), { numbers }));
  assert.deepStrictEqual(t.subagents.columns.map((c) => c.key), ['name', 'details', 'state', 'ran', 'tokens', 'acts']);
  assert.deepStrictEqual(t.subagents.rows.map((r) => [r.cells.name, r.cells.state, r.cells.ran, r.cells.tokens]), [['Explore the parser', 'working', '2m 0s', '1.2k tokens']]);
  assert.deepStrictEqual(t.work.rows.map((r) => [r.cells.name, r.cells.ran]), [['npm run watch', '5m 0s']]);
  assert.deepStrictEqual(asked.sort(), ['sub', 'work'], 'asked only for subagents and background work');
  const all = byKey(T.tables(built({ showAll: true }), { numbers }));
  assert.deepStrictEqual(all.subagents.rows.map((r) => [r.cells.name, r.ended, r.cells.state]), [['Explore the parser', false, 'working'], ['Old look', true, 'ended']]);
  assert.ok(!Object.values(all).some((x) => x.rows.some((r) => r.info.kind === 'ended')), 'the picture\'s Show ended chip is no row');
});

test('subagents of one title share a row, whose state says ×n and whose hover says what it counts; the table counts each subagent, as the pill does', () => {
  const two = { ...map(), subagents: [{ key: 'subagent:0:s1', kind: 'subagent', title: 'Explore the parser', startMs: NOW - 120000 },
    { key: 'subagent:0:s2', kind: 'subagent', title: 'Explore the parser', startMs: NOW - 60000 }, { key: 'subagent:0:s3', kind: 'subagent', title: 'Read the docs', startMs: NOW - 30000 }] };
  for (const [lang, tip] of [['en', '×2: 2 subagents with this title, in one row'], ['zh', '×2：2 个同名的子 agent，合在一行']]) {
    const t = byKey(T.tables(G.build({ map: two, links: links(), me: { title: 'Main', dot: 'working' }, now: NOW, lang }), { lang }));
    assert.deepStrictEqual(t.subagents.rows.map((r) => r.cells.name), ['Explore the parser', 'Read the docs'], lang);
    assert.match(t.subagents.rows[0].cells.state, / · ×2$/, lang);
    assert.deepStrictEqual(t.subagents.rows[0].tips.state.split('\n').slice(1), [tip], `${lang}: the hover of the state says what ×2 counts`);
    assert.deepStrictEqual([t.subagents.count, t.subagents.rows.length], [3, 2], `${lang}: the table's count is of subagents, not of rows`);
    assert.deepStrictEqual([t.work.count, t.timers.count], [t.work.rows.length, t.timers.rows.length], `${lang}: other tables count their rows`);
  }
  const view = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'media', 'agent-map-view.js'), 'utf8');
  assert.match(view, /head\.append\(el\('span', 'mv-table-count', String\(t\.count\)\)\);/, 'the view heads each table with that count');
});

test("a managed conversation's doing n is no count of subagents: its hover says nothing of subagents of one title, and it counts as one row", () => {
  const l = { ...links(), manages: [{ key: 'codex:m1', sourceId: 'codex', sessionId: 'm1', title: 'Managed one', where: { kind: 'here' }, doing: 3 }] };
  for (const lang of ['en', 'zh']) {
    const t = byKey(T.tables(G.build({ map: map(), links: l, me: { title: 'Main', dot: 'working' }, now: NOW, lang }), { lang }));
    const row = t.manages.rows[0];
    assert.match(row.cells.state, / 3$/, `${lang}: its state is its doing badge`);
    assert.ok(!/subagents with this title|同名的子 agent/.test(row.tips.state), `${lang}: its hover is not the one of a row of subagents: ${JSON.stringify(row.tips.state)}`);
    assert.strictEqual(t.manages.count, t.manages.rows.length, `${lang}: the Manages table counts its rows`);
  }
});

test("background work's process id and start time come from facts(), as its card in the map's list says them; with none, those columns go", () => {
  const asked = [];
  const facts = (info) => { asked.push(info.kind); return { pid: '4242', started: '14:05' }; };
  const t = byKey(T.tables(built(), { facts }));
  assert.deepStrictEqual(t.work.columns.map((c) => c.key), ['name', 'details', 'pid', 'started', 'state', 'acts']);
  assert.deepStrictEqual(t.work.columns.map((c) => c.text), ['Name', 'Details', 'PID', 'Started', 'State', '']);
  assert.deepStrictEqual(t.work.rows.map((r) => [r.cells.name, r.cells.pid, r.cells.started]), [['npm run watch', '4242', '14:05']]);
  assert.deepStrictEqual(asked, ['work'], 'asked only for background work');
  assert.ok(!t.subagents.columns.some((c) => c.key === 'pid' || c.key === 'started'), "a subagent's table has neither");
  const none = byKey(T.tables(built(), { facts: () => ({ pid: '', started: '' }) }));
  assert.deepStrictEqual(none.work.columns.map((c) => c.key), ['name', 'details', 'state', 'acts'], 'no process id or start time in any row: no such columns');
});

test('the words of the tables in both languages', () => {
  for (const lang of ['en', 'zh']) {
    const W = T.wordsOf(lang);
    for (const k of ['subagents', 'work', 'timers', 'empty']) assert.ok(W[k], `${lang}: ${k}`);
    for (const k of ['name', 'details', 'pid', 'started', 'state', 'count', 'waits', 'rows', 'ran', 'tokens']) assert.ok(W.cols[k], `${lang}: column ${k}`);
  }
  const zh = byKey(T.tables(built({ lang: 'zh' }), { lang: 'zh' }));
  assert.deepStrictEqual([zh.subagents.title, zh.work.title, zh.timers.title, zh.supervisedBy.title], ['子 agent', '后台任务', '定时', '主管']);
});
