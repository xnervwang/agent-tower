// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The long run's reading of its samples (trend.js): the line fit, a night's summary, and the verdict over nights, on
   made-up series. */
const test = require('node:test');
const assert = require('node:assert');
const T = require('./trend');

/* A sample every 5 minutes for `hours`, the extension host's resident memory `mb(t)` (t in hours), with the samples
   just before and after each hourly reload at `around(t, side)`. */
function night(hours, mb, around = null) {
  const out = [];
  const at0 = Date.UTC(2026, 11, 24, 10);
  for (let i = 0; i <= hours * 12; i++) {
    const t = i / 12;
    if (around && i && i % 12 === 0 && t < hours) {
      out.push({ at: at0 + (t * 3600 - 30) * 1000, t: t * 3600 - 30, kind: 'before-reload', reload: t, procs: { extHost: { pid: t, rssKb: around(t, 'before') * 1024 } } });
      out.push({ at: at0 + (t * 3600 + 60) * 1000, t: t * 3600 + 60, kind: 'after-reload', reload: t, procs: { extHost: { pid: t + 1, rssKb: around(t, 'after') * 1024 } } });
    }
    out.push({ at: at0 + t * 3600 * 1000, t: t * 3600, kind: 'sample', procs: { extHost: { pid: Math.floor(t) + 1, rssKb: mb(t) * 1024 } } });
  }
  return out;
}

test('the fit of a flat series has no slope', () => {
  const f = T.fit(Array.from({ length: 37 }, (_, i) => ({ t: 1 + i / 12, v: 512 })));
  assert.strictEqual(f.n, 37);
  assert.ok(Math.abs(f.slope) < 1e-9);
  assert.ok(Math.abs(f.intercept - 512) < 1e-9);
});

test('the fit of a rising series gives its rise per hour', () => {
  const f = T.fit(Array.from({ length: 37 }, (_, i) => ({ t: 1 + i / 12, v: 300 + 12.5 * (1 + i / 12) })));
  assert.ok(Math.abs(f.slope - 12.5) < 1e-9);
  assert.ok(Math.abs(f.intercept - 300) < 1e-9);
});

test('the fit leaves out missing values and needs two points', () => {
  assert.strictEqual(T.fit([{ t: 1, v: 3 }]), null);
  assert.strictEqual(T.fit([{ t: 1, v: 3 }, { t: 1, v: 4 }]), null);
  const f = T.fit([{ t: 0, v: 0 }, { t: 1, v: null }, { t: 2, v: 4 }]);
  assert.deepStrictEqual([f.n, f.slope], [2, 2]);
});

test('a night summary fits only the regular samples after the warm-up', () => {
  const s = T.summarize(night(4, (t) => (t < 1 ? 900 : 400 + 10 * t)), { warmupHours: 1 });
  const m = s.metrics['extHost.rss'];
  assert.strictEqual(m.n, 37);
  /* The memory figures are kept to a tenth of a MB, which moves the slope by a little. */
  assert.ok(Math.abs(m.slope - 10) < 0.01, `slope ${m.slope}`);
  assert.deepStrictEqual([m.first, m.last, m.diff], [410, 440, 30]);
  assert.strictEqual(s.samples, 49);
});

test('a drop at each reload goes into the reloads and not into the fit', () => {
  /* Memory climbs 40 MB in each hour and falls back to 400 at each reload: the regular samples saw-tooth, the
     values around the reloads are listed apart. */
  const saw = (t) => 400 + 40 * (t - Math.floor(t));
  const s = T.summarize(night(4, saw, (t, side) => (side === 'before' ? 440 : 402)), { warmupHours: 1 });
  const m = s.metrics['extHost.rss'];
  assert.deepStrictEqual(m.reloads.map((r) => [r.reload, r.before, r.after]), [[1, 440, 402], [2, 440, 402], [3, 440, 402]]);
  /* The saw-tooth's fit is small next to the climb within each hour. */
  assert.ok(Math.abs(m.slope) < 15, `slope ${m.slope}`);
  /* Without the reloads' samples the first and last regular values are those of the saw. */
  assert.deepStrictEqual([m.first, m.last], [400, 400]);
});

