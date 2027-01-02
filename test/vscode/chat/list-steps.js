// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * node test/vscode/chat/list-steps.js [--real [--opencode 1|2]] [--restricted | --steward | --title-order] [--corpus]
 *   [--steps <pattern>] [--dir <chat test folder>]
 * node test/vscode/chat/list-steps.js --all [--dir <chat test folder>]
 *
 * Lists the steps test/vscode/chat/run.js would start, in the order it starts them, each with the steps it needs,
 * without starting VS Code: the fake backend by default, --real the real one (OpenCode 2 unless --opencode 1), and
 * --steps a pattern as AGENT_TOWER_CHAT_UI_STEPS would give it. A step that run.js starts inside a block whose
 * condition reads the window at run time is listed as if that condition held, with the condition after it ("if chat").
 * --all lists every run, each with every step's name as a pattern of its own and a few wider patterns: its output
 * before and after a change to how the steps are kept must be the same, line for line.
 *
 * It reads run.js through lib/step-source.js and the steps through lib/steps.js of --dir (by default this folder),
 * so it lists an older checkout's steps too.
 */
const fs = require('fs');
const path = require('path');
const { sites } = require('./lib/step-source');

/* run.js's sites by folder, read again when its text changes. */
const READ = new Map();
const RUN_GLOBALS = { process, Number, String, Boolean, Math, JSON, Object, Array, Date };

/* `expr` evaluated with `scope`'s names; any other name the expression reads counts as true and is added to
   `assumed`. The await in front of a step() in it goes: scope's step() answers at once. */
