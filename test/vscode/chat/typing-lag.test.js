// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The arithmetic behind the typing-lag window steps (lib/typing-lag.js): the figures a case's records give, how a CPU
   profile is read, and when a page goes over a ceiling. */
const test = require('node:test');
const assert = require('node:assert');
const L = require('./lib/typing-lag');

/* Records of `n` keys, each drawn `ms(i)` after its keydown and split into parts in fixed shares: the input listeners
   take the share `input`, and style and layout (`raf` to `laid`) take half of the frame's work (`raf` to `done`). */
function keys(n, ms, input = 0.2) {
  return Array.from({ length: n }, (_, i) => {
    const kd = i * 40, d = ms(i);
    return { key: 'a', ts: kd, kd, in: kd + d * 0.1, end: kd + d * (0.1 + input), raf: kd + d * 0.6, laid: kd + d * 0.8, done: kd + d };
  });
}

test('stats gives the median, the 95th percentile and the maximum, skipping missing numbers', () => {
  assert.deepStrictEqual(L.stats([]), { n: 0, median: null, p95: null, max: null });
  const v = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.deepStrictEqual(L.stats([...v, null, NaN, undefined]), { n: 100, median: 50, p95: 95, max: 100 });
  assert.deepStrictEqual(L.stats([3.14159]), { n: 1, median: 3.1, p95: 3.1, max: 3.1 });
});

test('a case gives each key\'s time from keydown to drawn, split into parts, and says whether the words reached the box', () => {
  const rec = { keys: keys(120, () => 20), events: [{ name: 'keydown', duration: 24 }, { name: 'keyup', duration: 40 }], frames: [],
    messages: [{ type: 'conversations', ms: 3 }, { type: 'conversations', ms: 5 }, { type: 'planBar', ms: 1 }] };
  const c = L.summarize(rec, { text: `old words\n${L.TYPED} `, typedMs: 6000 });
  assert.strictEqual(c.keys, 120);
  assert.strictEqual(c.landed, true);
  assert.strictEqual(c.perSecond, 20);
  assert.strictEqual(c.drawn.median, 20);
  assert.strictEqual(c.frame.median, 10);
  assert.deepStrictEqual([c.parts.keydown.median, c.parts.input.median, c.parts.wait.median, c.parts.paint.median], [2, 4, 6, 8]);
  assert.deepStrictEqual([c.parts.layout.median, c.parts.rest.median], [4, 4], 'the frame\'s work as its style and layout and the rest');
  assert.deepStrictEqual(c.chrome, { keys16: 1, n: 1, median: 24, p95: 24, max: 24 });
  assert.deepStrictEqual(c.messages, [{ type: 'conversations', count: 2 }, { type: 'planBar', count: 1 }]);
  assert.strictEqual(L.summarize(rec, { text: L.TYPED.slice(0, 60) }).landed, false);
  assert.strictEqual(L.summarize(rec, { text: `${L.TYPED}\nTry "add tests"` }).landed, true, 'a suggestion drawn after the words in the same field');
  assert.strictEqual(L.summarize(null).keys, 0);
});

test('a profile is read into busy and idle time, and the functions with the most self time, with their callees', () => {
  const frame = (id, functionName, url = '', lineNumber = 0) => ({ id, callFrame: { functionName, url, lineNumber } });
  const profile = {
    nodes: [
      { ...frame(1, '(root)'), children: [2, 5, 6] },
      { ...frame(2, 'onInput', 'vscode-webview://x/media/chat.js', 17440), children: [3, 4] },
      { ...frame(3, 'paintMarks', 'vscode-webview://x/media/chat.js?v=1', 17145) },
      { ...frame(4, 'updateMenu', 'vscode-webview://x/media/chat.js', 16738) },
      { ...frame(5, '(program)') },
      { ...frame(6, '(idle)') },
    ],
    samples: [3, 3, 4, 2, 5, 6, 6],
    timeDeltas: [0, 1000, 1000, 1000, 1000, 1000, 1000],
  };
  const r = L.topOf(profile);
  /* (program), Chrome's own work such as style and layout, is busy time; the last sample has no length. */
  assert.strictEqual(r.busy, 5);
  assert.strictEqual(r.idle, 1);
  assert.deepStrictEqual(r.self.slice(0, 2), [{ fn: 'paintMarks chat.js:17146', ms: 2 }, { fn: 'updateMenu chat.js:16739', ms: 1 }]);
  assert.deepStrictEqual(r.total[0], { fn: 'onInput chat.js:17441', ms: 4 });
  assert.strictEqual(L.topOf(null), null);
});

