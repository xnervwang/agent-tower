// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plan of a whole run of the window tests on one system, for test/vscode/full-plan.js: the steps of the chat window
 * test (test/vscode/chat/run.js) and of the core window test (test/vscode/run.js, ui.js) cut into segments, each one run
 * of a runner on one machine, and the segments handed out from one queue over the machines a configuration describes.
 * Each step's time comes from the latest records of step times (step-times.json, test/lib/shards.js), and the same
 * records, configuration and options always give the same plan.
 *
 * The time of a step on the system planned for (estimate()): its time in this system's records; else its time on
 * another system times the ratio of the two systems, the median of the ratios of the steps both have when there are at
 * least MIN_COMMON of them, and otherwise the ratio of their FACTOR; else the median of the steps whose names start with
 * the same word; else DEFAULT_STEP. No step counts at less than FLOOR.
 *
 * The chat window test's steps (chatSegments()):
 *   - a step runs on the fake backend when its file says so in `runs` or it is started in run.js (lib/steps.js); the
 *     others are left out, and so are the steps that run only where they are named (`onlyPicked`) unless the plan is
 *     for a release, on a system whose `corpus` is off the steps that read the test corpus (CORPUS_STEPS), and the
 *     steps that only take pictures to compare with Claude Code's own panel (acceptance()) unless the plan is one of
 *     that comparison on this system;
 *   - each segment names its steps exactly; the runner adds the base step (lib/steps.js BASE), whose time each segment
 *     counts once. A family of steps that rely on one another (lib/steps.js NEEDS, joined through) stays whole;
 *   - the steps that make a conversation corpus when they run (lib/cc-compare.js wanted()) share segments only with one
 *     another and with the steps that read the corpus (`corpus` segments), within the corpus limit; the others go in
 *     `chat` segments within the limit. A segment names at most `most` steps. Families go in from the longest, each into
 *     the fullest segment it fits in, so a family longer than the limit has a segment of its own; one that reads the
 *     corpus and fits no corpus segment goes into the shortest;
 *   - a family with a step of BUILD_ID goes only with others that have one, when some class of machine cannot run them;
 *   - each run of its own option in `runs` (lib/steps.js RUNS: --restricted by default) is a segment of its own;
 *   - each segment also counts the time a run of its kind spends before its first step (fetching VS Code, making the
 *     corpus, installing the package, opening the window), by the latest record that says it, the same way as a step.
 * The core window test's steps (coreSegments()) are one segment (`whole`), or cut by test/lib/shards.js pack() with
 * the steps each needs into the fewest segments within the limit and `most` steps (`split`), or none; each segment
 * counts the time of a run outside its steps once. A look run (run.js --look) is one segment more, of every step.
 *
 * The queue (simulate()): every segment in one queue from the longest; the slot that is free first (the first of the
 * configuration on a tie) takes the first segment left in the queue that its class can run, and a slot whose class can
 * run none of those left takes no more. On a slot a segment takes its time times the class's speed, and the class's
 * overhead; a slot is free first after its class's boot time.
 * A class that runs `together` is one whose every slot runs all its segments in one job (one machine that runs the
 * runner once with their steps joined, and the restricted run after it): a slot of it takes segments of one group
 * (GROUPS) only, pays the class's overhead once, and a segment that joins a run of its own kind already on the slot
 * does not count again the time a run spends before its first step and on the base step, or outside the core window
 * test's steps (the segment's `fixed`); a segment with options of its own (--restricted, --look) is a run of its own.
 * How many of such a class's slots go to each group is chosen (splitOf()): given one at a time, each to the group that
 * leaves the queue best, the fewest that end it as early as the most that still make it better. The steps runs left to
 * be run alone (rerunPlan()) are each a job of their own, on such a class's slots as on any other's.
 */
const fs = require('fs');
const path = require('path');
const common = require('../../lib/shards');
const coreShards = require('./shards');
const chatShards = require('../chat/lib/shards');
const chatSteps = require('../chat/lib/steps');
const ccCompare = require('../chat/lib/cc-compare');
const ccProbeSteps = require('../chat/lib/cc-probe-steps');

const SYSTEMS = ['linux', 'win32', 'darwin'];
/* What a plan of each system takes when its options do not say: the limit of a segment's expected time in minutes,
   whether the steps that read the test corpus run (on macOS the whole corpus does not fit the virtual machines the
   tests run in), how the core window test is run (in one segment, cut into segments, or not at all), and whether a
   look run of it is planned. On Linux the look run takes the place of the plain one: both run the same steps and
   checks, and --look only draws the windows at twice the pixel density and also keeps a close view of each step
   (ui.js `looking`); the default density is run by the macOS segments and by the window test of the vscode workflow. */
const DEFAULTS = {
  linux: { limit: 30, corpus: true, core: 'none', look: true },
  win32: { limit: 30, corpus: true, core: 'none', look: false },
  darwin: { limit: 25, corpus: false, core: 'split', look: false },
};
/* The system a plan of the comparison with Claude Code's own panel (--acceptance) runs those steps on, unless it names
   another: the pictures are read by whoever accepts the page against the official panel, so one system's are enough. */