test('the CPU share is taken between two regular samples of the same process', () => {
  const a = { at: 0, t: 0, kind: 'sample', procs: { host: { pid: 9, cpuMs: 1000 } } };
  const b = { at: 300000, t: 300, kind: 'sample', procs: { host: { pid: 9, cpuMs: 7000 } } };
  const ser = T.series([a, b]);
  assert.deepStrictEqual(ser['host.cpu'].map((x) => x.v), [null, 2]);
});

test("the conversation host's event loop delay is a metric: its 99th percentile and mean judged, its longest shown", () => {
  const loop = (p99, max, mean) => ({ host: { pid: 9, count: 30000, p99, max, mean, min: 10.05, ms: 300000 } });
  const ser = T.series([
    { at: 0, t: 0, kind: 'sample', loop: { host: { pid: 9, started: true } } },
    { at: 300000, t: 300, kind: 'sample', loop: loop(12.5, 480.25, 10.3) },
    { at: 360000, t: 360, kind: 'sample', loop: { error: 'no conversation host is running' } },
  ]);
  assert.deepStrictEqual(['loop.host.p99', 'loop.host.max', 'loop.host.mean'].map((k) => ser[k].map((x) => x.v)),
    [[null, 12.5, null], [null, 480.25, null], [null, 10.3, null]], 'a record just started, and a sample that could not read it, give no value');
  const m = Object.fromEntries(T.METRICS.map((x) => [x.key, x]));
  assert.deepStrictEqual(['loop.host.p99', 'loop.host.max', 'loop.host.mean'].map((k) => [m[k].unit, m[k].who, m[k].judged]),
    [['ms', 'host', true], ['ms', 'host', false], ['ms', 'host', true]]);
});

test('samples.jsonl: lines that do not parse are left out', () => {
  assert.strictEqual(T.parseSamples('{"at":1,"t":0}\n{"at":2,\n\n{"at":3,"t":5}\n').length, 2);
});

