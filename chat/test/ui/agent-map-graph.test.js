// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The agent map view's layout (media/agent-map-graph.js): which cards, chips and lines it gives for the agent map and the
   links, in which columns and sections, at which places, and the ids the view takes clicks by. */
const test = require('node:test');
const assert = require('node:assert');
const G = require('../../media/agent-map-graph.js');

const links = () => ({
  key: 'claude-code:aaaa1111', title: 'Main',
  supervisors: [
    { key: 'claude-code:bbbb2222', sourceId: 'claude-code', sessionId: 'bbbb2222', title: 'Lead supervisor', lead: true, where: { kind: 'window', label: 'proj' } },
    { key: 'codex:t-obs', sourceId: 'codex', sessionId: 't-obs', title: 'Observer', lead: false, where: { kind: 'background' } },
  ],
  manages: [{ key: 'opencode:ses_x', sourceId: 'opencode', sessionId: 'ses_x', title: 'Managed one', lead: true, where: { kind: 'here' }, waitsUser: 2, doing: 1 }],
  rows: [
    { number: '1', title: 'Doing this', state: 'doing', waitingOn: '' },
    { number: '2', title: 'Ask the user', state: 'waiting', waitingOn: 'user', question: 'Ship it now?' },
    { number: '3', title: 'Wait for Codex', state: 'waiting', waitingOn: 'session', awaits: { kind: 'session', key: 'codex:t1', sourceId: 'codex', sessionId: 't1', title: 'Codex dev', mutual: true } },
    { number: '4', title: 'Wait for someone', state: 'waiting', waitingOn: 'session' },
    { number: '5', title: 'Wait for row 1', state: 'waiting', waitingOn: 'other', awaits: { kind: 'row', row: '1', title: 'Doing this', state: '' } },
    { number: '6', title: 'Not drawn', state: 'discussing', waitingOn: 'user', question: 'Later?' },
    { number: '7', title: 'Wait for CI', state: 'waiting', waitingOn: 'build' },
  ],
  waitedBy: [
    { key: 'codex:t1', sourceId: 'codex', sessionId: 't1', title: 'Codex dev', rows: [{ number: '2', title: 'x' }, { number: '3', title: 'y' }] },
    { key: 'claude-code:cccc3333', sourceId: 'claude-code', sessionId: 'cccc3333', title: 'Waiter', where: { kind: 'none' }, rows: [{ number: '1', title: 'z' }] },
  ],
  relays: [{ key: 'claude-code:bbbb2222', sourceId: 'claude-code', sessionId: 'bbbb2222', title: 'Lead supervisor', direction: 'in', count: 3 }],
  talks: [{ key: 'codex:t-talk', sourceId: 'codex', sessionId: 't-talk', title: 'Talker', count: 2 }],
});
const map = () => ({
  shown: true,
  subagents: [
    { key: 's1', kind: 'subagent', title: 'Explore' }, { key: 's2', kind: 'subagent', title: 'Explore' },
    { key: 's3', kind: 'subagent', title: 'Old one', ended: true, status: 'completed' },
  ],
  background: [{ key: 'b1', kind: 'command', command: 'npm test', startMs: 1000 }],
  sessions: [{ key: 'g1', kind: 'session', task: 'Done job', state: 'done' }],
  schedules: [{ key: 'schedule:1', kind: 'schedule', name: 'Nightly' }],
});
const all = (r) => [...r.cards, ...r.chips];
const byKind = (r, kind) => all(r).filter((x) => r.nodes[x.id].kind === kind);
const heads = (r) => r.headings.map((h) => `${h.col}:${h.text}`);
const overlap = (a, b) => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;

test('every card and chip has a place inside the picture, and no two overlap', () => {
  const r = G.build({ map: map(), links: links(), me: { title: 'Main', dot: 'working', engine: 'claude' }, now: 61000 });
  const items = all(r);
  assert.ok(items.length > 10);
  for (const it of items) {
    for (const k of ['x', 'y', 'w', 'h']) assert.ok(Number.isFinite(it[k]), `${it.id} ${k}`);
    assert.ok(it.x - it.w / 2 >= G.PAD - 0.01 && it.x + it.w / 2 <= r.width - G.PAD + 0.01, `${it.id} across`);
    assert.ok(it.y - it.h / 2 >= G.PAD - 0.01 && it.y + it.h / 2 <= r.height - G.PAD + 0.01, `${it.id} down`);
  }
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) assert.ok(!overlap(items[i], items[j]), `${items[i].id} and ${items[j].id} overlap`);
  for (const c of r.cards) assert.deepStrictEqual([c.w, c.h], [G.CARD_W, G.CARD_H]);
  assert.ok(r.width >= G.PAD * 2 + 3 * G.CARD_W + 2 * G.GUTTER, 'three columns, 64 px or more between them');
  assert.strictEqual(new Set(r.headings.map((h) => h.x)).size, 3);
});

test('the columns hold their sections in order, and each line has a path from its route', () => {
  const r = G.build({ map: map(), links: links(), me: { title: 'Main' } });
  assert.deepStrictEqual(heads(r), ['left:Supervised by', 'left:Waiting on this', 'left:Messages', 'mid:This conversation', 'mid:Under way',
    'right:Started here', 'right:Manages', 'right:Waits on']);
  const me = r.cards.find((c) => r.nodes[c.id].kind === 'me');
  assert.strictEqual(me.cls, 'gc-me');
  assert.deepStrictEqual(me.badges.map((b) => b.text), ['waits on you 1', '?: 1']);
  assert.ok(r.cards.every((c) => r.nodes[c.id].kind === 'me' || c.x !== me.x), 'this conversation alone in the middle column with its rows');
  for (const e of r.edges) assert.match(e.d, /^M[\d.-]+,[\d.-]+ /, `${e.from}>${e.to}`);
  assert.deepStrictEqual([...new Set(r.edges.map((e) => e.kind))].sort(), ['manage', 'mutual', 'observe', 'relay', 'row', 'start', 'wait', 'you']);
});