const ACCEPTANCE_OS = 'linux';
/* The limit of a corpus segment's expected time in minutes, and the most steps a segment names. */
const CORPUS_LIMIT = 25;
const MOST = 19;
/* How much longer a step takes on each system than on Linux, when the records do not say. */
const FACTOR = { linux: 1, win32: 1.2, darwin: 1.1 };
/* The fewest steps two systems both have before their ratio is taken from the records. */
const MIN_COMMON = 5;
/* The least time a step counts at, and the time of a step nothing says anything of, in seconds. */
const FLOOR = 8;
const DEFAULT_STEP = 60;
/* The time of a run of the core window test outside its steps, when no record says it, in seconds. */
const DEFAULT_OUTSIDE = 120;
/* The steps that read the test corpus: run.js gives each the corpus a corpus segment makes (lib/corpus-*.js). */
const CORPUS_STEPS = /^corpus-/;
/*
 * The steps whose checks name the build of the package under test: each installs that package over another build of
 * Agent Tower in one VS Code, the released package (lib/host-mix.js oldPackage()) or a build of the window's own
 * (lib/own-build.js), or beside a second package made from it (lib/second-package.js), and checks which build the
 * background host claims or which build's copies stay. So they test the package that was given to the
 * runner and no other: a class of machine that packs a package of its own from the commit says cannot: ['build-id'].
 * test/parts checks that each name is a step and that every step whose code fetches the released package is here.
 */
const BUILD_ID = ['claude-node-upgrade', 'host-mix', 'host-handover', 'host-handover-codex', 'host-handover-each', 'host-handover-mix',
  'host-handover-queued', 'host-handover-resume', 'version-side-by-side', 'version-side-by-side-close', 'version-side-by-side-builds',
  'version-side-by-side-builds-reload'];
/* The kinds of segment, and the tags a segment can have; a class of machine names those it cannot run in `cannot`. */
const KINDS = ['chat', 'corpus', 'restricted', 'core', 'look'];
const TAGS = ['build-id'];
/* The group of each kind of segment, for a class that runs `together`: the segments of one slot of it share one job,
   so they are of one group. A corpus run gives each of its steps the corpus for its home, the core window test is
   another runner, and a look run runs it with --look; the restricted run goes after a chat run in the job. */
const GROUPS = { chat: 'chat', restricted: 'chat', corpus: 'corpus', core: 'core', look: 'look' };
/* The backend the chat window test runs on in a whole run. */
const BACKEND = 'fake';

/** The steps of the chat window test, as lib/steps.js reads them: { name: { order, needs, runs, onlyPicked, inline } }. */
const chatTable = () => chatSteps.STEPS;

/*
 * The steps that check nothing and only take pictures of Agent Tower's Claude Code page beside Claude Code's own panel,
 * to accept the page against it: lib/cc-compare.js STEPS and lib/cc-probe-steps.js STEPS (the cc-probe steps), whose
 * heads say the pictures are read by whoever judges them. { steps, subset }: `subset` maps each of lib/cc-compare.js's
 * steps whose pictures others take too (each picture, a place, a state and a theme, among those of one of them) to
 * those of them that take some, so a plan names only those. The steps are taken from the one of the fewest pictures
 * (the first by name on a tie), and one is left out when the steps not left out so far take all its pictures, so that
 * no picture is left to none.
 */
function acceptance(all = ccCompare.STEPS) {
  const pictures = (p) => new Set(p.places.flatMap((place) => p.states.flatMap((state) => p.themes.map((theme) => `${place}/${state}/${theme}`))));
  const of = Object.fromEntries(Object.entries(all).map(([n, p]) => [n, pictures(p)]));
  const subset = {};
  for (const n of Object.keys(all).sort((a, b) => of[a].size - of[b].size || (a < b ? -1 : 1))) {
    const kept = Object.keys(all).filter((m) => m !== n && !subset[m]);
    if (![...of[n]].every((x) => kept.some((m) => of[m].has(x)))) continue;
    subset[n] = kept.filter((m) => [...of[n]].some((x) => of[m].has(x)));
  }
  return { steps: [...Object.keys(all), ...Object.keys(ccProbeSteps.STEPS)], subset };
}

/* ── the classes of machine ── */

/**
 * The classes of machine of `config` for `os`: the configuration is { classes: [...] }, or one such by system,
 * { linux: { classes }, win32: …, darwin: … }. A class is { name, slots, speed, overhead, boot, cannot, together }: its
 * number of slots (segments it runs at once), the factor of a segment's time on it, the seconds each segment adds
 * (copying the tree, installing, fetching results), the seconds before its first segment can start, the kinds of
 * segment and tags it cannot run, and whether each slot runs all its segments in one job (simulate(); its overhead is
 * then the job's). With no configuration, one slot that runs anything.
 */
function classesOf(config, os) {
  const raw = config && (Array.isArray(config.classes) ? config.classes : config[os] && config[os].classes);
  if (config && !raw) throw new Error(`the configuration of machines has no classes${config && !Array.isArray(config.classes) ? ` for ${os}` : ''}`);
  const list = raw || [{ name: 'machine', slots: 1 }];
  const seen = new Set();
  return list.map((c, i) => {
    const bad = (why) => { throw new Error(`class ${i + 1} of the configuration of machines ${why}`); };
    if (!c || typeof c.name !== 'string' || !c.name) bad('has no name');
    if (seen.has(c.name)) bad(`has the name ${c.name} of another`);
    seen.add(c.name);
    const num = (k, d, ok) => { const v = c[k] === undefined ? d : c[k]; if (typeof v !== 'number' || !Number.isFinite(v) || !ok(v)) bad(`(${c.name}) has ${k} ${JSON.stringify(c[k])}`); return v; };
    const cannot = c.cannot === undefined ? [] : c.cannot;
    if (!Array.isArray(cannot) || cannot.some((k) => !KINDS.includes(k) && !TAGS.includes(k))) bad(`(${c.name}) has cannot ${JSON.stringify(c.cannot)}: it takes ${[...KINDS, ...TAGS].join(', ')}`);
    if (c.together !== undefined && typeof c.together !== 'boolean') bad(`(${c.name}) has together ${JSON.stringify(c.together)}: it takes true or false`);
    return { name: c.name, slots: num('slots', 1, (v) => Number.isInteger(v) && v > 0), speed: num('speed', 1, (v) => v > 0),
      overhead: num('overhead', 0, (v) => v >= 0), boot: num('boot', 0, (v) => v >= 0), cannot: [...cannot], together: c.together === true };
  });
}

