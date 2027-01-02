// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the long run (test/longhaul/run.js) reads its samples. Each line of samples.jsonl is one sample; METRICS names the
 * figures taken from it, each a number or null. A night's summary takes the samples after the warm-up (the first hour)
 * that were taken on the regular beat, fits each metric with a straight line by least squares, and gives the slope per
 * hour, the difference between the last value and the first, and, for each reload of the window, the value taken just
 * before it and just after, apart from the fit.
 *
 * The verdict compares a night's slopes with a baseline week of nights. The first week only gives the numbers: from then
 * on a metric whose slope exceeds that week's mean slope by over K times its normal variation between nights, or by over
 * TWICE times it on this night and the one before, is named as suspected growth. Some metrics rise every night
 * by design of the load (an open chat page fills up to the rows it keeps, as Claude Code's panel keeps them, and gives
 * its oldest steps and turns back to the host past that, chat/src/host/turn-pages.js; the conversation host
 * keeps each open conversation's events; the load starts conversations as it goes), so it is the rise beyond the
 * baseline's that is growth. A metric whose `by` is 'max' is judged the same way by the highest value it took on the
 * night in place of its slope: one that climbs to a level and comes down again has a slope that says more about when it
 * peaked than how high. A count (of threads, processes, handles, rows, nodes, listeners or documents) moves by whole
 * steps, so its slope is suspected only when it is over the baseline's also by more than one step across the judged
 * hours: a slope off by less is where in the night a sample caught a step, not a rise. A metric with a `limit` is also
 * judged by the highest value it kept on two regular samples in a row, of the same page where the samples name one:
 * over the limit is suspected growth, baseline or not, as a page that no longer gives its rows back stays over it,
 * while one over it on a single sample gave them back by the next.
 * Once BASELINE holds figures, they alone judge, and a metric without an entry there is not judged; while it is
 * empty, the figures come from the first BASELINE_NIGHTS nights of the history.
 */
const { cpuShare } = require('./procs');
const { SHOWN_ROWS, STEP_ROWS, OVER_ROWS } = require('../../chat/src/host/turn-pages');

/* The most rows a chat page keeps: SHOWN_ROWS of prompts and replies and STEP_ROWS of steps beside them at most
   (turn-pages.js stepLine), and OVER_ROWS more it may let come over before it gives its oldest steps or turns back to
   the host at the end of a turn (chat/src/ui/chat-panel.js trimView). */
const PAGE_ROWS_LIMIT = SHOWN_ROWS + STEP_ROWS + OVER_ROWS;

/* The nights the first week has, which give the numbers alone. */
const BASELINE_NIGHTS = 7;
/* A slope over the baseline's by K times a metric's normal variation between nights is suspected growth, and so is one
   over it by TWICE times that variation on two nights in a row: a slope lands over the baseline's by one variation on
   about one night in six by chance, so with thirty-odd metrics two such nights in a row would come up most weeks. */
const K = 3;
const TWICE = 2;
/*
 * Each judged metric's mean slope over the baseline week (`mean`) and its normal variation, the standard deviation of
 * that slope between nights (`noise`), in its unit per hour, as `node test/longhaul/report.js --noise <folder of the
 * nights> --from <first night>` prints them. A metric added later gets its entry once it has a week of nights.
 * These are from the nights 20261225-aec4843aa to 20261231-194e14f94, seven in a row. The night before them is left
 * out: its load ran on a stand-in OpenCode backend that read and rewrote its whole store on every event, since
 * replaced, so the conversation host's CPU and open handles rose on it as on no night after.
 * host.children's slope is no leak but a step that the sampling makes: each sample opens a new copy of the 300-turn
 * conversation (probes.js openLong), whose page starts its Claude Code program; once its tab is closed, the program runs
 * on for the idle stop's 5 minutes (src/engines/claude/conversation.js IDLE_STOP_MS), in a second runner process, as
 * the first carries its 8 programs (src/agent-host/runner.js CARRY_MAX). The next sample counts those two processes
 * when it comes before that program stops: in the first hour samples come a little over or under 5 minutes apart, so
 * the count goes between 9 and 11; after the first reload they come about 300 s apart and count them each time, so
 * it steps from 9 to 11 once and stays there.
 * host.threads is 12 all night but on the samples taken while run.js profiles the host's CPU, at the warm-up's end and
 * at the load's end, which count 13: its slope is -0.051 when the first sample after the warm-up falls in that first
 * profile and 0 when the next one does, which differ by less than one thread across the night (leastRise()).
 * counts.chatDomSum's entry, whose `by` is 'max', is the mean and the standard deviation of the night's highest value,
 * from the same nights' samples.
 */
const BASELINE = Object.freeze({
  'host.rss': { mean: 24.9351, noise: 4.3519 },
  'host.cpu': { mean: 0.4106, noise: 0.0402 },
  'host.fds': { mean: 0.1347, noise: 0.0967 },
  'host.threads': { mean: -0.051, noise: 0 },
  'host.children': { mean: 0.109, noise: 0.0183 },
  'host.zombies': { mean: 0, noise: 0 },
  'extHost.rss': { mean: -2.3886, noise: 11.1277 },
  'extHost.cpu': { mean: -0.6922, noise: 2.4466 },
  'extHost.fds': { mean: -0.4874, noise: 0.0218 },
  'extHost.threads': { mean: 0.071, noise: 0.2946 },
  'extHost.children': { mean: -1.1783, noise: 0.0168 },
  'extHost.zombies': { mean: 0.0028, noise: 0.0075 },
  'renderers.rss': { mean: 190.4662, noise: 50.6985 },
  'renderers.workbenchRss': { mean: -4.3247, noise: 9.0304 },
  'renderers.pagesRss': { mean: 194.7891, noise: 48.6267 },
  'renderers.count': { mean: 0, noise: 0 },
  'renderers.cpu': { mean: 0.3582, noise: 0.5941 },
  'renderers.fds': { mean: 2.0724, noise: 2.1687 },
  'renderers.threads': { mean: -0.3405, noise: 0.391 },
  'heap.host.used': { mean: 5.5911, noise: 0.7061 },
  'heap.host.total': { mean: 8.167, noise: 0.9385 },
  'heap.host.limit': { mean: 0, noise: 0 },
  'loop.host.p99': { mean: 0.9976, noise: 0.0961 },
  'loop.host.max': { mean: -48.358, noise: 3.8332 },
  'loop.host.mean': { mean: 0.0275, noise: 0.0019 },
  'heap.extHost.used': { mean: -2.7218, noise: 12.0431 },
  'heap.extHost.total': { mean: -0.7631, noise: 13.6146 },
  'latency.typing.median': { mean: 0.026, noise: 0.0653 },
  'latency.typing.p95': { mean: 0.0516, noise: 0.2883 },
  'latency.openLong': { mean: 101.6761, noise: 123.5575 },
  'latency.relay': { mean: 11.4392, noise: 10.8835 },
  'counts.probeDom': { mean: 8.3779, noise: 1.3898 },
  'counts.chatDomMax': { mean: 8.3779, noise: 1.3898 },
  'counts.chatDomSum': { mean: 273712.4286, noise: 9690.4996 },
  'counts.listRows': { mean: 18.006, noise: 0.0009 },
  'pages.heapUsed': { mean: -0.4819, noise: 5.6617 },
  'pages.domNodes': { mean: 154448.5552, noise: 18397.4802 },
  'pages.listeners': { mean: 25585.2843, noise: 2173.8209 },
  'pages.documents': { mean: -1.0778, noise: 0.6699 },
});

const mb = (kb) => (Number.isFinite(kb) ? Math.round((kb / 1024) * 10) / 10 : null);
const mbOf = (bytes) => (Number.isFinite(bytes) ? Math.round((bytes / 1048576) * 10) / 10 : null);
const num = (x) => (Number.isFinite(x) ? x : null);
const at = (o, ...keys) => keys.reduce((v, k) => (v && typeof v === 'object' ? v[k] : undefined), o);
/* The open probe's time from moment `from` to moment `to` (both from its command), or null when either was not seen. */
const part = (s, to, from) => { const a = num(at(s, 'latency', 'openLong', to)); const b = num(at(s, 'latency', 'openLong', from)); return a !== null && b !== null ? a - b : null; };

/*
 * The metrics: key, label, unit, the process or part it is about, whether a rise in it is judged (`judged`), and get(s,
 * prev), its value in sample `s` (prev: the regular sample before it, or null).
 */
const proc = (who, label) => [
  { key: `${who}.rss`, label: `${label} resident memory`, unit: 'MB', who, judged: true, get: (s) => mb(at(s, 'procs', who, 'rssKb')) },
  { key: `${who}.cpu`, label: `${label} CPU`, unit: '% of a core', who, judged: true,
    get: (s, p) => (p ? cpuShare(at(p, 'procs', who), at(s, 'procs', who), p.at, s.at) : null) },
  { key: `${who}.fds`, label: `${label} open file handles`, unit: 'handles', who, judged: true, get: (s) => num(at(s, 'procs', who, 'fds')) },
  { key: `${who}.threads`, label: `${label} threads`, unit: 'threads', who, judged: true, get: (s) => num(at(s, 'procs', who, 'threads')) },
  { key: `${who}.children`, label: `${label} child processes`, unit: 'processes', who, judged: true, get: (s) => num(at(s, 'procs', who, 'children')) },
  { key: `${who}.zombies`, label: `${label} zombie children`, unit: 'processes', who, judged: true, get: (s) => num(at(s, 'procs', who, 'zombies')) },
];
/* The resident memory of the renderers of one kind (probes.js: 'workbench', or 'pages' for those that hold the
   webviews), added up; null when the sample lists none of that kind. */
function kindRss(s, kind) {
  const l = at(s, 'procs', 'renderers', 'list');
  const of = Array.isArray(l) ? l.filter((x) => x.kind === kind) : [];
  return of.length ? mb(of.reduce((a, x) => a + (x.rssKb || 0), 0)) : null;
}
/* The share of a core all renderers took: the sum, over the renderers both samples have, of each one's share. */
function renderersCpu(s, p) {
  const a = at(p, 'procs', 'renderers', 'list'), b = at(s, 'procs', 'renderers', 'list');
  if (!p || !Array.isArray(a) || !Array.isArray(b)) return null;
  const before = new Map(a.map((x) => [x.pid, x]));
  let sum = 0, any = false;
  for (const x of b) {
    const share = cpuShare(before.get(x.pid), x, p.at, s.at);
    if (share !== null) { sum += share; any = true; }
  }
  return any ? Math.round(sum * 100) / 100 : null;
}
const METRICS = Object.freeze([
  ...proc('host', 'Conversation host'),
  ...proc('extHost', 'Extension host'),
  { key: 'renderers.rss', label: 'Renderers resident memory, all', unit: 'MB', who: 'renderers', judged: true, get: (s) => mb(at(s, 'procs', 'renderers', 'rssKb')) },
  { key: 'renderers.workbenchRss', label: "The workbench's renderer resident memory", unit: 'MB', who: 'workbench', judged: true, get: (s) => kindRss(s, 'workbench') },
  { key: 'renderers.pagesRss', label: "The pages' renderers resident memory", unit: 'MB', who: 'pages', judged: true, get: (s) => kindRss(s, 'pages') },
  { key: 'renderers.count', label: 'Renderer processes', unit: 'processes', who: 'renderers', judged: true, get: (s) => num(at(s, 'procs', 'renderers', 'count')) },
  { key: 'renderers.cpu', label: 'Renderers CPU, all', unit: '% of a core', who: 'renderers', judged: true, get: renderersCpu },
  { key: 'renderers.fds', label: 'Renderers open file handles, all', unit: 'handles', who: 'renderers', judged: true, get: (s) => num(at(s, 'procs', 'renderers', 'fds')) },
  { key: 'renderers.threads', label: 'Renderers threads, all', unit: 'threads', who: 'renderers', judged: true, get: (s) => num(at(s, 'procs', 'renderers', 'threads')) },
  { key: 'heap.host.used', label: 'Conversation host JS heap used', unit: 'MB', who: 'host', judged: true, get: (s) => mbOf(at(s, 'heap', 'host', 'used')) },
  { key: 'heap.host.total', label: 'Conversation host JS heap total', unit: 'MB', who: 'host', judged: true, get: (s) => mbOf(at(s, 'heap', 'host', 'total')) },
  { key: 'heap.host.limit', label: 'Conversation host JS heap limit', unit: 'MB', who: 'host', judged: false, get: (s) => mbOf(at(s, 'heap', 'host', 'limit')) },
  /* probes.js loopDelay(): the conversation host's event loop delay over the time since the regular sample before, each
     delay the time between two turns of a 10 ms timer (inspector.js LOOP_DELAY), so a loop with nothing to do reads about
     10. The longest is not judged: one pause decides it, such as the heap snapshot taken just before the sample at the
     warm-up's end. */
  { key: 'loop.host.p99', label: 'Conversation host event loop delay, 99th percentile', unit: 'ms', who: 'host', judged: true, get: (s) => num(at(s, 'loop', 'host', 'p99')) },
  { key: 'loop.host.max', label: 'Conversation host event loop delay, longest', unit: 'ms', who: 'host', judged: false, get: (s) => num(at(s, 'loop', 'host', 'max')) },
  { key: 'loop.host.mean', label: 'Conversation host event loop delay, mean', unit: 'ms', who: 'host', judged: true, get: (s) => num(at(s, 'loop', 'host', 'mean')) },
  { key: 'heap.extHost.used', label: 'Extension host JS heap used', unit: 'MB', who: 'extHost', judged: true, get: (s) => mbOf(at(s, 'heap', 'extHost', 'used')) },
  { key: 'heap.extHost.total', label: 'Extension host JS heap total', unit: 'MB', who: 'extHost', judged: true, get: (s) => mbOf(at(s, 'heap', 'extHost', 'total')) },
  { key: 'latency.typing.median', label: 'Typing on a 600-row page, median', unit: 'ms', who: 'page', judged: true, get: (s) => num(at(s, 'latency', 'typing', 'median')) },
  { key: 'latency.typing.p95', label: 'Typing on a 600-row page, 95th percentile', unit: 'ms', who: 'page', judged: true, get: (s) => num(at(s, 'latency', 'typing', 'p95')) },
  { key: 'latency.openLong', label: 'Opening a 300-turn conversation', unit: 'ms', who: 'page', judged: true, get: (s) => num(at(s, 'latency', 'openLong', 'ms')) },
  /* The three parts of that open, one after another (probes.js openLong()): the command until its tab is in the window,
     the tab until the conversation's history reaches the page, and the history until the last reply shows. */
  { key: 'latency.openLongTab', label: 'Opening a 300-turn conversation: until its tab is there', unit: 'ms', who: 'page', judged: true, get: (s) => num(at(s, 'latency', 'openLong', 'tabMs')) },
  { key: 'latency.openLongHistory', label: 'Opening a 300-turn conversation: from its tab until its history reaches the page', unit: 'ms', who: 'page', judged: true, get: (s) => part(s, 'historyMs', 'tabMs') },
  { key: 'latency.openLongDraw', label: 'Opening a 300-turn conversation: from its history reaching the page until the last reply shows', unit: 'ms', who: 'page', judged: true, get: (s) => part(s, 'ms', 'historyMs') },
  { key: 'latency.relay', label: "A supervisor's message reaching its conversation", unit: 'ms', who: 'host', judged: true, get: (s) => num(at(s, 'latency', 'relay', 'ms')) },
  { key: 'counts.probeDom', label: 'DOM nodes of the 600-row page', unit: 'nodes', who: 'page', judged: true, get: (s) => num(at(s, 'counts', 'probeDom')) },
  { key: 'counts.chatDomMax', label: 'DOM nodes of the largest chat page', unit: 'nodes', who: 'page', judged: true, get: (s) => num(at(s, 'counts', 'chatDomMax')) },
  /* All the chat pages' together: the largest is the 600-row page most of a night, which does not grow. The sum climbs
     as the pages fill and comes down again, peaking between the second hour and the fourth on different nights, so it
     is judged by its highest value. */
  { key: 'counts.chatDomSum', label: 'DOM nodes of all the chat pages', unit: 'nodes', who: 'page', judged: true, by: 'max', get: (s) => num(at(s, 'counts', 'chatDomSum')) },
  /* probes.js pageRows(): the rows in the log of the chat page that keeps the most, and that page (pageName()). A page
     fills up to the rows it keeps and stops there, so how far it has filled is no growth; a page past PAGE_ROWS_LIMIT
     on two samples in a row is one whose turns no longer go back (summarize() held). */
  { key: 'counts.chatRowsMax', label: 'Rows kept by the chat page that keeps the most', unit: 'rows', who: 'page', judged: false, limit: PAGE_ROWS_LIMIT,
    get: (s) => num(at(s, 'counts', 'chatRowsMax')), where: (s) => at(s, 'counts', 'chatRowsMaxPage') },
  { key: 'counts.listRows', label: 'Rows of the conversation list', unit: 'rows', who: 'list', judged: true, get: (s) => num(at(s, 'counts', 'listRows')) },
  /* probes.js pages(): the largest figure over the chat pages, each the whole renderer's of its page. */
  { key: 'pages.heapUsed', label: "The busiest page renderer's JS heap used", unit: 'MB', who: 'pages', judged: true, get: (s) => mbOf(at(s, 'pages', 'heapUsedMax')) },
  { key: 'pages.domNodes', label: "DOM nodes in the busiest page renderer, attached or not", unit: 'nodes', who: 'pages', judged: true, get: (s) => num(at(s, 'pages', 'nodesMax')) },
  { key: 'pages.listeners', label: "Event listeners in the busiest page renderer", unit: 'listeners', who: 'pages', judged: true, get: (s) => num(at(s, 'pages', 'listenersMax')) },
  { key: 'pages.documents', label: "Documents in the busiest page renderer", unit: 'documents', who: 'pages', judged: true, get: (s) => num(at(s, 'pages', 'documentsMax')) },
]);

/* The lines of samples.jsonl's text that parse, in order. */
function parseSamples(text) {
  const out = [];
  for (const l of String(text || '').split('\n')) {
    if (!l.trim()) continue;
    try { const s = JSON.parse(l); if (s && typeof s === 'object' && Number.isFinite(s.at)) out.push(s); } catch (_) { /* a line cut short */ }
  }
  return out;
}

/* Each metric's points: { <key>: [{ t, v, kind, reload }] }, `t` in hours from the start of the load, with `where`
   (a string or null) for a metric that names where its value was taken. A regular sample's CPU share is taken from
   the regular sample before it; one around a reload from the sample just before it. */
function series(samples) {
  const out = Object.fromEntries(METRICS.map((m) => [m.key, []]));
  let prev = null;
  for (const s of samples) {
    const t = (Number(s.t) || 0) / 3600;
    for (const m of METRICS) {
      let v = null;
      try { v = m.get(s, prev); } catch (_) { v = null; }
      const point = { t, v: Number.isFinite(v) ? v : null, kind: s.kind || 'sample', reload: s.reload || 0 };
      if (m.where) { let w = null; try { w = m.where(s); } catch (_) { w = null; } point.where = typeof w === 'string' && w ? w : null; }
      out[m.key].push(point);
    }
    prev = s;
  }
  return out;
}

/* The least-squares line through `points` ([{ t, v }], v null left out): { n, slope, intercept }, slope per unit of t;
   null with fewer than two points or no spread in t. */
function fit(points) {
  const p = points.filter((x) => Number.isFinite(x.v) && Number.isFinite(x.t));
  if (p.length < 2) return null;
  const n = p.length;
  const mt = p.reduce((a, x) => a + x.t, 0) / n;
  const mv = p.reduce((a, x) => a + x.v, 0) / n;
  let stt = 0, stv = 0;
  for (const x of p) { stt += (x.t - mt) ** 2; stv += (x.t - mt) * (x.v - mv); }
  if (!(stt > 0)) return null;
  const slope = stv / stt;
  return { n, slope, intercept: mv - slope * mt };
}

const round = (x, d = 3) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);

