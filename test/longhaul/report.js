// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The report of one night of the long run (test/longhaul/run.js), from the folder the run wrote:
 *
 *   node test/longhaul/report.js --night <folder> [--history <folder of nights>] [--warmup <hours>]
 *   node test/longhaul/report.js --noise <folder of nights>
 *
 * The first reads <folder>/samples.jsonl and run.json and writes summary.json (trend.js summarize()), a chart of each
 * metric in charts/<metric>.png and REPORT.md, whose first line is the verdict: "flat", "suspected growth: " and the
 * metrics, or "numbers only" during the first week. The verdict compares the night with the summary.json of each other
 * night folder in --history whose name sorts before this one's; with none, it is "numbers only". The report gives the
 * numbers and the charts and names no cause.
 *
 * The second prints each metric's normal variation of its slope over the first week's nights, for trend.js NOISE.
 */
const fs = require('fs');
const path = require('path');
const T = require('./trend');
const chart = require('./chart');

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
const fmt = (x) => (x === null || x === undefined ? '' : typeof x === 'number' ? String(Math.round(x * 1000) / 1000) : String(x));

/* The summaries of the nights in `dir` whose folder names sort before `before`, oldest first. */
function history(dir, before = '\uffff') {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((n) => n < before).sort()
    .map((n) => ({ name: n, s: readJson(path.join(dir, n, 'summary.json')) }))
    .filter((x) => x.s && x.s.metrics && x.s.complete !== false).map((x) => ({ ...x.s, night: x.name }));
}

/* Writes summary.json, the charts and REPORT.md of night folder `dir`; returns { verdict, summary }. */
function write(dir, { historyDir = '', warmupHours = null } = {}) {
  const run = readJson(path.join(dir, 'run.json')) || {};
  let text = '';
  try { text = fs.readFileSync(path.join(dir, 'samples.jsonl'), 'utf8'); } catch (_) { text = ''; }
  const samples = T.parseSamples(text);
  const warm = Number.isFinite(warmupHours) ? warmupHours : Number.isFinite(run.warmupMinutes) ? run.warmupMinutes / 60 : 1;
  const summary = T.summarize(samples, { warmupHours: warm });
  summary.complete = !run.stoppedEarly && samples.length > 0;
  summary.commit = run.commit || '';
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
    return `| ${m.key} | ${vals.length} | ${vals.length ? fmt(vals[0].v) : ''} | ${vals.length ? fmt(vals[vals.length - 1].v) : ''} |`;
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
    'The first and last regular sample of the whole run, the warm-up included.',
    '',
    '| metric | samples with a value | first | last |',
    '| --- | --- | --- | --- |',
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
    '## Heap snapshots of the conversation host',
    '',
    ...(run.snapshots && run.snapshots.length ? run.snapshots.map((s) => `- ${s.file || ''} at ${fmt(s.minute)} min: ${s.error ? `not taken (${s.error})` : `${fmt(Math.round((s.bytes || 0) / 1048576))} MB before compression`}`) : ['None taken.']),
    '',
  ];
  fs.writeFileSync(path.join(dir, 'REPORT.md'), lines.join('\n'));
  return { verdict: v, summary };
}

function main(argv) {
  const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : ''; };
  if (opt('--noise')) {
    const past = history(opt('--noise'));
    const n = T.noiseOf(past);
    console.log(`/* From the nights ${past.slice(0, T.BASELINE_NIGHTS).map((p) => p.night).join(', ')}: the standard deviation of each slope. */`);
    console.log(JSON.stringify(n, null, 2));
    return 0;
  }
  const night = opt('--night');
  if (!night) { console.error('usage: report.js --night <folder> [--history <folder of nights>] [--warmup <hours>] | --noise <folder of nights>'); return 2; }
  const w = opt('--warmup');
  const r = write(path.resolve(night), { historyDir: opt('--history') ? path.resolve(opt('--history')) : '', warmupHours: w ? Number(w) : null });
  console.log(r.verdict.line);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { write, history, main };
