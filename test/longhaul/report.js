// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The report of one night of the long run (test/longhaul/run.js), from the folder the run wrote:
 *
 *   node test/longhaul/report.js --night <folder> [--history <folder of nights>] [--warmup <hours>]
 *   node test/longhaul/report.js --noise <folder of nights> [--from <first night>]
 *
 * The first reads <folder>/samples.jsonl and run.json and writes summary.json (trend.js summarize()), a chart of each
 * metric in charts/<metric>.png and REPORT.md, whose first line is the verdict: "flat", "suspected growth: " and the
 * metrics, or "numbers only" during the first week. The verdict compares the night with the summary.json of each other
 * night folder in --history whose name sorts before this one's; with none, it is "numbers only". The report gives the
 * numbers and the charts and names no cause. With the run's CPU profiles (run.json profiles), it also lists for each
 * process profiled the functions that took the most time at the warm-up's end and at the load's (cpuprofile.js
 * compare()), which summary.json keeps as `profiles`; a function of the chat pages' bundle is named by the file and line
 * of chat/ it came from, through the bundle's source map run.js kept in maps/.
 *
 * The second prints trend.js BASELINE for the first week of nights in the folder, from --from on when it is given: each
 * metric's mean slope (or highest value, for one judged by it) and its standard deviation between those nights, each
 * night summarized again from its samples.jsonl, so that a figure the summary.json of an older night lacks is there.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const T = require('./trend');
const chart = require('./chart');
const C = require('./cpuprofile');

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
const fmt = (x) => (x === null || x === undefined ? '' : typeof x === 'number' ? String(Math.round(x * 1000) / 1000) : String(x));

/* The functions of the CPU profiles in `dir` that run.json lists, by process: { host, pages }, each { warmup, end,
   rows } (the profiles' entries in run.json and cpuprofile.js compare()'s rows), for the processes profiled. */
const PROFILED = Object.freeze({ host: 'Conversation host', pages: 'A chat page renderer' });
/* The source maps run.js kept of the package's bundles, under <dir>/maps/ at their folders from the extension's:
   [{ bundle, dir, map }] (cpuprofile.js resolver()). */
function maps(dir) {
  const root = path.join(dir, 'maps');
  const out = [];
  const walk = (d) => { let list = []; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; } for (const e of list) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name.endsWith('.map')) { const map = readJson(f); if (map) out.push({ bundle: e.name.slice(0, -4), dir: path.relative(root, d).split(path.sep).join('/'), map }); } } };
  walk(root);
  return out;
}
function profiles(dir, run, n = 12) {
  const out = {};
  const none = { ms: 0, functions: [] };
  const resolve = C.resolver(maps(dir));
  const read = (p) => { try { return C.summarize(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, p.file))).toString('utf8')), { resolve }); } catch (_) { return null; } };
  for (const who of Object.keys(PROFILED)) {
    const of = (name) => (Array.isArray(run.profiles) ? run.profiles : []).find((p) => p.who === who && p.name === name) || null;
    const a = of('warmup'), b = of('end');
    const sa = a && !a.error ? read(a) : null, sb = b && !b.error ? read(b) : null;
    if (!a && !b) continue;
    const shares = (s) => (s && s.ms > 0 && s.buckets ? Object.fromEntries(Object.entries(s.buckets).map(([k, v]) => [k, Math.round((v / s.ms) * 100 * 100) / 100])) : null);
    out[who] = { warmup: a, end: b, buckets: { warmup: shares(sa), end: shares(sb) }, rows: sa || sb ? C.compare(sa || none, sb || none, n) : [] };
  }
  return out;
}

/* The summaries of the nights in `dir` whose folder names sort before `before`, oldest first. */
function history(dir, before = '\uffff', { again = false } = {}) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((n) => n < before).sort()
    .map((n) => ({ name: n, s: (again && fs.existsSync(path.join(dir, n, 'samples.jsonl')) && summaryOf(path.join(dir, n)).summary) || readJson(path.join(dir, n, 'summary.json')) }))
    .filter((x) => x.s && x.s.metrics && x.s.complete !== false).map((x) => ({ ...x.s, night: x.name }));
}

/* Night folder `dir` read and summarized from its samples.jsonl and run.json: { run, samples, warm, summary }, the
   warm-up `warmupHours` or the run's. */