/* Whether class `c` can run segment `s`. */
const runs = (c, s) => !c.cannot.includes(s.kind) && !s.tags.some((t) => c.cannot.includes(t));

/* ── the records ── */

/* The latest time of each step by system, of the records of `kind` at `paths`: { by: { os: { step: seconds } },
   outside: { os: seconds }, records: { os: count }, skipped }. A record of a --look run of the core window test goes
   to `look`. */
function timesBySystem(paths, kind) {
  const skip = kind === common.KINDS.chat ? chatShards.SKIP : new Set(['rerun', 'node_modules', '.git', 'shots', 'failures', 'state', 'logs', 'vscode-logs', 'xdg']);
  const { read, skipped } = common.readRecords(common.findRecords(paths, { name: chatShards.RECORD, skip }), { kind });
  const out = { by: {}, look: {}, outside: {}, lookOutside: {}, records: {}, own: {}, skipped };
  for (const os of SYSTEMS) {
    const own = common.byTime(read.filter((r) => r.platform === os));
    out.own[os] = own;
    out.records[os] = own.length;
    const plain = own.filter((r) => r.run !== 'look'), look = own.filter((r) => r.run === 'look');
    out.by[os] = common.latest(plain);
    out.look[os] = common.latest(look);
    const outside = (list) => { const v = list.map((r) => r.record.outside).filter((x) => typeof x === 'number' && x >= 0); return v.length ? v[v.length - 1] : null; };
    out.outside[os] = outside(plain);
    out.lookOutside[os] = outside(look);
  }
  return out;
}

/* ── the time of each step ── */

/** The factor from the times of system `from` to those of `to`, in `by`: { value, from: 'records' | 'default', steps }. */
function ratio(by, from, to) {
  const a = by[from] || {}, b = by[to] || {};
  const both = Object.keys(a).filter((k) => a[k] > 0 && b[k] > 0).sort();
  if (both.length >= MIN_COMMON) return { value: common.median(both.map((k) => b[k] / a[k])), from: 'records', steps: both.length };
  return { value: FACTOR[to] / FACTOR[from], from: 'default', steps: both.length };
}

/**
 * The time of each of `names` on `os`, by the times of every system in `by`: { step: { seconds, from, system,
 * factor, word, steps } }, `from` 'own' (this system's record), 'other' (another system's, times `factor`), 'similar'
 * (the median of the `steps` steps whose names start with `word`) or 'default'.
 */
function estimate(names, by, os) {
  const others = SYSTEMS.filter((s) => s !== os);
  const factors = Object.fromEntries(others.map((s) => [s, ratio(by, s, os)]));
  const out = {};
  const tenth = (v) => Math.round(v * 10) / 10;
  for (const n of names) {
    const own = (by[os] || {})[n];
    if (typeof own === 'number') { out[n] = { seconds: tenth(Math.max(own, FLOOR)), from: 'own' }; continue; }
    const other = others.find((s) => typeof (by[s] || {})[n] === 'number');
    if (other) out[n] = { seconds: tenth(Math.max(by[other][n] * factors[other].value, FLOOR)), from: 'other', system: other, factor: factors[other].value };
  }
  const word = (n) => n.split('-')[0];
  for (const n of names) {
    if (out[n]) continue;
    const like = names.filter((x) => out[x] && out[x].from !== 'similar' && out[x].from !== 'default' && word(x) === word(n));
    out[n] = like.length ? { seconds: tenth(Math.max(common.median(like.map((x) => out[x].seconds)), FLOOR)), from: 'similar', word: word(n), steps: like.length }
      : { seconds: Math.max(DEFAULT_STEP, FLOOR), from: 'default' };
  }
  return { estimates: out, factors };
}

/* The time of the latest of `records` that says it, outside the steps, or null. */
function lastOutside(records) {
  const v = records.map((r) => r.record.outside).filter((x) => typeof x === 'number' && x >= 0);
  return v.length ? v[v.length - 1] : null;
}

/* The time a run spends outside its steps on `os`, by `outside` (seconds by system, null for none), or `fallback`. */
function outsideOn(outside, os, factors, fallback = DEFAULT_OUTSIDE) {
  if (typeof outside[os] === 'number') return { seconds: outside[os], from: 'own' };
  const other = SYSTEMS.find((s) => s !== os && typeof outside[s] === 'number');
  if (other) return { seconds: Math.round(outside[other] * factors[other].value * 10) / 10, from: 'other', system: other, factor: factors[other].value };
  return { seconds: fallback, from: 'default' };
}

/* ── the segments ── */

/* `names` in families of the steps that rely on one another through `needs`, each in the order of `names`, the
   families by their first steps. */
function familiesOf(names, needs) {
  const at = new Map(names.map((n, i) => [n, i]));
  const up = new Map(names.map((n) => [n, n]));
  const find = (x) => { while (up.get(x) !== x) { up.set(x, up.get(up.get(x))); x = up.get(x); } return x; };
  for (const n of names) for (const d of needs[n] || []) if (at.has(d)) { const a = find(n), b = find(d); if (a !== b) up.set(at.get(a) < at.get(b) ? b : a, at.get(a) < at.get(b) ? a : b); }
  const groups = new Map();
  for (const n of names) { const r = find(n); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(n); }
  return [...groups.values()].sort((a, b) => at.get(a[0]) - at.get(b[0]));
}

/**
 * The chat window test's steps for the plan on `os`: { names, left }, `names` the steps the segments name, in their
 * order, and `left` the others, each { step, why }.
 */