test('a page goes over a ceiling when a short draft is slow, or a long draft or the host\'s posts make it several times slower', () => {
  const caseOf = (ms, input = 0.02) => L.summarize({ keys: keys(120, () => ms, input) });
  const lim = L.LIMITS;
  assert.deepStrictEqual(L.overLimits({ short: caseOf(12), long: caseOf(20), push: caseOf(30) }), []);
  assert.match(L.overLimits({ short: caseOf(lim.shortMedian + 5), long: caseOf(lim.shortMedian + 5), push: caseOf(lim.shortMedian + 5) }).join('\n'), /short draft's median/);
  assert.match(L.overLimits({ short: caseOf(12), long: caseOf(12 + lim.longPlus + 1), push: caseOf(12) }).join('\n'), /the long case's median/);
  assert.match(L.overLimits({ short: caseOf(30), long: caseOf(30), push: caseOf(30 * lim.pushTimes + 1) }).join('\n'), /the push case's median/);
  const spiky = L.summarize({ keys: keys(120, (i) => (i % 10 === 0 ? lim.shortP95 + 50 : 10), 0.02) });
  assert.match(L.overLimits({ short: spiky, long: caseOf(10), push: caseOf(10) }).join('\n'), /95th percentile/);
  assert.deepStrictEqual(L.overLimits({ short: L.summarize(null), long: caseOf(10), push: caseOf(10) }), ['the short draft has no figures']);
  const busy = caseOf(lim.inputMedian * 5 + 5, 0.2);
  assert.match(L.overLimits({ short: caseOf(5), long: busy, push: caseOf(5) }).join('\n'), /in the long case the page's input listeners take/);
});

test('a page goes over its ceiling when a key that makes the box a line higher or lower is slow, each page held to its own', () => {
  const caseOf = (ms, input = 0.02) => L.summarize({ keys: keys(120, () => ms, input) });
  const lim = L.LIMITS;
  const base = { short: caseOf(5), long: caseOf(5), push: caseOf(5) };
  assert.deepStrictEqual(L.overLimits(base, lim, 'Codex'), [], 'without the grow case the page is held to the other ceilings alone');
  for (const agent of ['Codex', 'Claude Code', 'OpenCode']) {
    const most = lim.growMedian[agent];
    assert.ok(most > 0, `${agent} has a ceiling of its own`);
    assert.deepStrictEqual(L.overLimits({ ...base, grow: caseOf(most) }, lim, agent), [], `${agent} at its ceiling passes`);
    assert.match(L.overLimits({ ...base, grow: caseOf(most + 10) }, lim, agent).join('\n'), /the grow case's median/, `${agent} over its ceiling fails`);
  }
  assert.ok(lim.growMedian.Codex < lim.growMedian.OpenCode, 'a page whose rows hold less has the lower ceiling');
  assert.match(L.overLimits({ ...base, grow: caseOf(lim.growMedian.Codex + 10) }, lim, 'Codex').join('\n'), /grow/);
  assert.deepStrictEqual(L.overLimits({ ...base, grow: caseOf(lim.growMedian.Codex + 10) }, lim, 'OpenCode'), [], 'what is too slow for Codex is within OpenCode\'s');
  assert.deepStrictEqual(L.overLimits({ ...base, grow: L.summarize(null) }, lim, 'Codex'), ['the grow case has no figures']);
});

test('the grow case with a request open is held to the same ceiling as without one, each page to its own', () => {
  const caseOf = (ms, input = 0.02) => L.summarize({ keys: keys(120, () => ms, input) });
  const lim = L.LIMITS;
  const base = { short: caseOf(5), long: caseOf(5), push: caseOf(5), grow: caseOf(5) };
  for (const agent of ['Codex', 'Claude Code', 'OpenCode']) {
    const most = lim.growMedian[agent];
    assert.deepStrictEqual(L.overLimits({ ...base, open: caseOf(most) }, lim, agent), [], `${agent} at its ceiling passes`);
    const over = L.overLimits({ ...base, open: caseOf(most + 10) }, lim, agent);
    assert.strictEqual(over.length, 1, `${agent}: only the case with a request open is over`);
    assert.match(over[0], /^with a request open, the grow case's median/, `${agent} over its ceiling with a request open fails`);
  }
  assert.deepStrictEqual(L.overLimits({ ...base, open: L.summarize(null) }, lim, 'OpenCode'), ['with a request open, the grow case has no figures']);
});

test('the long conversation with a request open ends in a turn that waits on it, on each engine', () => {
  const { history } = require('./lib/big-history-events');
  const vm = require('../../../chat/src/ui/view-model');
  for (const engine of ['codex', 'claude', 'opencode']) {
    const plain = history(engine, { rows: 40 });
    const events = L.withRequest(plain, engine);
    assert.deepStrictEqual(events.slice(0, plain.length), plain, `${engine}: the conversation as it was, then the turn`);
    assert.ok(events.slice(plain.length).every((e) => e.at > plain[plain.length - 1].at), `${engine}: the turn after the last event`);
    const view = vm.toView(vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), Date.now()));
    const last = view.items[view.items.length - 1];
    assert.deepStrictEqual([last.kind, last.decision, last.request.kind], ['permission', null, 'command'], `${engine}: the last row is the request, not answered`);
    assert.strictEqual(view.items.filter((x) => x.kind === 'permission').length, 1, `${engine}: the one request`);
  }
});

test('the words typed are letters and spaces only, so that no menu of the box opens; the long draft is thousands of characters', () => {
  assert.strictEqual(L.TYPED.length, 120);
  assert.match(L.TYPED, /^[a-z ]+[a-z]$/);
  assert.ok(L.LONG.length > 4000 && L.LONG.split('\n').length > 40);
  assert.deepStrictEqual(L.CASES, ['short', 'long', 'push']);
});

test('the grow case counts the keys after which the bottom bar\'s height changed, or the box\'s on a page without a bar', () => {
  const k = (bar, box = null) => ({ bar, box });
  const bars = [k(80), k(60), k(80), k(80), k(null), k(60)];
  assert.deepStrictEqual(L.grownKeys(bars, 60), [bars[0], bars[1], bars[2], bars[5]], 'each change from the key before, the first from the height before them');
  assert.deepStrictEqual(L.grownKeys([k(80)], null), [], 'nothing to compare the first key with');
  const boxes = [k(null, 40), k(null, 20)];
  assert.deepStrictEqual(L.grownKeys(boxes, 20), boxes);
  assert.deepStrictEqual(L.grownKeys([], 20), []);
});

test('a trace gives the Layout and UpdateLayoutTree events of the renderer that laid out the longest, complete or begun and ended', () => {
  const events = [
    { name: 'Layout', ph: 'X', pid: 1, tid: 1, ts: 0, dur: 2000 },
    { name: 'Layout', ph: 'X', pid: 2, tid: 5, ts: 0, dur: 100000 },
    { name: 'Layout', ph: 'B', pid: 2, tid: 5, ts: 200000 },
    { name: 'Layout', ph: 'E', pid: 2, tid: 5, ts: 250000 },
    { name: 'UpdateLayoutTree', ph: 'X', pid: 2, tid: 5, ts: 300000, dur: 4000 },
    { name: 'UpdateLayoutTree', ph: 'X', pid: 1, tid: 1, ts: 0, dur: 9000 },
    { name: 'Paint', ph: 'X', pid: 2, tid: 5, ts: 0, dur: 500000 },
  ];
  assert.deepStrictEqual(L.traceLayouts(events), {
    pid: 2,
    layout: { n: 2, median: 50, p95: 100, max: 100, total: 150 },
    style: { n: 1, median: 4, p95: 4, max: 4, total: 4 },
  });
  assert.strictEqual(L.traceLayouts([{ name: 'Paint', ph: 'X', pid: 1, dur: 5 }]), null, 'no Layout events');
  assert.strictEqual(L.traceLayouts(undefined), null);
});

/* ---- step typing-lag-long ---- */

/* What the pages measured on a Linux test machine on the made-up 10,000-row conversation: the higher median and 95th
   percentile of two runs, in ms. On a similar conversation, a page that lays out and paints every row on each key had
   medians at least 1.5 times these, so `slower` multiplies each figure by 1.5. */
const MEASURED = {
  Codex: { letter: [22.5, 27.4], enter: [138.5, 281.1], backspace: [160.9, 204.3] },
  'Claude Code': { letter: [43.9, 54.8], enter: [165.6, 184.1], backspace: [149.7, 168.2] },
  OpenCode: { letter: [51.2, 56.8], enter: [177.2, 191.7], backspace: [169.4, 192.2] },
};
const slower = (m) => Object.fromEntries(Object.entries(m).map(([k, [median, p95]]) => [k, [median * 1.5, p95 * 1.5]]));
const figures = (m) => Object.fromEntries(Object.entries(m).map(([k, [median, p95]]) => [k, { n: 20, median, p95, max: p95 }]));

test('typing-lag-long holds each page to a median and a 95th percentile ceiling for each kind of key, above what it measured', () => {
  assert.deepStrictEqual(Object.keys(L.LONG_LIMITS).sort(), ['Claude Code', 'Codex', 'OpenCode']);
  for (const [agent, lim] of Object.entries(L.LONG_LIMITS)) {
    assert.deepStrictEqual(Object.keys(lim).sort(), ['backspace', 'enter', 'letter'], agent);
    for (const [kind, [median, p95]] of Object.entries(lim)) {
      assert.ok(median <= p95, `${agent} ${kind}: median ${median} under 95th percentile ${p95}`);
      const a = MEASURED[agent][kind];
      assert.ok(median > a[0] * 1.2 && p95 > a[1] * 1.15, `${agent} ${kind}: room over what was measured (${a})`);
      assert.ok(median < a[0] * 1.5, `${agent} ${kind}: the median under half as long again as what was measured (${a})`);
    }
  }
  assert.strictEqual(L.LONG_JUDGED, 10000);
  assert.ok(L.LONG_SIZES.includes(L.LONG_JUDGED) && L.LONG_SIZES[0] <= 50);
  assert.ok(L.PACED >= 300, 'keys far enough apart that none waits behind the one before on a long log');
  assert.ok(L.LONG_GROW >= 16 && L.LONG_KEYS.length >= 16, 'enough keys of each kind for a 95th percentile');
});

test('typing-lag-long reports each figure over its ceiling and passes what the pages measure now', () => {
  for (const agent of Object.keys(MEASURED)) {
    assert.deepStrictEqual(L.overLong(figures(MEASURED[agent]), agent), [], agent);
    const over = L.overLong(figures(slower(MEASURED[agent])), agent);
    assert.ok(over.filter((x) => /median/.test(x)).length === 3, `${agent}: ${over.join('; ')}`);
  }
  assert.match(L.overLong({ letter: { n: 0, median: null, p95: null } }, 'Codex').join('; '), /a letter has no figures/);
  assert.deepStrictEqual(L.overLong({}, 'Nobody'), ['no ceilings for Nobody']);
});

test('the made-up long conversation is the same each time: mostly shell commands with their output', () => {
  const shaped = require('./lib/shaped-history-events');
  const vm = require('../../../chat/src/ui/view-model');
  const a = shaped.history('claude', { rows: 3000 }), b = shaped.history('claude', { rows: 3000 });
  assert.deepStrictEqual(a, b);
  const items = vm.toView(vm.reduceAll(a, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }), Date.now())).items;
  assert.ok(items.length >= 2900 && items.length <= 3100, `${items.length} items`);
  const calls = a.filter((e) => e.type === 'toolCall');
  const users = a.filter((e) => e.type === 'userMessage');
  assert.ok(calls.length / items.length > 0.5, 'most rows are tool calls');
  assert.ok(calls.filter((c) => c.name === 'Bash').length / calls.length > 0.65, 'most calls run a shell command');
  assert.ok(calls.length / users.length > 4 && calls.length / users.length < 12, 'four to twelve calls a turn');
  for (const engine of ['codex', 'opencode']) assert.ok(shaped.history(engine, { rows: 200 }).some((e) => e.type === 'toolCall'), engine);
});

test('run.js takes each typing-lag-long step only when the run\'s list of steps names it, with the window\'s folder, one page a step', () => {
  const path = require('path');
  assert.deepStrictEqual(L.LONG_STEPS, { 'typing-lag-long-codex': 'Codex', 'typing-lag-long-claude': 'Claude Code', 'typing-lag-long-opencode': 'OpenCode' },
    'a step for each page that has ceilings, in the order they run');
  assert.deepStrictEqual(Object.values(L.LONG_STEPS).sort(), Object.keys(L.LONG_LIMITS).sort());
  const orders = [];
  for (const name of Object.keys(L.LONG_STEPS)) {
    const file = path.join(__dirname, 'steps', `${name}.js`);
    const step = require(file);
    orders.push(step.order);
    assert.deepStrictEqual([step.runs, step.onlyPicked], [['fake'], true], `${name} runs on the fake backend, only where AGENT_TOWER_CHAT_UI_STEPS picks it`);
    assert.match(require('fs').readFileSync(file, 'utf8'), new RegExp(`run: \\(\\{[^}]*\\}\\) => require\\('\\.\\.\\/lib\\/typing-lag'\\)\\.run\\(\\{[^}]*folder: p\\.folder, root,[^}]*long: '${name}' \\}\\),`), name);
  }
  assert.deepStrictEqual(orders, [...orders].sort((a, b) => a - b), 'the steps run in the order of LONG_STEPS');
  assert.ok(!require('fs').existsSync(path.join(__dirname, 'steps', 'typing-lag-long.js')), 'no step takes all three pages');
});