function holds(expr, scope, assumed) {
  expr = String(expr).replace(/\bawait\s+(?=step\s*\()/g, '');
  const proxy = new Proxy({}, {
    has: (_, k) => typeof k === 'string',
    get: (_, k) => {
      if (k === Symbol.unscopables) return undefined;
      if (Object.prototype.hasOwnProperty.call(scope, k)) return scope[k];
      if (Object.prototype.hasOwnProperty.call(RUN_GLOBALS, k)) return RUN_GLOBALS[k];
      assumed.add(k);
      return true;
    },
  });
  // eslint-disable-next-line no-new-func
  return !!Function('scope', `with (scope) { return (${expr}); }`)(proxy);
}

/*
 * The steps run.js of `dir` starts for one run: `real` and `line` (OpenCode's version) as the backend gives them, `run`
 * '' or one of the runs of an option of their own, `pattern` the text of AGENT_TOWER_CHAT_UI_STEPS. Each entry is
 * { name, needs, assumed }.
 */
async function plan(dir, { real = false, line = 2, run = '', pattern = '', corpus = false } = {}) {
  const S = require(path.join(dir, 'lib', 'steps.js'));
  const picked = S.chosen(pattern, run);
  if (picked && !picked.size) return [];
  const needsOf = (name) => (S.NEEDS[name] || []);
  if (run) return [{ name: run, needs: [], assumed: [] }];
  const text = fs.readFileSync(path.join(dir, 'run.js'), 'utf8');
  if (!READ.has(dir) || READ.get(dir).text !== text) READ.set(dir, { text, sites: sites(text) });
  const taken = (name) => !picked || picked.has(name);
  const scope = { real, line, picked, RUN: run, CORPUS: corpus ? 'corpus' : '', corpus: corpus ? {} : null, step: taken };
  const out = [];
  /* The steps with files run through lib/steps.js's own runner(), each run() left out. */
  const files = S.runner && S.runner({
    step: (name) => { if (!taken(name)) return false; out.push({ name, needs: needsOf(name), assumed: [] }); return true; },
    real, picked, context: {},
    steps: Object.fromEntries(Object.entries(S.STEPS).map(([n, m]) => [n, { ...m, run: async () => {} }])),
  });
  const read = READ.get(dir).sites;
  const first = read.find((x) => x.kind === 'step');
  const top = first ? first.blocks.length : 0;
  for (const s of read) {
    if (s.kind === 'before' || s.kind === 'rest') {
      if (!files) throw new Error(`run.js:${s.line}: stepFiles.${s.kind}() without a runner in lib/steps.js`);
      await (s.kind === 'before' ? files.before(s.name) : files.rest());
      continue;
    }
    if (s.form === 'other' || s.cond === null) throw new Error(`run.js:${s.line}: step('${s.name}') is not the last test of an if, nor a statement of its own`);
    const assumed = new Set();
    let runs = true;
    for (const b of s.blocks.slice(top)) {
      if (b.kind === 'if') runs = runs && holds(b.cond, scope, assumed);
      else if (b.kind === 'else') runs = runs && !holds(b.cond, scope, assumed);
      else if (b.kind === 'catch') runs = false;
      else if (b.kind !== 'try' && b.kind !== 'finally' && b.kind !== 'block') throw new Error(`run.js:${s.line}: step('${s.name}') is inside a ${b.what} block`);
    }
    if (runs && s.cond) runs = holds(s.cond, scope, assumed);
    if (runs && taken(s.name)) out.push({ name: s.name, needs: needsOf(s.name), assumed: [...assumed] });
  }
  return out;
}

const RUNS = [
  { title: 'fake backend', opts: {} },
  { title: 'fake backend, --corpus', opts: { corpus: true } },
  { title: 'real backend, OpenCode 2', opts: { real: true, line: 2 } },
  { title: 'real backend, OpenCode 1', opts: { real: true, line: 1 } },
  { title: '--restricted', opts: { run: 'restricted' } },
  { title: '--steward', opts: { run: 'steward', real: true, line: 2 } },
  { title: '--title-order', opts: { run: 'title-order' } },
];
const WIDE = ['', '.', 'restricted', 'steward', 'title-order', '^gap-', 'tab-switch', '^fork$', '^reload$', '^cx-', '^claude-', 'corpus',
  'compare', 'typing-lag', 'host-handover', 'official', '-steady$', 'no-such-step'];

const said = (list) => list.map((x) => `  ${x.name}${x.needs.length ? `  needs ${x.needs.join(', ')}` : ''}${x.assumed.length ? `  if ${x.assumed.join(', ')}` : ''}`);

async function all(dir) {
  const S = require(path.join(dir, 'lib', 'steps.js'));
  const lines = [];
  for (const r of RUNS) {
    const patterns = [...WIDE, ...(r.opts.run ? [] : Object.keys(S.NEEDS).map((n) => `^${n}$`))];
    for (const pattern of patterns) {
      const got = await plan(dir, { ...r.opts, pattern });
      lines.push(`== ${r.title}; AGENT_TOWER_CHAT_UI_STEPS=${pattern}: ${got.length} step(s)`, ...said(got));
    }
  }
  return lines;
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name, d = '') => { const i = args.indexOf(name); if (i < 0) return d; const v = args[i + 1] || ''; args.splice(i, 2); return v; };
  const has = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
  const dir = path.resolve(flag('--dir', __dirname));
  if (has('--all')) {
    process.stdout.write(`${(await all(dir)).join('\n')}\n`);
  } else {
    const real = has('--real');
    const line = Number(flag('--opencode', '2'));
    const run = has('--restricted') ? 'restricted' : has('--steward') ? 'steward' : has('--title-order') ? 'title-order' : '';
    const corpus = has('--corpus');
    const pattern = flag('--steps', process.env.AGENT_TOWER_CHAT_UI_STEPS || '');
    if (args.length) { console.error(`unknown arguments: ${args.join(' ')}`); process.exit(2); }
    const got = await plan(dir, { real, line, run, pattern, corpus });
    process.stdout.write(`${[`${got.length} step(s)`, ...said(got)].join('\n')}\n`);
  }
}

if (require.main === module) main().catch((e) => { console.error((e && e.stack) || e); process.exitCode = 1; });

module.exports = { plan, all, RUNS };