function chatNames({ table = chatTable(), release = false, corpus = true, backend = BACKEND, compare = false }) {
  const names = [], left = [];
  const acc = acceptance();
  for (const s of Object.values(table)) {
    if (chatSteps.BASE.includes(s.name)) continue;
    if (!s.inline && !(s.runs || []).includes(backend)) left.push({ step: s.name, why: `it does not run on the ${backend} backend` });
    else if (acc.steps.includes(s.name) && !compare) left.push({ step: s.name, why: 'it only takes pictures to compare with Claude Code\'s own panel, planned only by --acceptance on one system' });
    else if (acc.subset[s.name]) left.push({ step: s.name, why: `its pictures are among those of ${acc.subset[s.name].join(' and ')}` });
    else if (s.onlyPicked && !release) left.push({ step: s.name, why: 'it runs only where it is named, and the plan is not for a release' });
    else if (CORPUS_STEPS.test(s.name) && !corpus) left.push({ step: s.name, why: 'it reads the test corpus, and this system runs no step that does' });
    else names.push(s.name);
  }
  return { names, left };
}

/**
 * The chat window test's segments, before they are named: [{ kind, steps, seconds, tags }], `seconds` with the base
 * step's once. `split` says whether families with a tag keep apart from those without (TAGS), by tag.
 */
function chatSegments({ names, needs, est, base, corpusBase = base, limit, corpusLimit, most, split = new Set() }) {
  const makers = new Set(names.filter((n) => ccCompare.wanted(new Set([n]))));
  const items = familiesOf(names, needs).map((steps) => ({ steps,
    seconds: steps.reduce((t, n) => t + est[n].seconds, 0),
    kind: steps.some((n) => makers.has(n)) ? 'maker' : steps.some((n) => CORPUS_STEPS.test(n)) ? 'reader' : 'plain',
    tags: TAGS.filter((t) => t === 'build-id' && steps.some((n) => BUILD_ID.includes(n))) }));
  const order = new Map(names.map((n, i) => [n, i]));
  const longestFirst = (list) => [...list].sort((a, b) => b.seconds - a.seconds || order.get(a.steps[0]) - order.get(b.steps[0]));
  const apart = (seg, it) => [...split].some((t) => seg.tags.includes(t) !== it.tags.includes(t));
  const fits = (seg, it, cap) => !apart(seg, it) && seg.steps.length + it.steps.length <= most && seg.seconds + it.seconds <= cap;
  const fullest = (list, it, cap) => list.reduce((best, s) => (fits(s, it, cap) && (!best || s.seconds > best.seconds) ? s : best), null);
  const put = (seg, it) => { seg.steps.push(...it.steps); seg.seconds += it.seconds; for (const t of it.tags) if (!seg.tags.includes(t)) seg.tags.push(t); };
  const open = (list, kind, it) => { const fixed = kind === 'corpus' ? corpusBase : base; const seg = { kind, steps: [], seconds: fixed, fixed, tags: [] }; list.push(seg); put(seg, it); };
  const corpusSegs = [], chatSegs = [];
  for (const it of longestFirst(items.filter((x) => x.kind === 'maker'))) {
    const seg = fullest(corpusSegs, it, corpusLimit);
    if (seg) put(seg, it); else open(corpusSegs, 'corpus', it);
  }
  for (const it of longestFirst(items.filter((x) => x.kind === 'reader'))) {
    const seg = fullest(corpusSegs, it, corpusLimit) || corpusSegs.filter((s) => !apart(s, it)).reduce((low, s) => (!low || s.seconds < low.seconds ? s : low), null);
    if (seg) put(seg, it); else open(corpusSegs, 'corpus', it);
  }
  for (const it of longestFirst(items.filter((x) => x.kind === 'plain'))) {
    const seg = fullest(chatSegs, it, limit);
    if (seg) put(seg, it); else open(chatSegs, 'chat', it);
  }
  for (const s of [...corpusSegs, ...chatSegs]) s.steps.sort((a, b) => order.get(a) - order.get(b));
  return [...corpusSegs, ...chatSegs];
}

/** The core window test's segments, before they are named: [{ kind, steps, seconds, tags }] (coreSegments() above). */
function coreSegments({ how, t, est, outside, limit, most }) {
  if (how === 'none') return [];
  const total = t.names.reduce((s, n) => s + est[n].seconds, 0);
  if (how === 'whole') return [{ kind: 'core', steps: [...t.names], seconds: total + outside, fixed: outside, tags: [], whole: true }];
  const items = t.names.map((id, order) => ({ id, order, seconds: est[id].seconds, needs: t.needs[id] || [] }));
  for (let n = 1; n <= items.length; n++) {
    const shards = common.pack(items, n);
    if (common.longest(shards) + outside <= limit && shards.every((s) => s.ids.length <= most)) {
      return shards.filter((s) => s.ids.length).map((s) => ({ kind: 'core', steps: s.ids, seconds: s.seconds + outside, fixed: outside, tags: [] }));
    }
  }
  return items.map((x) => ({ kind: 'core', steps: [x.id], seconds: x.seconds + outside, fixed: outside, tags: [] }));
}

/* Names the segments: chat-01, corpus-01, core or core-01, look, and the run's own name; within a kind from the
   longest, then by their first steps' places. Gives each its pattern, options and the classes that can run it. */