/*
 * A night's summary of each metric from `samples`: { warmupHours, hours, samples, metrics: { <key>: { n, first, last,
 * diff, slope, intercept, max, maxAt, reloads: [{ reload, before, after }] } } }. Only the regular samples at or after
 * `warmupHours` go into the fit and the first and last values; `max` is the highest value of any sample of the night,
 * the warm-up's and the reloads' included, and `maxAt` the hour it came at (null with no value), with `maxWhere` for a
 * metric that names where. A metric with a `limit` also has `held`, `heldAt` and `heldWhere` (held()).
 */
function summarize(samples, { warmupHours = 1 } = {}) {
  const ser = series(samples);
  const hours = samples.length ? Math.max(...samples.map((s) => (Number(s.t) || 0) / 3600)) : 0;
  const metrics = {};
  for (const m of METRICS) {
    const all = ser[m.key];
    const judged = all.filter((x) => x.kind === 'sample' && x.t >= warmupHours && x.v !== null);
    const f = fit(judged);
    const reloads = [];
    for (const x of all.filter((y) => y.kind === 'before-reload')) {
      const after = all.find((y) => y.kind === 'after-reload' && y.reload === x.reload);
      reloads.push({ reload: x.reload, at: round(x.t, 3), before: x.v, after: after ? after.v : null });
    }
    metrics[m.key] = { n: judged.length, first: judged.length ? judged[0].v : null, last: judged.length ? judged[judged.length - 1].v : null,
      diff: judged.length ? round(judged[judged.length - 1].v - judged[0].v, 3) : null,
      slope: f ? round(f.slope, 4) : null, intercept: f ? round(f.intercept, 3) : null, ...highest(all, !!m.where),
      ...(Number.isFinite(m.limit) ? held(all, !!m.where) : {}), reloads };
  }
  return { warmupHours, hours: round(hours, 3), samples: samples.length, metrics };
}

