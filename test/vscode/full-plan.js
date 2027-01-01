// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Usage: node test/vscode/full-plan.js --os linux|win32|darwin [--times <file or folder>]... [--machines <config.json>]
 *          [--limit <minutes>] [--corpus-limit <minutes>] [--most <steps>] [--release] [--corpus | --no-corpus]
 *          [--core whole|split|none] [--look | --no-look] [--acceptance [<os>]] [--runs <name,name>] [--out <plan.json>] [--text]
 *        node test/vscode/full-plan.js --os linux|win32|darwin --reruns-from <results folder>... [--machines <config.json>]
 *          [--out <plan.json>] [--text]
 *
 * Plans a whole run of the window tests on one system (lib/full-plan.js): the chat window test's steps and the core
 * window test's cut into segments, one run of a runner each, and the segments handed out from one queue over the
 * classes of machine --machines describes. It runs nothing and opens no window.
 *
 *   --times         the records of step times (step-times.json) of earlier runs: files, or folders searched past their
 *                   rerun/ folders; each may be given more than once, or several in one separated as in PATH
 *   --machines      the classes of machine, { classes: [{ name, slots, speed, overhead, boot, cannot, together }] }, or one
 *                   such by system ({ linux: { classes }, … }); with none, one slot that runs anything. A class with
 *                   together: true runs each slot's segments in one job, and the plan chooses how many of its slots run
 *                   corpus, chat, core or look segments (lib/full-plan.js simulate())
 *   --limit         the most a chat or core segment is expected to take, in minutes (30; 25 on macOS)
 *   --corpus-limit  the same for a segment that makes a conversation corpus (25)
 *   --most          the most steps a segment names (19)
 *   --release       the plan is for a release: the steps that run only where they are named are named
 *   --corpus, --no-corpus  whether the steps that read the test corpus run (on by default, off on macOS)
 *   --core          the core window test in one segment, cut into segments, or not at all (split on macOS, none on
 *                   Linux and Windows); --core whole on Linux plans it beside the look run
 *   --look, --no-look  whether a --look run of the core window test is planned, in one segment (on by default on Linux)
 *   --acceptance    a plan of the comparison with Claude Code's own panel: the steps that only take pictures for it
 *                   (the cc-probe steps, and the cc-compare steps but one whose pictures another takes) are named, and
 *                   only on the system given (linux when none is); with no --acceptance no plan names them
 *   --runs          the runs of the chat window test with an option of their own to plan (restricted)
 *   --out           where to write the plan, as JSON; without it the plan goes to standard output
 *   --text          print a summary for a reader to standard output, in place of the JSON
 *   --reruns-from   in place of a plan of a whole run, a plan of the steps that runs left to be run alone on another
 *                   machine: the runs whose results are in these folders (searched for reruns.json, past their rerun/
 *                   folders; or such files), each failed step whose time alone was above 10 minutes, which its run did
 *                   not run alone itself (test/vscode/chat/lib/reruns.js). Each is a segment of its own, marked to run
 *                   that step alone, that its runner takes as any other; the other options of a plan do not apply
 *
 * A segment of the plan runs with its runner given --plan-file <plan.json> --segment <name>: test/vscode/chat/run.js for
 * a segment whose runner is chat, test/vscode/run.js for one whose runner is core. The same records, configuration and
 * options always give the same plan. A command line it cannot read is said in one line, with exit status 2.
 */
const fs = require('fs');
const path = require('path');
const full = require('./lib/full-plan');

function parseArgs(argv) {
  const o = { times: [], reruns: [], text: false };
  const value = (i, k) => { if (i + 1 >= argv.length) throw new Error(`${k} takes a value`); return argv[i + 1]; };
  const num = (v, k) => { const n = Number(v); if (!Number.isFinite(n)) throw new Error(`${k} takes a number, not ${JSON.stringify(v)}`); return n; };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    switch (k) {
      case '--os': o.os = value(i, k); i++; break;
      case '--times': o.times.push(...value(i, k).split(path.delimiter).filter(Boolean)); i++; break;
      case '--machines': o.machines = value(i, k); i++; break;
      case '--limit': o.limit = num(value(i, k), k); i++; break;
      case '--corpus-limit': o.corpusLimit = num(value(i, k), k); i++; break;
      case '--most': o.most = num(value(i, k), k); i++; break;
      case '--release': o.release = true; break;
      case '--corpus': o.corpus = true; break;
      case '--no-corpus': o.corpus = false; break;
      case '--core': o.core = value(i, k); i++; break;
      case '--look': o.look = true; break;
      case '--no-look': o.look = false; break;
      case '--acceptance': o.acceptance = full.SYSTEMS.includes(argv[i + 1]) ? argv[++i] : full.ACCEPTANCE_OS; break;
      case '--runs': o.runs = value(i, k).split(',').map((s) => s.trim()).filter(Boolean); i++; break;
      case '--out': o.out = value(i, k); i++; break;
      case '--text': o.text = true; break;
      case '--reruns-from': o.reruns.push(...value(i, k).split(path.delimiter).filter(Boolean)); i++; break;
      default: throw new Error(`no option ${JSON.stringify(k)}; see the head of test/vscode/full-plan.js`);
    }
  }
  if (!o.os) throw new Error('--os linux|win32|darwin is needed');
  return o;
}

function main(argv) {
  const o = parseArgs(argv);
  if (o.reruns.length) {
    const r = full.rerunPlan({ os: o.os, paths: o.reruns, config: full.readConfig(o.machines) });
    const json = `${JSON.stringify(r, null, 1)}\n`;
    if (o.out) fs.writeFileSync(path.resolve(o.out), json);
    if (o.text) console.log(full.rerunText(r).join('\n'));
    else if (!o.out) process.stdout.write(json);
    return;
  }
  const p = full.plan({ os: o.os, paths: o.times, config: full.readConfig(o.machines), limit: o.limit, corpusLimit: o.corpusLimit, most: o.most,
    release: o.release, corpus: o.corpus, core: o.core, look: o.look, acceptance: o.acceptance || null, ...(o.runs ? { runs: o.runs } : {}) });
  const json = `${JSON.stringify(p, null, 1)}\n`;
  if (o.out) fs.writeFileSync(path.resolve(o.out), json);
  if (o.text) console.log(full.text(p).join('\n'));
  else if (!o.out) process.stdout.write(json);
}

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(`test/vscode/full-plan.js: ${e.message}`); process.exitCode = 2; }
}

module.exports = { parseArgs, main };