function named(segs, classes, order) {
  const byKind = new Map();
  for (const s of segs) { if (!byKind.has(s.kind)) byKind.set(s.kind, []); byKind.get(s.kind).push(s); }
  const first = (s) => (order.has(s.steps[0]) ? order.get(s.steps[0]) : 0);
  const out = [];
  for (const [kind, list] of byKind) {
    const sorted = [...list].sort((a, b) => b.seconds - a.seconds || first(a) - first(b));
    sorted.forEach((s, i) => {
      const name = s.name || (sorted.length === 1 && (kind === 'core' || kind === 'look') ? kind : `${kind}-${String(i + 1).padStart(2, '0')}`);
      const runner = kind === 'core' || kind === 'look' ? 'core' : 'chat';
      const pattern = s.whole || s.run ? '' : common.exact(s.steps);
      const args = s.run ? [`--${s.run}`] : kind === 'look' ? ['--look'] : [];
      const env = pattern ? { [runner === 'core' ? 'AGENT_TOWER_UI_STEPS' : 'AGENT_TOWER_CHAT_UI_STEPS']: pattern } : {};
      out.push({ name, kind, runner, steps: s.steps, pattern, args, env, seconds: Math.round(s.seconds * 10) / 10, fixed: Math.round((s.fixed || 0) * 10) / 10, tags: s.tags,
        classes: classes.filter((c) => runs(c, s)).map((c) => c.name) });
    });
  }
  return out.sort((a, b) => b.seconds - a.seconds || (a.name < b.name ? -1 : 1));
}

/* ── the queue ── */

/* The queue of `segs` over the slots of `classes`, a class that runs `together` with its slots given to the groups as
   `split` says ({ class: { group: slots } }; a slot given to none takes nothing). With `alone` such a class's slots
   are as any other's: each segment is a job of its own. */
function queueOf(segs, classes, split, alone) {
  const slots = [];
  for (const c of classes) {
    const groups = c.together && !alone ? Object.keys(split[c.name]).flatMap((g) => Array(split[c.name][g]).fill(g)) : [];
    for (let k = 0; k < c.slots; k++) {
      slots.push({ name: `${c.name}-${k + 1}`, cls: c, group: c.together && !alone ? groups[k] || null : undefined, free: c.boot, segments: [], kinds: [], done: false });
    }
  }
  const takes = (slot, s) => runs(slot.cls, s) && (slot.group === undefined || slot.group === GROUPS[s.kind]);
  const left = [...segs];
  for (;;) {
    const open = slots.filter((x) => !x.done);
    if (!left.length || !open.length) break;
    const slot = open.reduce((best, x) => (x.free < best.free ? x : best));
    const i = left.findIndex((s) => takes(slot, s));
    if (i < 0) { slot.done = true; continue; }
    const [s] = left.splice(i, 1);
    /* A segment of a job already on the slot: the class's overhead is paid, and one with no options of its own joins
       the run of its kind when the job has one. */
    const joins = slot.group !== undefined && slot.segments.length > 0;
    const plain = !(s.args && s.args.length);
    const shared = joins && plain && slot.kinds.includes(s.kind) ? s.fixed || 0 : 0;
    const took = (s.seconds - shared) * slot.cls.speed + (joins ? 0 : slot.cls.overhead);
    slot.segments.push({ name: s.name, start: Math.round(slot.free * 10) / 10, end: Math.round((slot.free + took) * 10) / 10 });
    if (plain) slot.kinds.push(s.kind);
    slot.free += took;
  }
  const unplaced = left.map((s) => s.name);
  const used = slots.filter((x) => x.segments.length);
  const out = slots.map((x) => ({ name: x.name, class: x.cls.name, ...(x.group === undefined ? {} : { group: x.group }), segments: x.segments,
    end: x.segments.length ? x.segments[x.segments.length - 1].end : 0,
    busy: Math.round(x.segments.reduce((t, s) => t + s.end - s.start, 0) * 10) / 10 }));
  const slowest = out.reduce((best, x) => (x.end > best.end ? x : best), out[0] || { end: 0, name: '', segments: [] });
  return { slots: out, end: slowest.end, slowest: { slot: slowest.name, segments: slowest.segments.map((s) => s.name) },
    slotSeconds: Math.round(used.reduce((t, x) => t + x.free, 0) * 10) / 10,
    busySeconds: Math.round(out.reduce((t, x) => t + x.busy, 0) * 10) / 10, unplaced };
}

/*
 * How many slots of each class of `classes` that runs `together` go to each group, for the queue of `segs`:
 * { class: { group: slots } }, the groups in the order of GROUPS. A queue is better than another when fewer segments
 * are left to no slot, then when the ends of its slots, from the latest down and compared one by one, are earlier.
 * From no slot given, one slot at a time goes to the group, of a class with a slot still to give, that leaves the queue
 * best (the first class and group on a tie), while one leaves it better; then one slot at a time is taken back, the
 * one whose going leaves it best, while the queue still leaves as few segments to no slot and ends as early: the
 * slots it takes back only made slots end earlier that do not end last. The slots not given take nothing, and the
 * queue says so.
 */
function splitOf(segs, classes) {
  const order = [...new Set(Object.values(GROUPS))];
  const mine = classes.filter((c) => c.together);
  let split = Object.fromEntries(mine.map((c) => [c.name,
    Object.fromEntries(order.filter((g) => segs.some((s) => GROUPS[s.kind] === g && runs(c, s))).map((g) => [g, 0]))]));
  const score = (sp) => { const q = queueOf(segs, classes, sp, false); return [q.unplaced.length, ...q.slots.map((x) => x.end).sort((a, b) => b - a)]; };
  const better = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const x = a[i] || 0, y = b[i] || 0; if (x !== y) return x < y; } return false; };
  const moved = (sp, c, g, by) => ({ ...sp, [c]: { ...sp[c], [g]: sp[c][g] + by } });
  const given = (sp, c) => Object.values(sp[c.name]).reduce((t, n) => t + n, 0);
  /* The best of the splits `next` gives from the current one that `ok` takes, or null for none. */
  const step = (next, ok) => {
    let pick = null;
    for (const sp of next()) { const s = score(sp); if (ok(s) && (!pick || better(s, pick.score))) pick = { split: sp, score: s }; }
    return pick;
  };
  let now = score(split);
  const add = () => mine.filter((c) => given(split, c) < c.slots).flatMap((c) => Object.keys(split[c.name]).map((g) => moved(split, c.name, g, 1)));
  for (let p = step(add, (s) => better(s, now)); p; p = step(add, (s) => better(s, now))) ({ split, score: now } = p);
  const kept = (s) => s[0] === now[0] && s[1] === now[1];
  const back = () => mine.flatMap((c) => Object.keys(split[c.name]).filter((g) => split[c.name][g] > 0).map((g) => moved(split, c.name, g, -1)));
  for (let p = step(back, kept); p; p = step(back, kept)) ({ split } = p);
  return split;
}