test('only doing and waiting rows are chips, each waiting one joined to what it waits on', () => {
  const r = G.build({ links: links(), me: {} });
  assert.deepStrictEqual(byKind(r, 'row').filter((c) => c.kind === 'row').map((c) => r.nodes[c.id].row), ['1', '2', '3', '4', '5', '7']);
  const you = byKind(r, 'you');
  assert.strictEqual(you.length, 1);
  assert.match(r.nodes[you[0].id].tip, /Ship it now\?/);
  assert.doesNotMatch(JSON.stringify(r), /Later\?/);
  assert.strictEqual(byKind(r, 'unknown').length, 1);
  assert.strictEqual(byKind(r, 'outside').length, 1, 'CI or a build');
  assert.deepStrictEqual(r.curves.length, 1, 'row 5 waits on row 1: a curve at the chips');
});

test('two conversations waiting on each other: one card, one red line with a head at each end and their count', () => {
  const r = G.build({ links: links(), me: {} });
  const codex = r.cards.filter((c) => r.nodes[c.id].key === 'codex:t1');
  assert.strictEqual(codex.length, 1);
  const lines = r.edges.filter((e) => e.from === codex[0].id || e.to === codex[0].id);
  assert.strictEqual(lines.length, 1);
  assert.deepStrictEqual([lines[0].kind, lines[0].both, lines[0].label], ['mutual', true, '2']);
});

test('a conversation is drawn once, in the first section that has it', () => {
  const r = G.build({ links: links(), me: {} });
  const lead = r.cards.filter((c) => r.nodes[c.id].key === 'claude-code:bbbb2222');
  assert.strictEqual(lead.length, 1);
  assert.ok(lead[0].steward, 'a supervisor has its crown');
  const between = r.edges.filter((e) => e.from === lead[0].id);
  assert.deepStrictEqual(between.map((e) => e.kind).sort(), ['manage', 'relay']);
  assert.notStrictEqual(between[0].offA, between[1].offA, 'two lines between the same boxes are kept apart');
});

test('sections with nothing are left out, and so is a column', () => {
  const r = G.build({ map: { subagents: [{ key: 's', kind: 'subagent', title: 'One' }] }, links: null, me: { title: 'T' } });
  assert.deepStrictEqual(heads(r), ['mid:This conversation', 'right:Started here']);
  assert.strictEqual(r.width, G.PAD * 2 + 2 * G.CARD_W + G.GUTTER);
  const alone = G.build({ me: { title: 'T' } });
  assert.deepStrictEqual(heads(alone), ['mid:This conversation']);
  assert.strictEqual(alone.edges.length, 0);
});

test('what ended is one chip until all is shown; the same title running twice is one card with ×2', () => {
  const folded = G.build({ map: map(), me: {} });
  const subs = byKind(folded, 'sub');
  assert.strictEqual(subs.length, 1);
  assert.deepStrictEqual(subs[0].badges, [{ kind: 'same', text: '×2' }]);
  assert.deepStrictEqual(folded.nodes[subs[0].id].keys, ['s1', 's2']);
  const ended = byKind(folded, 'ended');
  assert.strictEqual(ended.length, 1);
  assert.strictEqual(ended[0].text, '2 ended');
  assert.strictEqual(byKind(folded, 'timer').length, 1);
  const shown = G.build({ map: map(), me: {}, showAll: true });
  assert.ok(shown.cards.some((c) => c.title === 'Old one' && c.cls === 'am-ended'));
  assert.strictEqual(byKind(shown, 'ended')[0].text, 'Hide ended');
});

test('a section shows every conversation it has, with no chip counting more', () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ key: `codex:t${i}`, sourceId: 'codex', sessionId: `t${i}`, title: `Waiter ${i}`, rows: [{ number: '1', title: 'w' }] }));
  const r = G.build({ links: { waitedBy: many }, me: {} });
  assert.deepStrictEqual(byKind(r, 'conv').map((c) => c.title), many.map((w) => w.title));
  assert.ok(!all(r).some((x) => /\bmore\b/.test(String(x.text || ''))), 'no chip counts what is not drawn');
  assert.strictEqual(r.edges.length, 9, 'a line from each');
});

test('every row under way and every timer is drawn; with Show ended, at most MAX_ENDED of what ended', () => {
  const rows = Array.from({ length: 16 }, (_, i) => ({ number: String(i + 1), title: `Row ${i + 1}`, state: i % 2 ? 'waiting' : 'doing', waitingOn: 'user', question: 'Q?' }));
  const scheduled = Array.from({ length: 11 }, (_, i) => ({ key: `scheduled:0:c${i}`, kind: 'scheduled', prompt: `Check ${i + 1}` }));
  const r = G.build({ map: { scheduled }, links: { rows }, me: {} });
  assert.deepStrictEqual(byKind(r, 'row').map((c) => c.text), rows.map((x) => `${x.number}. ${x.title}`));
  assert.deepStrictEqual(byKind(r, 'timer').map((c) => c.title), scheduled.map((x) => x.prompt));
  const old = Array.from({ length: G.MAX_ENDED + 5 }, (_, i) => ({ key: `command:0:o${i}`, kind: 'command', command: `old ${i}`, ended: true }));
  const shown = G.build({ map: { background: old }, me: {}, showAll: true });
  assert.strictEqual(byKind(shown, 'work').length, G.MAX_ENDED);
  assert.strictEqual(byKind(shown, 'ended')[0].text, 'Hide ended');
});