/* The highest value of series `points` and the hour of its first sample: { max, maxAt }, both null with no value, and
   `maxWhere` with `where`. */
function highest(points, where = false) {
  let top = null;
  for (const x of points) if (x.v !== null && (top === null || x.v > top.v)) top = x;
  return { max: top ? top.v : null, maxAt: top ? round(top.t, 3) : null, ...(where ? { maxWhere: top ? top.where : null } : {}) };
}

/* The highest value series `points` kept on two regular samples in a row, the lower of the two, of the same place
   where they name one: { held, heldAt }, heldAt the hour of the first of them, both null without two such samples;
   `heldWhere` with `where`. */
function held(points, where = false) {
  const regular = points.filter((x) => x.kind === 'sample' && x.v !== null);
  let top = null;
  for (let i = 1; i < regular.length; i++) {
    const a = regular[i - 1], b = regular[i];
    if ((a.where || null) !== (b.where || null)) continue;
    const v = Math.min(a.v, b.v);
    if (top === null || v > top.v) top = { v, t: a.t, where: a.where || null };
  }
  return { held: top ? top.v : null, heldAt: top ? round(top.t, 3) : null, ...(where ? { heldWhere: top ? top.where : null } : {}) };
}

/* The standard deviation of `values` (numbers), or null for fewer than two. */
function stdev(values) {
  const v = values.filter(Number.isFinite);
  if (v.length < 2) return null;
  const m = v.reduce((a, x) => a + x, 0) / v.length;
  return Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1));
}