function summaryOf(dir, warmupHours = null) {
  const run = readJson(path.join(dir, 'run.json')) || {};
  let text = '';
  try { text = fs.readFileSync(path.join(dir, 'samples.jsonl'), 'utf8'); } catch (_) { text = ''; }
  const samples = T.parseSamples(text);
  const warm = Number.isFinite(warmupHours) ? warmupHours : Number.isFinite(run.warmupMinutes) ? run.warmupMinutes / 60 : 1;
  const summary = T.summarize(samples, { warmupHours: warm });
  summary.complete = !run.stoppedEarly && samples.length > 0;
  return { run, samples, warm, summary };
}

/* Writes summary.json, the charts and REPORT.md of night folder `dir`; returns { verdict, summary }. */
function write(dir, { historyDir = '', warmupHours = null } = {}) {
  const { run, samples, warm, summary } = summaryOf(dir, warmupHours);
  summary.commit = run.commit || '';
  const prof = profiles(dir, run);
  if (Object.keys(prof).length) summary.profiles = Object.fromEntries(Object.entries(prof).map(([k, v]) => [k, { buckets: v.buckets, rows: v.rows }]));
  fs.writeFileSync(path.join(dir, 'summary.json'), `${JSON.stringify(summary, null, 1)}\n`);
  const past = history(historyDir, path.basename(dir));
  const v = T.verdict(summary, past);
  const ser = T.series(samples);
  const reloads = samples.filter((s) => s.kind === 'before-reload').map((s) => (Number(s.t) || 0) / 3600);
  fs.mkdirSync(path.join(dir, 'charts'), { recursive: true });
  const rows = [];
  for (const m of T.METRICS) {
    const s = summary.metrics[m.key];
    const file = `charts/${m.key}.png`;
    const any = ser[m.key].some((p) => p.v !== null);
    if (any) {
      fs.writeFileSync(path.join(dir, file), chart.draw({ title: `${m.label} (${m.unit})`, unit: m.unit, points: ser[m.key], warmupHours: warm,
        fit: Number.isFinite(s.slope) ? { slope: s.slope, intercept: s.intercept } : null, reloads,
        note: Number.isFinite(s.slope) ? `slope ${fmt(s.slope)} ${m.unit}/h after the warm-up, ${fmt(s.diff)} from first to last` : 'too few samples after the warm-up for a fit' }));
    }
    rows.push(`| ${m.key} | ${m.label} | ${m.unit} | ${fmt(s.first)} | ${fmt(s.last)} | ${fmt(s.diff)} | ${fmt(s.slope)} | ${s.n} | ${any ? `[chart](${file})` : 'no value'} |`);
  }
  const firstLast = T.METRICS.map((m) => {
    const vals = ser[m.key].filter((p) => p.kind === 'sample' && p.v !== null);
    const s = summary.metrics[m.key];
    return `| ${m.key} | ${vals.length} | ${vals.length ? fmt(vals[0].v) : ''} | ${vals.length ? fmt(vals[vals.length - 1].v) : ''} | ${s && s.max !== null ? `${fmt(s.max)} at ${fmt(s.maxAt)} h` : ''} |`;
  });
  const reloadRows = [];
  for (const m of T.METRICS.filter((x) => /rss|heap\.(host|extHost)\.used|fds|threads|children|count/.test(x.key))) {
    for (const r of summary.metrics[m.key].reloads.filter((x) => x.before !== null || x.after !== null)) reloadRows.push(`| ${m.key} | ${fmt(r.at)} h | ${fmt(r.before)} | ${fmt(r.after)} |`);
  }
  const load = run.load || {};
  const lines = [
    v.line,
    '',
    `# Agent Tower long run, ${run.night || path.basename(dir)}`,
    '',
    `Commit ${run.commit || 'unknown'}, package ${run.vsix ? path.basename(run.vsix) : 'unknown'}, VS Code ${run.vscode || 'unknown'}, seed ${run.seed === undefined ? '' : run.seed}.`,
    `Load ${fmt(run.loadMinutes)} of ${fmt(run.minutes)} planned minutes, warm-up ${fmt(warm * 60)} minutes, a sample every ${fmt(run.everyMinutes)} minutes (${summary.samples} samples in all, the reloads' included), a reload every ${fmt(run.reloadMinutes)} minutes.`,
    run.stoppedEarly ? `Stopped before the planned end: ${run.stoppedEarly}.` : 'Ran to the planned end.',
    `Machine: ${run.machine || 'unknown'}.`,
    '',
    '## Verdict',
    '',
    v.suspected.length ? v.suspected.map((s) => `- ${s.key} (${s.label}): ${s.why}`).join('\n')
      : v.judged ? `No metric of the ${v.judged} judged rose beyond its normal variation.` : `No metric is judged yet: the first ${T.BASELINE_NIGHTS} nights give the numbers that each metric's normal variation comes from (${past.length} earlier night${past.length === 1 ? '' : 's'} found).`,
    '',
    '## Metrics after the warm-up',
    '',
    'First and last are the first and last regular samples after the warm-up; slope is the least-squares slope per hour over them.',
    '',
    '| metric | what | unit | first | last | last - first | slope per hour | samples | chart |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
    '## Every metric over the whole run',
    '',
    'The first and last regular sample of the whole run, the warm-up included, and the highest value of any sample.',
    '',
    '| metric | samples with a value | first | last | highest |',
    '| --- | --- | --- | --- | --- |',
    ...firstLast,
    '',
    '## Around each reload',
    '',
    reloadRows.length ? '| metric | reload at | just before | just after |\n| --- | --- | --- | --- |\n' + reloadRows.join('\n') : 'No reload in this run.',
    '',
    '## Load',
    '',
    '```',
    JSON.stringify(load, null, 1),
    '```',
    '',
    '## Heap snapshots',
    '',
    ...(run.snapshots && run.snapshots.length ? run.snapshots.map((s) => `- ${s.file || ''} (${s.who === 'pages' ? `the renderer of the chat page of ${s.conversation || 'unknown'}` : 'the conversation host'}) at ${fmt(s.minute)} min: ${s.error ? `not taken (${s.error})` : `${fmt(Math.round((s.bytes || 0) / 1048576))} MB before compression`}`) : ['None taken.']),
    '',
    ...profileLines(prof),
  ];
  fs.writeFileSync(path.join(dir, 'REPORT.md'), lines.join('\n'));
  return { verdict: v, summary };
}