test('where a conversation is, as its card says and its border shows', () => {
  const r = G.build({ links: links(), me: {} });
  const card = (key) => r.cards.find((c) => r.nodes[c.id].key === key);
  assert.deepStrictEqual([card('claude-code:bbbb2222').place, card('claude-code:bbbb2222').meta], ['window', 'lead · proj']);
  assert.deepStrictEqual([card('codex:t-obs').place, card('codex:t-obs').meta], ['background', 'observer · Agent Tower background']);
  assert.deepStrictEqual([card('claude-code:cccc3333').place, card('claude-code:cccc3333').meta], ['none', 'not open']);
  assert.deepStrictEqual(card('opencode:ses_x').badges, [{ kind: 'you', text: 'waits on you 2' }]);
  assert.deepStrictEqual(r.legend.map((x) => x.kind).slice(-3), ['window', 'background', 'none']);
});

test('in a Chinese editor the words are Chinese', () => {
  const r = G.build({ links: links(), me: {}, lang: 'zh-cn' });
  assert.ok(heads(r).includes('left:主管'));
  assert.ok(r.cards.some((c) => c.badges.some((b) => b.text === '等你 1')));
});

test('a Codex subagent keeps the ids that open it in its tab', () => {
  const r = G.build({ map: { subagents: [{ key: 'x', kind: 'subagent', title: 'Worker', dot: 'working', source: 'codex', id: 'thread-9' }] }, me: {} });
  const [sub] = byKind(r, 'sub');
  assert.strictEqual(r.nodes[sub.id].sourceId, 'codex');
  assert.strictEqual(r.nodes[sub.id].sessionId, 'thread-9');
});

test('a line between boxes level with each other is straight; others turn in a lane of the gap between the columns', () => {
  const boxes = { a: { x: 100, y: 100, w: 200, h: 44 }, b: { x: 364, y: 100, w: 200, h: 44 }, c: { x: 364, y: 300, w: 200, h: 44 } };
  const [level, down] = G.routeAll([{ from: 'a', to: 'b' }, { from: 'a', to: 'c' }], boxes);
  assert.match(level.d, /^M201,100 L261,100$/);
  assert.match(down.d, /^M201,100 H[\d.]+ Q[\d.]+,100 [\d.]+,[\d.]+ V[\d.]+ Q[\d.]+,300 [\d.]+,300 H261$/);
  const lane = Number(/ V[\d.]+ Q([\d.]+),/.exec(down.d)[1]);
  assert.ok(lane > 201 && lane < 261, 'its turn stays between the columns');
});

test('narrow: this conversation\'s column first and every other section in one column beside it, nothing overlapping', () => {
  const r = G.build({ map: map(), links: links(), me: { title: 'Main' }, narrow: true });
  assert.deepStrictEqual(heads(r), ['mid:This conversation', 'mid:Under way', 'right:Supervised by', 'right:Waiting on this', 'right:Messages',
    'right:Started here', 'right:Manages', 'right:Waits on']);
  assert.ok(r.width >= G.PAD * 2 + 2 * G.CARD_W + G.GUTTER);
  const items = all(r);
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) assert.ok(!overlap(items[i], items[j]), `${items[i].id} and ${items[j].id} overlap`);
});

test('rows waiting on the same thing share one line: stubs into a lane, one line into the target, their count on it', () => {
  const rows = [
    { number: '1', title: 'Doing this', state: 'doing' },
    ...['2', '3', '4', '5', '6'].map((n) => ({ number: n, title: `Ask ${n}`, state: 'waiting', waitingOn: 'user', question: `Question ${n}?` })),
    ...['7', '8', '9'].map((n) => ({ number: n, title: `Unnamed ${n}`, state: 'waiting', waitingOn: 'session' })),
    ...['10', '11'].map((n) => ({ number: n, title: `CI ${n}`, state: 'waiting', waitingOn: 'build' })),
  ];
  const r = G.build({ links: { rows }, map: map(), me: { title: 'Main' } });
  const [you] = byKind(r, 'you');
  const intoYou = r.edges.filter((e) => e.to === you.id);
  assert.strictEqual(intoYou.length, 1, 'one line into You');
  assert.deepStrictEqual([intoYou[0].kind, intoYou[0].label, intoYou[0].bus.length], ['you', '5', 5]);
  assert.strictEqual(intoYou[0].joins.length, 5);
  const [unknown] = byKind(r, 'unknown');
  const intoUnknown = r.edges.filter((e) => e.to === unknown.id);
  assert.deepStrictEqual(intoUnknown.map((e) => e.label), ['3']);
  const [ci] = byKind(r, 'outside');
  assert.strictEqual(r.edges.filter((e) => e.to === ci.id).length, 2, 'two rows on anything but the user keep their own lines');
  /* Each stub runs level from its row to the lane, in the gap between the columns, over no card or chip. */
  const boxes = all(r);
  for (const e of [intoYou[0], intoUnknown[0]]) {
    const stubs = [...e.d.matchAll(/M([\d.]+),([\d.]+) H([\d.]+)/g)].slice(0, e.bus.length).map((m) => m.slice(1).map(Number));
    assert.strictEqual(stubs.length, e.bus.length);
    for (const [x0, y, x1] of stubs) {
      const row = boxes.find((b) => e.bus.includes(b.id) && Math.abs(b.y - y) < 0.01);
      assert.ok(row, `a stub at ${y} leaves a row`);
      assert.ok(Math.abs(x0 - (row.x + row.w / 2 + 1)) < 0.01 && x1 > x0 && x1 < row.x + row.w / 2 + G.GUTTER, 'out of its right end, into the gap');
      for (const b of boxes) {
        if (b.id === row.id) continue;
        const hits = y > b.y - b.h / 2 && y < b.y + b.h / 2 && x1 > b.x - b.w / 2 && x0 < b.x + b.w / 2;
        assert.ok(!hits, `the stub of ${row.id} runs over ${b.id}`);
      }
    }
  }
  /* With one row on the user, the line is as before: no bus, no count. */
  const one = G.build({ links: { rows: rows.slice(0, 2) }, me: {} });
  const line = one.edges.find((e) => e.kind === 'you');
  assert.ok(!line.bus && !line.label);
});