test('the first week gives numbers only; then a steep slope, or two rising nights, is suspected growth', () => {
  const summaryWith = (slope) => ({ metrics: { 'extHost.rss': { slope } } });
  const week = [0.5, -0.4, 0.3, -0.2, 0.1, 0.4, -0.3].map(summaryWith);
  const early = T.verdict(summaryWith(40), week.slice(0, 3), { baseline: {} });
  assert.match(early.line, /^numbers only: night 4 of the 7/);
  assert.strictEqual(T.verdict(summaryWith(0.2), week, { baseline: {} }).line, 'flat');
  const steep = T.verdict(summaryWith(40), week, { baseline: {} });
  assert.match(steep.line, /^suspected growth: extHost\.rss \(extHost\)$/);
  const noise = T.noiseOf(week)['extHost.rss'];
  assert.ok(noise > 0.3 && noise < 0.4, `noise ${noise}`);
  /* Over the baseline by twice its variation on two nights in a row, but not by three times on either. */
  assert.strictEqual(T.verdict(summaryWith(0.5), [...week, summaryWith(0.6)], { baseline: {} }).line, 'flat', 'two nights a little over the baseline are not growth');
  const twice = T.verdict(summaryWith(0.85), [...week, summaryWith(0.9)], { baseline: {} });
  assert.match(twice.line, /^suspected growth: extHost\.rss/);
  assert.match(twice.suspected[0].why, /rose beyond the baseline's/);
  /* A written BASELINE entry stands for the first week. */
  assert.match(T.verdict(summaryWith(10), [], { baseline: { 'extHost.rss': { mean: 0, noise: 1 } } }).line, /^suspected growth: extHost\.rss/);
});

test('a metric that rises every night by design is flat at its usual slope, and growth only as it rises beyond it', () => {
  const summaryWith = (slope) => ({ metrics: { 'renderers.pagesRss': { slope } } });
  const week = [160, 141, 178, 151, 242, 261, 231].map(summaryWith);
  assert.strictEqual(T.verdict(summaryWith(230), [...week, summaryWith(240)], { baseline: {} }).line, 'flat',
    'a slope within the baseline week\'s, however far above zero, is not growth');
  const faster = T.verdict(summaryWith(400), week, { baseline: {} });
  assert.match(faster.line, /^suspected growth: renderers\.pagesRss/);
  assert.match(faster.suspected[0].why, /over the baseline's 194\.857/);
});

test('the written baseline judges alone: the nights the history keeps do not move it, and a metric with no entry is not judged', () => {
  const judged = T.METRICS.filter((m) => m.judged).map((m) => m.key);
  assert.ok(Object.keys(T.BASELINE).length > 0, 'BASELINE has the first week\'s figures');
  for (const [k, v] of Object.entries(T.BASELINE)) assert.ok(Number.isFinite(v.mean) && Number.isFinite(v.noise) && v.noise >= 0, k);
  const by = (k) => (T.METRICS.find((m) => m.key === k).by === 'max' ? 'max' : 'slope');
  const steady = { metrics: Object.fromEntries(judged.filter((k) => T.BASELINE[k]).map((k) => [k, { [by(k)]: T.BASELINE[k].mean }])) };
  /* Later nights only, all far off the baseline: the verdict still reads the written figures. */
  const odd = Array.from({ length: 7 }, () => ({ metrics: Object.fromEntries(judged.map((k) => [k, { slope: 1e6 }])) }));
  assert.strictEqual(T.verdict(steady, odd).line, 'flat', 'each judged metric at its baseline mean is flat whatever nights came before');
  const unknown = judged.find((k) => !T.BASELINE[k]);
  if (unknown) assert.ok(!T.verdict({ metrics: { [unknown]: { slope: 1e6 } } }, odd).suspected.some((s) => s.key === unknown), `${unknown} has no entry and is not judged`);
});

test("a chat page's rows are judged by the night's highest count: up to the cap a page fills is no growth, past it is", () => {
  const withRows = (rows) => night(4, () => 400).map((s, i) => ({ ...s, counts: { chatRowsMax: rows(s.t / 3600, i) } }));
  /* Pages fill from two or three hundred rows to their cap and stay there, the highest at the warm-up's end. */
  const filling = T.summarize(withRows((t) => Math.min(668, 250 + Math.round(500 * t))), { warmupHours: 1 });
  const m = filling.metrics['counts.chatRowsMax'];
  assert.deepStrictEqual([m.max, m.maxAt], [668, 0.917], 'the highest count, the warm-up included, and its hour');
  assert.strictEqual(T.verdict(filling, [], { baseline: {} }).line, 'flat', 'a page at its cap is not suspected');
  const past = T.summarize(withRows((t) => (t > 3 ? 1001 : 640)), { warmupHours: 1 });
  const v = T.verdict(past, [], { baseline: {} });
  assert.match(v.line, /^suspected growth: counts\.chatRowsMax \(page\)$/);
  assert.match(v.suspected[0].why, /kept 1001 rows or more on two samples in a row from 3\.083 h, over its limit 1000/);
  /* The same with the written baseline: the limit needs none. */
  assert.match(T.verdict(past, []).line, /counts\.chatRowsMax \(page\)/);
});

test('a page over the rows\' limit on one sample only gave its rows back by the next and is no growth; one over it on two in a row is, named', () => {
  const withRows = (rows, page = () => undefined) => night(4, () => 400).map((s, i) => ({ ...s, counts: { chatRowsMax: rows(s.t / 3600, i), chatRowsMaxPage: page(s.t / 3600, i) } }));
  const once = T.summarize(withRows((t, i) => (i === 47 ? 1189 : 800)), { warmupHours: 1 });
  const m = once.metrics['counts.chatRowsMax'];
  assert.deepStrictEqual([m.max, m.maxAt, m.held], [1189, 3.917, 800], 'the highest sample, and the most it kept on two in a row');
  assert.strictEqual(T.verdict(once, []).line, 'flat');
  /* Over the limit on two samples in a row, but on two pages: neither page kept it. */
  const two = (page) => T.summarize(withRows((t, i) => (i === 40 || i === 41 ? 1100 : 800), page), { warmupHours: 1 });
  const apart = two((t, i) => (i === 41 ? 'Codex b' : 'Codex a'));
  assert.strictEqual(apart.metrics['counts.chatRowsMax'].held, 800);
  assert.strictEqual(T.verdict(apart, []).line, 'flat', 'two pages over it one sample each');
  const same = two(() => 'Codex a');
  assert.deepStrictEqual([same.metrics['counts.chatRowsMax'].held, same.metrics['counts.chatRowsMax'].heldWhere], [1100, 'Codex a']);
  assert.match(T.verdict(same, []).suspected[0].why, /kept 1100 rows or more on two samples in a row from 3\.333 h \(Codex a\), over its limit 1000/);
});

test('a count is not suspected for a slope off its baseline by less than one step across the judged hours, and is for more', () => {
  const base = { 'host.threads': { mean: -0.051, noise: 0 }, 'extHost.rss': { mean: 0, noise: 0 } };
  const nightWith = (key, slope) => ({ hours: 4, warmupHours: 1, metrics: { [key]: { slope } } });
  /* 12 threads all night, the 13 that a profile makes caught on the second sample after the warm-up rather than the first. */
  assert.strictEqual(T.verdict(nightWith('host.threads', 0), [], { baseline: base }).line, 'flat');
  const more = T.verdict(nightWith('host.threads', 0.4), [], { baseline: base });
  assert.match(more.line, /^suspected growth: host\.threads \(host\)$/, 'one thread more and a bit over the three hours');
  assert.match(more.suspected[0].why, /slope 0\.4 threads\/h is 0\.451 over the baseline's -0\.051/);
  /* Two nights a little over, each by less than a step: not the two-night rise either. */
  assert.strictEqual(T.verdict(nightWith('host.threads', 0.2), [nightWith('host.threads', 0.2)], { baseline: base }).line, 'flat');
  /* A figure that is no count has no step: any rise over a noise of 0 stays suspected. */
  assert.match(T.verdict(nightWith('extHost.rss', 0.1), [], { baseline: base }).line, /^suspected growth: extHost\.rss/);
});

test("all the chat pages' DOM is judged by the night's highest value: a late peak's slope is no growth, a level past the week's is", () => {
  const m = T.METRICS.find((x) => x.key === 'counts.chatDomSum');
  assert.strictEqual(m.by, 'max');
  const withSum = (sum) => night(4, () => 400).map((s) => ({ ...s, counts: { chatDomSum: sum(s.t / 3600) } }));
  const base = { 'counts.chatDomSum': { mean: 270000, noise: 10000 } };
  /* Up to a peak at 3.4 h and down again: a steep slope over the judged hours, at the week's level. */
  const late = T.summarize(withSum((t) => Math.round(t < 3.4 ? 40000 + 65000 * t : 261000 - 150000 * (t - 3.4))), { warmupHours: 1 });
  assert.ok(late.metrics['counts.chatDomSum'].slope > 30000, `slope ${late.metrics['counts.chatDomSum'].slope}`);
  assert.strictEqual(T.verdict(late, [], { baseline: base }).line, 'flat');
  const high = T.summarize(withSum((t) => Math.round(40000 + 90000 * t)), { warmupHours: 1 });
  const v = T.verdict(high, [], { baseline: base });
  assert.match(v.line, /^suspected growth: counts\.chatDomSum \(page\)$/);
  assert.match(v.suspected[0].why, /the highest value 400000 nodes is 130000 over the baseline's 270000/);
  /* The first week takes the highest values, not the slopes. */
  const week = [263000, 270000, 276000, 263000, 286000, 286000, 268000].map((max) => ({ metrics: { 'counts.chatDomSum': { max, slope: -1 } } }));
  assert.strictEqual(Math.round(T.baselineOf(week)['counts.chatDomSum'].mean), 273143);
});

test("the rows' limit is the page's own cap, the rows of each kind it keeps and those it lets come over before its steps or turns go back", () => {
  const pages = require('../../chat/src/host/turn-pages');
  assert.strictEqual(T.PAGE_ROWS_LIMIT, pages.SHOWN_ROWS + pages.STEP_ROWS + pages.OVER_ROWS);
  assert.strictEqual(T.PAGE_ROWS_LIMIT, 1000);
  assert.strictEqual(T.METRICS.find((x) => x.key === 'counts.chatRowsMax').limit, T.PAGE_ROWS_LIMIT);
});