/* The report's section on the CPU profiles, from profiles()'s. */
function profileLines(prof) {
  if (!Object.keys(prof).length) return [];
  const said = (p) => (!p ? 'not taken' : p.error ? `${p.file}: not taken (${p.error})` : `${p.file} from ${fmt(p.minute)} min, ${fmt(Math.round((p.ms || 0) / 1000))} s, ${fmt(p.samples)} samples${p.conversation ? `, the renderer of the page of ${p.conversation}` : ''}`);
  const out = ['## CPU profiles', '',
    'For each process profiled, the functions among the 12 that took the most time in either profile, by their own time (self) or with what they called (total). Each figure is a share of one core over the profile\'s length: 100 is one core all the time.', ''];
  const parts = (b) => (b ? `product ${fmt(b.product)}, stand-ins ${fmt(b.standins)}, garbage collector ${fmt(b.gc)}, (program) ${fmt(b.program)}, idle ${fmt(b.idle)}` : 'not read');
  for (const [who, v] of Object.entries(prof)) {
    out.push(`### ${PROFILED[who]}`, '', `- At the warm-up's end: ${said(v.warmup)}`, `- At the load's end: ${said(v.end)}`,
      `- Where the time went, as a share of a core (stand-ins: samples with a test stand-in's frame on the stack, such as the fake OpenCode backend's): at the warm-up's end ${parts(v.buckets.warmup)}; at the load's end ${parts(v.buckets.end)}`, '');
    if (!v.rows.length) { out.push('No profile could be read.', ''); continue; }
    out.push('| function | self, warm-up | self, end | total, warm-up | total, end |', '| --- | --- | --- | --- | --- |');
    for (const r of v.rows) out.push(`| ${r.key.replace(/\|/g, '\\|')} | ${fmt(r.a.self)} | ${fmt(r.b.self)} | ${fmt(r.a.total)} | ${fmt(r.b.total)} |`);
    out.push('');
  }
  return out;
}

function main(argv) {
  const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : ''; };
  if (opt('--noise')) {
    const from = opt('--from');
    const past = history(opt('--noise'), '\uffff', { again: true }).filter((p) => !from || p.night >= from);
    const b = T.baselineOf(past);
    console.log(`/* From the nights ${past.slice(0, T.BASELINE_NIGHTS).map((p) => p.night).join(', ')}: each slope's (or highest value's) mean and standard deviation. */`);
    console.log(`const BASELINE = Object.freeze({\n${Object.entries(b).map(([k, v]) => `  '${k}': { mean: ${v.mean}, noise: ${v.noise} },`).join('\n')}\n});`);
    return 0;
  }
  const night = opt('--night');
  if (!night) { console.error('usage: report.js --night <folder> [--history <folder of nights>] [--warmup <hours>] | --noise <folder of nights> [--from <first night>]'); return 2; }
  const w = opt('--warmup');
  const r = write(path.resolve(night), { historyDir: opt('--history') ? path.resolve(opt('--history')) : '', warmupHours: w ? Number(w) : null });
  console.log(r.verdict.line);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { write, history, profiles, main };