/** The segments `segs`, longest first, handed out over the slots of `classes` as each slot is free: { slots, end, slowest,
    slotSeconds, busySeconds, unplaced, split }. The slots of a class that runs `together` are given to the groups by
    splitOf() (`split`), and each says its `group`; with `alone` (the steps runs left to be run alone) they are as any
    other's. */
function simulate(segs, classes, { alone = false } = {}) {
  if (alone || !classes.some((c) => c.together)) return queueOf(segs, classes, {}, alone);
  const split = splitOf(segs, classes);
  return { ...queueOf(segs, classes, split, false), split };
}

/* ── the plan ── */

/**
 * The plan of a whole run on `os`: { kind, os, options, records, factors, segments, queue, estimates, left }.
 * `paths` are the files and folders of the records, `config` the configuration of machines (or null), and the options
 * those of full-plan.js: `limit` and `corpusLimit` in minutes, `most`, `release`, `corpus`, `core`, `look`, `runs`.
 */
function plan({ os, paths = [], config = null, limit, corpusLimit = CORPUS_LIMIT, most = MOST, release = false, corpus, core, look,
  acceptance: compareOn = null, runs: ownRuns = ['restricted'], chat = chatTable(), coreTable = coreShards.table() }) {
  if (!SYSTEMS.includes(os)) throw new Error(`--os takes ${SYSTEMS.join(', ')}, not ${JSON.stringify(os)}`);
  if (compareOn !== null && !SYSTEMS.includes(compareOn)) throw new Error(`--acceptance takes ${SYSTEMS.join(', ')}, not ${JSON.stringify(compareOn)}`);
  const d = DEFAULTS[os];
  const opts = { limit: limit === undefined ? d.limit : limit, corpusLimit, most, release: !!release,
    corpus: corpus === undefined ? d.corpus : !!corpus, core: core === undefined ? d.core : core, look: look === undefined ? d.look : !!look,
    acceptance: compareOn, runs: [...ownRuns] };
  if (!['whole', 'split', 'none'].includes(opts.core)) throw new Error(`--core takes whole, split or none, not ${JSON.stringify(opts.core)}`);
  if (!(opts.limit > 0) || !(opts.corpusLimit > 0)) throw new Error('the limits of a segment take a number of minutes above 0');
  if (!Number.isInteger(opts.most) || opts.most < 1) throw new Error(`--most takes a whole number above 0, not ${JSON.stringify(opts.most)}`);
  for (const r of opts.runs) if (!chatSteps.RUNS.includes(r)) throw new Error(`--runs takes ${chatSteps.RUNS.join(', ')}, not ${JSON.stringify(r)}`);
  const classes = classesOf(config, os);

  const chatTimes = timesBySystem(paths, common.KINDS.chat);
  const coreTimes = timesBySystem(paths, common.KINDS.core);
  const { names, left } = chatNames({ table: chat, release: opts.release, corpus: opts.corpus, compare: compareOn === os });
  const needs = Object.fromEntries(Object.values(chat).map((s) => [s.name, s.needs]));
  const chatEst = estimate([...chatSteps.BASE, ...names, ...opts.runs], chatTimes.by, os);
  const coreEst = estimate(coreTable.names, coreTimes.by, os);
  const outside = outsideOn(coreTimes.outside, os, coreEst.factors);
  /* Families with a tag keep apart when some class cannot run that tag and another can. */
  const split = new Set(TAGS.filter((t) => classes.some((c) => c.cannot.includes(t)) && classes.some((c) => !c.cannot.includes(t))));
  /* The time a chat run spends before its first step, by the latest records that say it: a run that makes a corpus, one
     that does not, and each run of its own option; none when no record says it. */
  const makers = new Set(Object.keys(chat).filter((n) => ccCompare.wanted(new Set([n]))));
  const chatOutside = (pick) => outsideOn(Object.fromEntries(SYSTEMS.map((s) => [s, lastOutside(chatTimes.own[s].filter(pick))])), os, chatEst.factors, 0);
  const making = (r) => Object.keys(r.steps).some((n) => makers.has(n));
  const before = { chat: chatOutside((r) => r.run === 'steps' && !making(r)), corpus: chatOutside((r) => r.run === 'steps' && making(r)),
    ...Object.fromEntries(opts.runs.map((x) => [x, chatOutside((r) => r.run === x)])) };
  const base = chatSteps.BASE.reduce((s, n) => s + chatEst.estimates[n].seconds, 0);
  const segs = [
    ...chatSegments({ names, needs, est: chatEst.estimates, base: base + before.chat.seconds, corpusBase: base + before.corpus.seconds,
      limit: opts.limit * 60, corpusLimit: opts.corpusLimit * 60, most: opts.most, split }),
    ...opts.runs.map((r) => ({ kind: r === 'restricted' ? 'restricted' : 'chat', name: r, run: r, steps: [r], seconds: chatEst.estimates[r].seconds + before[r].seconds, fixed: before[r].seconds, tags: [] })),
    ...coreSegments({ how: opts.core, t: coreTable, est: coreEst.estimates, outside: outside.seconds, limit: opts.limit * 60, most: opts.most }),
  ];
  if (opts.look) {
    const lookEst = estimate(coreTable.names, Object.fromEntries(SYSTEMS.map((s) => [s, Object.keys(coreTimes.look[s]).length ? coreTimes.look[s] : coreTimes.by[s]])), os);
    const lookOutside = outsideOn(Object.fromEntries(SYSTEMS.map((s) => [s, coreTimes.lookOutside[s] !== null ? coreTimes.lookOutside[s] : coreTimes.outside[s]])), os, lookEst.factors);
    segs.push({ kind: 'look', steps: [...coreTable.names], seconds: coreTable.names.reduce((t, n) => t + lookEst.estimates[n].seconds, 0) + lookOutside.seconds, fixed: lookOutside.seconds, tags: [], whole: true });
  }
  const order = new Map([...names, ...coreTable.names].map((n, i) => [n, i]));
  const segments = named(segs, classes, order);
  const queue = simulate(segments, classes);
  const round = (e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, { ...v, seconds: Math.round(v.seconds * 10) / 10,
    ...(v.factor === undefined ? {} : { factor: Math.round(v.factor * 1000) / 1000 }) }]));
  const factorsOf = (f) => Object.fromEntries(Object.entries(f).map(([s, v]) => [`${s}->${os}`, { ...v, value: Math.round(v.value * 1000) / 1000 }]));
  return {
    kind: 'agent-tower-full-plan', os, options: opts, classes,
    records: { chat: chatTimes.records, core: coreTimes.records, skipped: [...chatTimes.skipped, ...coreTimes.skipped].map((s) => ({ file: s.file, why: s.why })) },
    factors: { chat: factorsOf(chatEst.factors), core: factorsOf(coreEst.factors) },
    segments, queue,
    estimates: { chat: round(chatEst.estimates), core: round(coreEst.estimates), outside: round({ outside }).outside, chatOutside: round(before) },
    left,
  };
}