/* The axis-aligned pieces of each line's path, read from the path itself: a rounded corner's control point counts as
   its corner. */
function piecesOf(d) {
  const out = [];
  const tokens = d.match(/[MHVQL]|-?[\d.]+/g);
  let i = 0, x = 0, y = 0;
  const num = () => Number(tokens[i++]);
  const to = (nx, ny) => { out.push({ x1: Math.min(x, nx), x2: Math.max(x, nx), y1: Math.min(y, ny), y2: Math.max(y, ny), level: ny === y, upright: nx === x }); x = nx; y = ny; };
  while (i < tokens.length) {
    const op = tokens[i++];
    if (op === 'M') { x = num(); y = num(); }
    else if (op === 'H') to(num(), y);
    else if (op === 'V') to(x, num());
    else if (op === 'L') to(num(), num());
    else if (op === 'Q') { const cx = num(), cy = num(), ex = num(), ey = num(); to(cx, cy); to(ex, ey); }
  }
  return out;
}
function crossings(edges) {
  let n = 0;
  const all = edges.map((e) => piecesOf(e.d));
  for (let a = 0; a < all.length; a++) for (let b = 0; b < all.length; b++) {
    if (a === b) continue;
    for (const h of all[a]) for (const v of all[b]) {
      if (!h.level || h.upright || !v.upright || v.level) continue;
      if (h.y1 > v.y1 + 0.5 && h.y1 < v.y2 - 0.5 && v.x1 > h.x1 + 0.5 && v.x1 < h.x2 - 0.5) n++;
    }
  }
  return n;
}

test('every line that turns has a lane of its own, lanes 8 px apart or more, in an order without crossings', () => {
  const rows = [
    { number: '14', title: 'Doing this', state: 'doing' },
    ...['15', '16', '17', '18', '19'].map((n) => ({ number: n, title: `Ask ${n}`, state: 'waiting', waitingOn: 'user', question: `Question ${n}?` })),
    ...['20', '21'].map((n) => ({ number: n, title: `Merge ${n}`, state: 'waiting', waitingOn: 'session',
      awaits: { kind: 'session', key: 'opencode:ses_int', sourceId: 'opencode', sessionId: 'ses_int', title: 'Integration', mutual: true } })),
    { number: '22', title: 'Someone', state: 'waiting', waitingOn: 'session' },
  ];
  const l = Object.assign(links(), { rows, waitedBy: [{ key: 'opencode:ses_int', sourceId: 'opencode', sessionId: 'ses_int', title: 'Integration', rows: [{ number: '4', title: 'a' }, { number: '5', title: 'b' }] }] });
  for (const narrow of [false, true]) {
    const r = G.build({ map: map(), links: l, me: { title: 'Main' }, narrow });
    const laned = r.edges.filter((e) => e.lane !== undefined);
    assert.ok(laned.length > 8, 'most lines turn');
    /* Lanes of one gap: those between the same two columns. */
    const gapOf = (e) => [r.boxes[e.from].x, r.boxes[e.to].x].sort((a, b) => a - b).join('|');
    const byGap = new Map();
    for (const e of laned) { if (!byGap.has(gapOf(e))) byGap.set(gapOf(e), []); byGap.get(gapOf(e)).push(e.lane); }
    for (const lanes of byGap.values()) {
      lanes.sort((a, b) => a - b);
      for (let i = 1; i < lanes.length; i++) assert.ok(lanes[i] - lanes[i - 1] >= G.LANE_STEP - 0.11, `lanes ${lanes[i - 1]} and ${lanes[i]} too close`);
    }
    assert.strictEqual(crossings(r.edges), 0, `no crossings${narrow ? ' on a narrow page' : ''}`);
    const intoYou = r.edges.filter((e) => e.kind === 'you');
    assert.deepStrictEqual(intoYou.map((e) => e.label), ['5']);
    assert.strictEqual(r.edges.filter((e) => e.kind === 'mutual').length, 2);
  }
});

test('the lane order is the one without crossings where the first guess has some', () => {
  /* Two lines from the left side of a gap down to the right: the one from higher up has to take the lane nearer its
     side, or the other's level part crosses it. */
  const boxes = { a: { x: 100, y: 100, w: 200, h: 44 }, b: { x: 100, y: 160, w: 200, h: 44 }, t: { x: 364, y: 300, w: 200, h: 44 }, u: { x: 364, y: 360, w: 200, h: 44 } };
  const lines = G.routeAll([{ from: 'b', to: 'u' }, { from: 'a', to: 't' }], boxes);
  assert.strictEqual(crossings(lines), 0);
  const [bu, at] = lines;
  assert.ok(at.lane > bu.lane, 'the line from higher up, to the higher target, turns nearer the targets');
});

test('past MAX_EXACT lines in a gap, the order found one move at a time has no crossings where one without any exists', () => {
  /* Twenty lines, each from a box on the left down to the box 300 px lower on the right, given in the order that
     crosses every pair: each has to take the lane nearer its target than the one from just below it. */
  const boxes = {};
  for (let i = 0; i < 20; i++) {
    boxes[`a${i}`] = { x: 100, y: 100 + i * 60, w: 200, h: 44 };
    boxes[`t${i}`] = { x: 500, y: 400 + i * 60, w: 200, h: 44 };
  }
  const lines = G.routeAll(Array.from({ length: 20 }, (_, i) => ({ from: `a${19 - i}`, to: `t${19 - i}` })), boxes);
  assert.strictEqual(crossings(lines), 0);
  const lanes = lines.map((e) => e.lane);
  assert.ok(lanes.every((x, i) => !i || x > lanes[i - 1]), 'the line from higher up turns nearer the targets, each in turn');
});