/* What a night is judged by for metric `m`: its slope, or the highest value it took for one whose `by` is 'max'. */
const judgedBy = (m) => (m.by === 'max' ? 'max' : 'slope');

/* The units of the metrics that count things, whose values move by whole steps. */
const COUNTS = new Set(['threads', 'processes', 'handles', 'rows', 'nodes', 'listeners', 'documents']);

/* The least rise per hour over the baseline that is one for metric `m` on night `s` (summarize()'s): one step across
   the night's hours after its warm-up for a count judged by its slope, else 0. */
function leastRise(m, s) {
  if (judgedBy(m) !== 'slope' || !COUNTS.has(m.unit)) return 0;
  const hours = Number(at(s, 'hours')) - Number(at(s, 'warmupHours'));
  return hours > 0 ? 1 / hours : 0;
}

/* Each metric's { mean, noise } from `history` (night summaries, oldest first): the mean and the standard deviation of
   its slope (or its highest value, judgedBy()) over the first BASELINE_NIGHTS nights, where they all have one. */
function baselineOf(history) {
  const first = history.slice(0, BASELINE_NIGHTS);
  const out = {};
  if (first.length < BASELINE_NIGHTS) return out;
  for (const m of METRICS) {
    const slopes = first.map((h) => at(h, 'metrics', m.key, judgedBy(m)));
    if (slopes.every(Number.isFinite)) out[m.key] = { mean: round(slopes.reduce((a, x) => a + x, 0) / slopes.length, 4), noise: round(stdev(slopes), 4) };
  }
  return out;
}
/* Each metric's normal variation alone, as baselineOf() gives it. */
const noiseOf = (history) => Object.fromEntries(Object.entries(baselineOf(history)).map(([k, v]) => [k, v.noise]));