/* ── the steps a run left to be run alone on another machine ── */

/* What a run writes of its failed steps run alone (test/vscode/chat/lib/reruns.js), and the folders of a results
   folder that hold none of a run's own. */
const RERUNS_FILE = 'reruns.json';
const RERUNS_SKIP = new Set(['rerun', 'node_modules', '.git', 'shots', 'failures', 'state', 'logs', 'vscode-logs', 'xdg']);

/* The kind and tags of a segment that runs `step` of the window test `runner` alone with `args`: those of the segment
   a plan of a whole run puts it in, so that it goes to a class of machine that can run it. */
function aloneKind(runner, step, args) {
  if (runner === 'core') return { kind: args.includes('--look') ? 'look' : 'core', tags: [] };
  const tags = BUILD_ID.includes(step) ? ['build-id'] : [];
  if (args.includes('--restricted')) return { kind: 'restricted', tags };
  return { kind: ccCompare.wanted(new Set([step])) || CORPUS_STEPS.test(step) ? 'corpus' : 'chat', tags };
}

/**
 * The plan of the steps that the runs whose results `paths` holds (folders searched for reruns.json, or such files)
 * did not run alone because they take too long alone (the `elsewhere` of an entry of notRerun): a segment each that
 * runs that step alone (`alone`, so that it runs none of its own failed steps alone again), handed out over the classes
 * of `config` for `os` as a plan of a whole run is, each a job of its own, on a class that runs `together` too. A step
 * two runs left, with the same options, is run once.
 * { kind, os, reruns, classes, segments, queue, read, skipped }: `read` the files read, `skipped` those that could not be.
 */