test('a hundred and fifty lines in one gap are put in order in well under a second', () => {
  /* Each move is weighed by the pairs it changes: the old way, the whole order weighed again for every move, took
     seconds here. */
  const started = Date.now();
  const r = G.build({
    map: { subagents: Array.from({ length: 60 }, (_, i) => ({ key: `s${i}`, kind: 'subagent', title: `Sub ${i}` })),
      background: Array.from({ length: 40 }, (_, i) => ({ key: `b${i}`, kind: 'command', command: `job ${i}` })) },
    links: { manages: Array.from({ length: 30 }, (_, i) => ({ key: `codex:m${i}`, sourceId: 'codex', sessionId: `m${i}`, title: `Managed ${i}` })),
      rows: Array.from({ length: 40 }, (_, i) => ({ number: String(i + 1), title: `Row ${i}`, state: 'waiting', waitingOn: i % 3 ? 'session' : 'user', question: 'Q?',
        awaits: i % 3 ? { kind: 'session', key: `codex:m${i % 30}`, sourceId: 'codex', sessionId: `m${i % 30}`, title: `Managed ${i % 30}` } : undefined })) },
    me: { title: 'Main' },
  });
  const ms = Date.now() - started;
  assert.ok(r.edges.filter((e) => e.lane !== undefined).length >= 150, 'that many lines turn');
  assert.ok(ms < 1500, `laid out in ${ms} ms`);
  sound(r, 'a hundred and fifty lines');
});

test('two rows waiting on a conversation that waits on this one: two red lines, its count on one of them', () => {
  const rows = ['1', '2'].map((n) => ({ number: n, title: `Merge ${n}`, state: 'waiting', waitingOn: 'session',
    awaits: { kind: 'session', key: 'opencode:ses_int', sourceId: 'opencode', sessionId: 'ses_int', title: 'Integration', mutual: true } }));
  const r = G.build({ links: { rows, waitedBy: [{ key: 'opencode:ses_int', sourceId: 'opencode', sessionId: 'ses_int', title: 'Integration', rows: [{ number: '4', title: 'a' }, { number: '5', title: 'b' }] }] }, me: {} });
  const red = r.edges.filter((e) => e.kind === 'mutual');
  assert.deepStrictEqual(red.map((e) => e.label), ['2', '']);
});

/* Whether a level or upright piece of a line runs through the inside of box `b`. */
const through = (piece, b) => piece.x2 > b.x - b.w / 2 + 0.5 && piece.x1 < b.x + b.w / 2 - 0.5 && piece.y2 > b.y - b.h / 2 + 0.5 && piece.y1 < b.y + b.h / 2 - 0.5;
/* The checks every layout passes: inside the picture, nothing overlapping, no box wider than a card, no line over a
   box it does not join, no lane shared and lanes LANE_STEP apart. */
function sound(r, what) {
  const items = all(r);
  for (const it of items) {
    assert.ok(it.w <= G.CARD_W + 0.01, `${what}: ${it.id} is no wider than a card`);
    assert.ok(it.x - it.w / 2 >= G.PAD - 0.01 && it.x + it.w / 2 <= r.width - G.PAD + 0.01 && it.y - it.h / 2 >= G.PAD - 0.01 && it.y + it.h / 2 <= r.height - G.PAD + 0.01, `${what}: ${it.id} inside`);
  }
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) assert.ok(!overlap(items[i], items[j]), `${what}: ${items[i].id} and ${items[j].id} overlap`);
  for (const e of r.edges) {
    const own = new Set([e.from, e.to, ...(e.bus || [])]);
    for (const piece of piecesOf(e.d)) for (const b of items) if (!own.has(b.id)) assert.ok(!through(piece, b), `${what}: the line ${e.from}>${e.to} runs over ${b.id}`);
  }
  const gapOf = (e) => [r.boxes[e.from].x, r.boxes[e.to].x].sort((a, b) => a - b).join('|');
  const lanes = new Map();
  for (const e of r.edges.filter((x) => x.lane !== undefined)) { if (!lanes.has(gapOf(e))) lanes.set(gapOf(e), []); lanes.get(gapOf(e)).push(e.lane); }
  for (const l of lanes.values()) { l.sort((a, b) => a - b); for (let i = 1; i < l.length; i++) assert.ok(l[i] - l[i - 1] >= G.LANE_STEP - 0.11, `${what}: lanes ${l[i - 1]} and ${l[i]}`); }
}