/*
 * The verdict on night `night` (summarize()'s) given the nights before it, `history` (oldest first): { line, judged,
 * suspected: [{ key, label, who, slope (max, held), noise, why }] }. `line` is the report's first line: "numbers only"
 * while there is no normal variation for any metric (the first week), else "flat" or "suspected growth: " and the
 * metrics.
 */
function verdict(night, history = [], { baseline = BASELINE } = {}) {
  const base = Object.keys(baseline).length ? baseline : baselineOf(history);
  const suspected = [];
  let judged = 0;
  const before = history.length ? history[history.length - 1] : null;
  for (const m of METRICS.filter((x) => x.judged)) {
    const b = base[m.key];
    const nz = b && Number.isFinite(b.noise) ? b.noise : null;
    const mean = b && Number.isFinite(b.mean) ? b.mean : 0;
    const by = judgedBy(m);
    const value = at(night, 'metrics', m.key, by);
    if (nz === null || !Number.isFinite(value)) continue;
    judged++;
    const floor = Math.max(nz, 1e-9);
    const over = round(value - mean, 4);
    const prevValue = at(before, 'metrics', m.key, by);
    const prevOver = Number.isFinite(prevValue) ? round(prevValue - mean, 4) : null;
    const what = by === 'max' ? `the highest value ${value} ${m.unit}` : `slope ${value} ${m.unit}/h`;
    const least = leastRise(m, night);
    const prevLeast = before ? leastRise(m, before) : 0;
    const why = [];
    if (over > Math.max(K * floor, least)) why.push(`${what} is ${over} over the baseline's ${mean}, over ${K} times the normal variation ${nz}`);
    if (over > Math.max(TWICE * floor, least) && prevOver !== null && prevOver > Math.max(TWICE * floor, prevLeast)) why.push(`it rose beyond the baseline's ${mean} by over ${TWICE} times the normal variation ${nz} on this night (${value}) and the one before (${prevValue})`);
    if (why.length) suspected.push({ key: m.key, label: m.label, who: m.who, [by]: value, mean, noise: nz, why: why.join('; ') });
  }
  for (const m of METRICS.filter((x) => Number.isFinite(x.limit))) {
    const kept = at(night, 'metrics', m.key, 'held');
    if (!Number.isFinite(kept)) continue;
    judged++;
    const when = at(night, 'metrics', m.key, 'heldAt');
    const where = at(night, 'metrics', m.key, 'heldWhere');
    if (kept > m.limit) suspected.push({ key: m.key, label: m.label, who: m.who, held: kept, limit: m.limit,
      why: `it kept ${kept} ${m.unit} or more on two samples in a row${Number.isFinite(when) ? ` from ${when} h` : ''}${where ? ` (${where})` : ''}, over its limit ${m.limit}` });
  }
  if (!judged) return { line: `numbers only: night ${history.length + 1} of the ${BASELINE_NIGHTS} the first week takes before any metric is judged`, judged, suspected };
  if (!suspected.length) return { line: 'flat', judged, suspected };
  return { line: `suspected growth: ${suspected.map((s) => `${s.key} (${s.who})`).join(', ')}`, judged, suspected };
}

module.exports = { METRICS, BASELINE_NIGHTS, K, TWICE, BASELINE, PAGE_ROWS_LIMIT, parseSamples, series, fit, summarize, stdev, baselineOf, noiseOf, verdict };