function rerunPlan({ os, paths = [], config = null }) {
  if (!SYSTEMS.includes(os)) throw new Error(`--os takes ${SYSTEMS.join(', ')}, not ${JSON.stringify(os)}`);
  const classes = classesOf(config, os);
  const read = [], skipped = [], left = new Map();
  for (const file of common.findRecords(paths, { name: RERUNS_FILE, skip: RERUNS_SKIP })) {
    let got;
    try { got = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { skipped.push({ file, why: `it cannot be read: ${e.message}` }); continue; }
    if (!got || !Array.isArray(got.notRerun)) { skipped.push({ file, why: 'it is not what a run writes into reruns.json' }); continue; }
    read.push(file);
    for (const r of got.notRerun) {
      const e = r && r.elsewhere;
      if (!e || !['chat', 'core'].includes(e.runner) || typeof e.step !== 'string' || !e.step) continue;
      const args = Array.isArray(e.args) ? e.args.map(String) : [];
      const key = JSON.stringify([e.runner, args, e.step]);
      if (!left.has(key)) left.set(key, { runner: e.runner, step: e.step, args, seconds: Number(e.seconds) > 0 ? Number(e.seconds) : 0, from: file });
    }
  }
  const segments = [...left.values()].sort((a, b) => b.seconds - a.seconds || (a.step < b.step ? -1 : a.step > b.step ? 1 : 0)).map((x, i) => {
    const { kind, tags } = aloneKind(x.runner, x.step, x.args);
    const pattern = common.exact([x.step]);
    return { name: `alone-${String(i + 1).padStart(2, '0')}`, kind, runner: x.runner, steps: [x.step], pattern, args: x.args,
      env: { [x.runner === 'core' ? 'AGENT_TOWER_UI_STEPS' : 'AGENT_TOWER_CHAT_UI_STEPS']: pattern }, seconds: Math.round(x.seconds * 10) / 10, tags,
      alone: true, from: x.from, classes: classes.filter((c) => runs(c, { kind, tags })).map((c) => c.name) };
  });
  return { kind: 'agent-tower-full-plan', os, reruns: true, classes, segments, queue: simulate(segments, classes, { alone: true }), read, skipped };
}

/** The lines that say rerunPlan() `p` for a reader. */
function rerunText(p) {
  const lines = [`steps to run alone on another machine, on ${p.os}: ${p.segments.length}, from ${p.read.length} reruns.json`
    + `${p.skipped.length ? `; not read: ${p.skipped.map((s) => `${s.file} (${s.why})`).join('; ')}` : ''}`];
  for (const s of p.segments) {
    lines.push(`  ${s.name.padEnd(9)} ${s.runner.padEnd(5)} ${s.kind.padEnd(10)} ${minutes(s.seconds).padStart(9)}  ${s.steps[0]}${s.args.length ? ` ${s.args.join(' ')}` : ''}`
      + `  on ${s.classes.join(', ') || 'no class'}`);
  }
  if (p.segments.length) lines.push(`queue: ends at ${minutes(p.queue.end)} on ${p.queue.slowest.slot || 'no slot'}`);
  if (p.queue.unplaced.length) lines.push(`no class of machine can run: ${p.queue.unplaced.join(', ')}`);
  return lines;
}

/* ── the summary ── */

const minutes = (s) => `${(Math.round(s / 6) / 10).toFixed(1)} min`;

/** The lines that say plan `p` for a reader. */
function text(p) {
  const lines = [];
  const count = (e) => Object.values(e).reduce((m, v) => ({ ...m, [v.from]: (m[v.from] || 0) + 1 }), {});
  const said = (c) => ['own', 'other', 'similar', 'default'].filter((k) => c[k]).map((k) => `${c[k]} ${k}`).join(', ') || 'none';
  lines.push(`plan of a whole run on ${p.os}: ${p.segments.length} segments; limits ${p.options.limit} min, corpus ${p.options.corpusLimit} min, ${p.options.most} steps; `
    + `${p.options.release ? 'for a release' : 'not for a release'}; core window test: ${p.options.core}${p.options.look ? ', and a look run' : ''}`
    + `${p.options.acceptance ? `; the comparison with Claude Code's own panel on ${p.options.acceptance}` : ''}`);
  lines.push(`records: chat ${SYSTEMS.map((s) => `${s} ${p.records.chat[s]}`).join(', ')}; core ${SYSTEMS.map((s) => `${s} ${p.records.core[s]}`).join(', ')}`
    + `${p.records.skipped.length ? `; not read: ${p.records.skipped.length}` : ''}`);
  for (const [k, f] of Object.entries(p.factors.chat)) lines.push(`  factor ${k}: ${f.value} (${f.from === 'records' ? `median of ${f.steps} steps` : 'default'})`);
  lines.push(`step times: chat ${said(count(p.estimates.chat))}; core ${said(count(p.estimates.core))}; outside a core run ${Math.round(p.estimates.outside.seconds)} s (${p.estimates.outside.from}); before the first step of a chat run ${Object.entries(p.estimates.chatOutside).map(([k, v]) => `${k} ${Math.round(v.seconds)} s (${v.from})`).join(', ')}`);
  if (p.left.length) lines.push(`left out: ${p.left.map((l) => l.step).join(', ')}`);
  lines.push('segments:');
  for (const s of p.segments) {
    lines.push(`  ${s.name.padEnd(12)} ${s.kind.padEnd(10)} ${minutes(s.seconds).padStart(9)}  ${String(s.steps.length).padStart(3)} steps${s.tags.length ? ` [${s.tags.join(', ')}]` : ''}`
      + `${s.args.length ? ` ${s.args.join(' ')}` : ''}  on ${s.classes.join(', ') || 'no class'}`);
  }
  lines.push(`queue: ends at ${minutes(p.queue.end)} on ${p.queue.slowest.slot || 'no slot'} (${p.queue.slowest.segments.join(', ')}); `
    + `slot time ${minutes(p.queue.slotSeconds)}, busy ${minutes(p.queue.busySeconds)}`);
  for (const [c, groups] of Object.entries(p.queue.split || {})) {
    const given = Object.values(groups).reduce((t, n) => t + n, 0), all = (p.classes.find((x) => x.name === c) || { slots: given }).slots;
    lines.push(`  ${c} runs each slot's segments as one job: ${Object.entries(groups).map(([g, n]) => `${n} ${g}`).join(', ') || 'none'}${all > given ? `; ${all - given} take nothing` : ''}`);
  }
  for (const s of p.queue.slots) {
    lines.push(`  ${(s.group === undefined ? s.name : `${s.name} ${s.group || '-'}`).padEnd(16)} ${minutes(s.end).padStart(9)}  ${s.segments.map((x) => x.name).join(' ') || '-'}`);
  }
  if (p.queue.unplaced.length) lines.push(`no class of machine can run: ${p.queue.unplaced.join(', ')}`);
  return lines;
}

/** The configuration of machines at `file`, or null for none. */
function readConfig(file) {
  if (!file) return null;
  try { return JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')); } catch (e) { throw new Error(`--machines ${file} cannot be read: ${e.message}`); }
}

module.exports = { SYSTEMS, DEFAULTS, ACCEPTANCE_OS, acceptance, CORPUS_LIMIT, MOST, FACTOR, MIN_COMMON, FLOOR, DEFAULT_STEP, DEFAULT_OUTSIDE, CORPUS_STEPS, BUILD_ID, KINDS, TAGS, GROUPS,
  classesOf, timesBySystem, ratio, estimate, familiesOf, chatNames, chatSegments, coreSegments, simulate, splitOf, plan, text, readConfig,
  RERUNS_FILE, aloneKind, rerunPlan, rerunText };