test('edge cases lay out soundly: nothing at all, only this conversation, no waits, a cycle, dozens of cards, long and right-to-left names', () => {
  sound(G.build({}), 'nothing');
  const alone = G.build({ me: { title: 'Only me', dot: 'idle' } });
  sound(alone, 'only this conversation');
  assert.deepStrictEqual([alone.cards.length, alone.chips.length, alone.edges.length], [1, 0, 0]);
  const quiet = G.build({ links: { rows: [{ number: '1', title: 'Doing', state: 'doing' }] }, me: {} });
  sound(quiet, 'no waits');
  assert.strictEqual(quiet.edges.length, 0);
  const cycle = G.build({ links: { rows: [
    { number: '1', title: 'A', state: 'waiting', waitingOn: 'other', awaits: { kind: 'row', row: '2', title: 'B', state: '' } },
    { number: '2', title: 'B', state: 'waiting', waitingOn: 'other', awaits: { kind: 'row', row: '1', title: 'A', state: '' } },
    { number: '3', title: 'Itself', state: 'waiting', waitingOn: 'other', awaits: { kind: 'row', row: '3', title: 'Itself', state: '' } },
  ] }, me: {} });
  sound(cycle, 'a cycle of rows');
  assert.strictEqual(cycle.curves.length, 2, 'each row of the cycle a curve; one that names itself none');
  const long = 'An exceedingly long title '.repeat(20);
  const many = G.build({
    map: { subagents: Array.from({ length: 40 }, (_, i) => ({ key: `s${i}`, kind: 'subagent', title: `${long}${i}` })), background: Array.from({ length: 30 }, (_, i) => ({ key: `b${i}`, kind: 'command', command: `job ${i}` })) },
    links: { supervisors: Array.from({ length: 9 }, (_, i) => ({ key: `codex:s${i}`, sourceId: 'codex', sessionId: `s${i}`, title: `שיחה ${i} ${long}`, lead: i === 0 })),
      manages: Array.from({ length: 9 }, (_, i) => ({ key: `codex:m${i}`, sourceId: 'codex', sessionId: `m${i}`, title: `被管的对话 ${i} ${long}` })),
      rows: Array.from({ length: 20 }, (_, i) => ({ number: String(i + 1), title: long, state: 'waiting', waitingOn: i % 2 ? 'user' : 'session', question: 'Q?' })) },
    me: { title: long },
  });
  sound(many, 'dozens of cards');
  assert.strictEqual(byKind(many, 'sub').length + byKind(many, 'work').length, 70, 'every piece of running work drawn');
  assert.strictEqual(byKind(many, 'row').length, 20, 'every row under way drawn');
  assert.strictEqual(byKind(many, 'conv').length, 18, 'every supervisor and every conversation it manages drawn');
  assert.ok(!byKind(many, 'ended').length, 'nothing ended');
  sound(G.build({ map: map(), links: links(), me: { title: long }, narrow: true }), 'narrow');
});

test('a row waiting on a row that is closed or not in the plan says so; a supervisor that also waits keeps both lines', () => {
  const r = G.build({ links: { rows: [
    { number: '1', title: 'Wait on 9', state: 'waiting', waitingOn: 'other', awaits: { kind: 'row', row: '9', title: 'Closed one', state: 'done' } },
    { number: '2', title: 'Wait on 8', state: 'waiting', waitingOn: 'other', awaits: { kind: 'row', row: '8', title: '', state: null } },
  ], supervisors: [{ key: 'codex:sup', sourceId: 'codex', sessionId: 'sup', title: 'Lead', lead: true }],
  waitedBy: [{ key: 'codex:sup', sourceId: 'codex', sessionId: 'sup', title: 'Lead', rows: [{ number: '3', title: 'x' }] }] }, me: {} });
  sound(r, 'closed rows and a waiting supervisor');
  assert.ok(r.chips.some((c) => c.text === '9. Closed one · done'));
  assert.ok(r.chips.some((c) => c.text === '8.  · not in the plan'));
  const sup = r.cards.find((c) => r.nodes[c.id].key === 'codex:sup');
  assert.deepStrictEqual(r.edges.filter((e) => e.from === sup.id).map((e) => e.kind).sort(), ['manage', 'wait']);
});

test('malformed links and maps are read as far as they go', () => {
  const r = G.build({ map: { subagents: 'many', background: [null, 3, { key: 'b', kind: 'command', command: 7 }] },
    links: { rows: [null, 'x', { number: 4, title: 5, state: 'waiting', waitingOn: 'session', awaits: 'codex:x' }], supervisors: [{}], waitedBy: [{ rows: 'none' }] }, me: { title: 9 } });
  sound(r, 'malformed');
  assert.ok(r.cards.length >= 2);
});

/* The agent map and the links the window step agent-map-view gives each page (test/vscode/chat/lib/agent-map-view.js). */
const stepMap = (engine) => ({
  shown: true, me: { title: 'Agent map view', dot: 'waiting' },
  subagents: [1, 2].map((i) => ({ key: `subagent:0:sub${i}`, kind: 'subagent', id: `sub${i}`, title: 'Explore the parser', startMs: 1000 })),
  background: [{ key: 'command:0:am-bg', kind: 'command', id: 'am-bg', command: 'npm run watch', title: '', startMs: 1000 }],
  scheduled: engine === 'claude' ? [{ key: 'scheduled:0:am-cron', kind: 'scheduled', id: 'am-cron', prompt: 'Look at the CI run again', recurring: true }] : [],
});
const stepLinks = () => ({
  key: 'test:agent-map-view', title: 'Agent map view',
  supervisors: [
    { key: 'claude-code:lead', sourceId: 'claude-code', sessionId: 'lead', title: 'Plugin supervisor', lead: true, where: { kind: 'window', label: 'tower [SSH: dev]' } },
    { key: 'codex:t-observer', sourceId: 'codex', sessionId: 't-observer', title: 'Release watcher', lead: false, where: { kind: 'background' } },
  ],
  manages: [],
  rows: [
    { number: '1', title: 'Lay out the cards', state: 'doing' },
    { number: '2', title: 'Pick the colour of a mutual wait', state: 'waiting', waitingOn: 'user', question: 'Red or orange?' },
    { number: '3', title: 'Merge the page half', state: 'waiting', waitingOn: 'session',
      awaits: { kind: 'session', key: 'opencode:ses_amint', sourceId: 'opencode', sessionId: 'ses_amint', title: 'Integration', where: { kind: 'background' }, mutual: true } },
    { number: '4', title: 'Name the map button', state: 'waiting', waitingOn: 'user', question: 'Agent map or Map?' },
    { number: '5', title: 'Wait for a reviewer', state: 'waiting', waitingOn: 'session' },
    { number: '6', title: 'Keep the legend short', state: 'waiting', waitingOn: 'user', question: 'One line or two?' },
    { number: '7', title: 'Shots after the layout', state: 'waiting', waitingOn: 'other', awaits: { kind: 'row', row: '1', title: 'Lay out the cards', state: '' } },
  ],
  waitedBy: [{ key: 'opencode:ses_amint', sourceId: 'opencode', sessionId: 'ses_amint', title: 'Integration', where: { kind: 'background' }, rows: [{ number: '4', title: 'Take the map' }, { number: '5', title: 'Pack the trial' }] }],
  relays: [{ key: 'claude-code:lead', sourceId: 'claude-code', sessionId: 'lead', title: 'Plugin supervisor', direction: 'in', count: 3 }],
  talks: [],
});
/* Pictures to read: the window step's on each page, wide and narrow, and this file's own. */
function pictures() {
  const out = [];
  for (const narrow of [false, true]) {
    for (const engine of ['claude', 'codex', 'opencode']) out.push([`the step's ${engine} page${narrow ? ', narrow' : ''}`, G.build({ map: stepMap(engine), links: stepLinks(), me: { title: 'Agent map view', dot: 'waiting', engine }, narrow })]);
    out.push([`the links and map of this file${narrow ? ', narrow' : ''}`, G.build({ map: map(), links: links(), me: { title: 'Main', engine: 'claude' }, narrow })]);
  }
  return out;
}
const rectGap = (a, b) => Math.hypot(Math.max(0, a.x1 - b.x2, b.x1 - a.x2), Math.max(0, a.y1 - b.y2, b.y1 - a.y2));

test('no two lines run along one another: no level or upright stretch drawn by two lines, or closer than 3 px', () => {
  for (const [what, r] of pictures()) {
    const lines = r.edges.map((e) => ({ e, pieces: piecesOf(e.d) }));
    for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
      for (const p of lines[a].pieces) for (const q of lines[b].pieces) {
        const level = p.level && !p.upright && q.level && !q.upright && Math.abs(p.y1 - q.y1) < 3 && Math.min(p.x2, q.x2) - Math.max(p.x1, q.x1) > 1;
        const upright = p.upright && !p.level && q.upright && !q.level && Math.abs(p.x1 - q.x1) < 3 && Math.min(p.y2, q.y2) - Math.max(p.y1, q.y1) > 1;
        assert.ok(!level && !upright, `${what}: the lines ${lines[a].e.from}>${lines[a].e.to} and ${lines[b].e.from}>${lines[b].e.to} run along one another at ${JSON.stringify(p)} and ${JSON.stringify(q)}`);
      }
    }
  }
});

test('a count sits on its line with nothing else within 3 px: no other line, count, card or chip', () => {
  let counted = 0;
  for (const [what, r] of pictures()) {
    const pills = r.edges.filter((e) => e.label).map((e) => ({ e, rect: { x1: e.mid.x - G.countW(e.label) / 2, x2: e.mid.x + G.countW(e.label) / 2, y1: e.mid.y - G.COUNT_H / 2, y2: e.mid.y + G.COUNT_H / 2 } }));
    const boxes = all(r).map((b) => ({ id: b.id, x1: b.x - b.w / 2, x2: b.x + b.w / 2, y1: b.y - b.h / 2, y2: b.y + b.h / 2 }));
    for (const { e, rect } of pills) {
      counted++;
      /* On its own line: the pill's middle on one of its pieces. */
      assert.ok(piecesOf(e.d).some((p) => e.mid.x >= p.x1 - 0.11 && e.mid.x <= p.x2 + 0.11 && e.mid.y >= p.y1 - 0.11 && e.mid.y <= p.y2 + 0.11), `${what}: the count of ${e.from}>${e.to} is on its line`);
      for (const o of r.edges) {
        if (o === e) continue;
        for (const p of piecesOf(o.d)) assert.ok(rectGap(rect, p) >= G.COUNT_CLEAR - 0.15, `${what}: the count "${e.label}" of ${e.from}>${e.to} at ${e.mid.x},${e.mid.y} is ${rectGap(rect, p).toFixed(1)} px from the line ${o.from}>${o.to}`);
      }
      for (const b of boxes) assert.ok(rectGap(rect, b) >= G.COUNT_CLEAR - 0.15, `${what}: the count of ${e.from}>${e.to} is ${rectGap(rect, b).toFixed(1)} px from ${b.id}`);
      for (const q of pills) if (q.e !== e) assert.ok(rectGap(rect, q.rect) >= G.COUNT_CLEAR - 0.15, `${what}: two counts meet`);
    }
  }
  assert.ok(counted >= 12, `the pictures have counts to read (${counted})`);
});

test("on a page as narrow as the step's, the narrow picture fits the view made smaller, and its counts keep clear of the lines", () => {
  const fs = require('fs');
  const path = require('path');
  const MV = require('../../media/agent-map-view.js');
  /* The page width the window step agent-map-view lays the page out at for its narrow pictures. */
  const step = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'agent-map-view.js'), 'utf8');
  const page = Number((/const NARROW = (\d+);/.exec(step) || [])[1]);
  assert.ok(page > 0, 'the step names its narrow width');
  /* The canvas spans the page, but for the column of the view's buttons at its right in a page as wide as SIDE_MIN or
     wider (narrower, they are in the bar at the top); the view keeps 2 px and room for a scroll bar down its side. */
  const canvas = page < MV.SIDE_MIN ? page : page - MV.SIDE_ROOM;
  const room = canvas - 2 - MV.SCROLL_ROOM;
  for (const engine of ['claude', 'codex', 'opencode']) {
    const r = G.build({ map: stepMap(engine), links: stepLinks(), me: { title: 'Agent map view', dot: 'waiting', engine }, narrow: true, maxWidth: MV.widthFor(canvas) });
    assert.ok(r.width * MV.MIN_SCALE <= room + 0.01, `${engine}: ${r.width} px made smaller by ${MV.MIN_SCALE} is ${r.width * MV.MIN_SCALE} px, wider than the ${room} px the view has`);
    for (const e of r.edges.filter((x) => x.label)) {
      const rect = { x1: e.mid.x - G.countW(e.label) / 2, x2: e.mid.x + G.countW(e.label) / 2, y1: e.mid.y - G.COUNT_H / 2, y2: e.mid.y + G.COUNT_H / 2 };
      for (const o of r.edges) if (o !== e) for (const p of piecesOf(o.d)) assert.ok(rectGap(rect, p) >= G.COUNT_CLEAR - 0.15, `${engine}: the count "${e.label}" is ${rectGap(rect, p).toFixed(1)} px from a line`);
    }
  }
  /* A gap is widened for a count where the page has the room, and never past maxWidth: this file's links crowd the
     sides of this conversation's card more than the step's do. */
  const of = (maxWidth) => G.build({ map: map(), links: links(), me: { title: 'Main', engine: 'claude' }, narrow: true, maxWidth });
  const none = of(0), free = of(Infinity), some = of(none.width + 20);
  assert.ok(free.width > none.width, `with room to spare a gap is widened: ${free.width} px against ${none.width}`);
  assert.ok(some.width <= none.width + 20, `with ${none.width + 20} px it stays within them: ${some.width}`);
});

test('a waits-on chip that is no conversation lists on hover the rows that wait on it, each with its note', () => {
  const l = { ...links(), rows: [
    { number: '1', title: 'Review the change', state: 'waiting', waitingOn: 'someone', note: 'the package owner' },
    { number: '2', title: 'Sign-off', state: 'waiting', waitingOn: 'someone', note: '' },
    { number: '3', title: 'Wait for CI', state: 'waiting', waitingOn: 'build', note: 'the nightly run' },
    { number: '4', title: 'Wait for the lab', state: 'waiting', waitingOn: 'other' },
  ] };
  const tipOf = (r, text) => { const c = r.chips.find((x) => x.text === text); assert.ok(c, `a chip ${text}`); return r.nodes[c.id].tip; };
  const en = G.build({ map: map(), links: l, me: { title: 'Main' } });
  assert.strictEqual(tipOf(en, 'someone else'), '1. Review the change · the package owner\n2. Sign-off');
  assert.strictEqual(tipOf(en, 'CI or a build'), '3. Wait for CI · the nightly run');
  assert.strictEqual(tipOf(en, 'something else'), '4. Wait for the lab');
  const zh = G.build({ map: map(), links: l, me: { title: 'Main' }, lang: 'zh' });
  assert.strictEqual(tipOf(zh, '别人'), '1. Review the change · the package owner\n2. Sign-off');
  assert.ok(!zh.chips.some((x) => x.text === '某个人'));
});

test('a conversation whose changes overlap others has an overlap badge last on its card, its hover naming them, the files and where each is', () => {
  const l = links();
  const mark = (key, title, kind, files, root, branch) => ({ key, title, kind, files, n: files.length, both: true, root, branch });
  l.overlaps = [mark('codex:t1', 'Codex dev', 'tree', ['src/a.js'], '/work/app', 'main'), mark('claude-code:cccc3333', 'Waiter', 'branch', ['src/a.js', 'src/b.js'], '/work/two', 'docs')];
  l.rows[2].awaits.overlaps = [mark('claude-code:aaaa1111', 'Main', 'tree', ['src/a.js'], '/work/app', 'main')];
  const r = G.build({ map: map(), links: l, me: { title: 'Main', engine: 'claude-code' }, now: 5000 });
  const me = r.cards.find((c) => r.nodes[c.id].kind === 'me');
  const last = (c) => c.badges[c.badges.length - 1] || {};
  assert.deepStrictEqual([last(me).kind, last(me).text], ['overlap', '2']);
  assert.strictEqual(last(me).tip, ['Its changes overlap with 2 other conversations', '', 'Codex dev', 'Same working tree, /work/app: edits and commits there can pick up each other\'s changes',
    'Both changed:', '  src/a.js', '', 'Waiter', 'Branch docs in /work/two: these files meet when the two branches are merged', 'Both changed:', '  src/a.js', '  src/b.js'].join('\n'));
  assert.match(r.nodes[me.id].tip, /Its changes overlap with 2 other conversations$/);
  const codex = r.cards.find((c) => r.nodes[c.id].key === 'codex:t1');
  assert.deepStrictEqual([last(codex).kind, last(codex).text], ['overlap', '1']);
  assert.match(r.nodes[codex.id].tip, /Its changes overlap with 1 other conversation/);
  const waiter = r.cards.find((c) => r.nodes[c.id].key === 'claude-code:cccc3333');
  assert.ok(!waiter.badges.some((b) => b.kind === 'overlap'), 'a conversation whose links carry no overlaps has no badge');
  const zh = G.build({ map: map(), links: l, me: { title: 'Main', engine: 'claude-code' }, now: 5000, lang: 'zh-cn' });
  const zme = zh.cards.find((c) => zh.nodes[c.id].kind === 'me');
  assert.match(last(zme).tip, /^\u6539\u52a8\u548c\u53e6\u5916 2 \u4e2a\u5bf9\u8bdd\u91cd\u53e0\n/);
});

test("an Agent Tower scheduled task's card is titled with its number before its name", () => {
  const schedules = [{ key: 'schedule:1', kind: 'schedule', name: 'Nightly', number: 3 }, { key: 'schedule:2', kind: 'schedule', name: 'Old one' }];
  const r = G.build({ map: { schedules }, links: { rows: [] }, me: {} });
  assert.deepStrictEqual(byKind(r, 'timer').map((c) => c.title), ['#3 Nightly', 'Old one']);
});
