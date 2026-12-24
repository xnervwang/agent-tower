// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * test/parts/99c-test-corpus.js when what it waits for does not come. The part runs in a process of its own on a
 * stand-in of the repository, with AGENT_TOWER_CORPUS_STEP_SECONDS as the limit of each step that waits:
 *
 *   list      the Claude Code engine's listSessions() never settles
 *   dispose   its dispose() never settles
 *   reader    the child process that reads opencode.db with node:sqlite does not end: a module NODE_OPTIONS loads
 *             into each Node process blocks the thread of the one whose arguments name opencode.db (for two minutes,
 *             so that it ends itself after the check)
 *
 * Each time the part fails once, naming the step it was waiting in, and comes back, well before the run's own limit
 * for a part would. Without these limits it waits for good; here the process is ended after GUARD_MS.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const STEP_SECONDS = 5;
const GUARD_MS = 45000;

module.exports = ({ eq, tmp, root }) => {
  const harness = path.join(tmp('corpus-stuck-harness'), 'run-part.js');
  fs.writeFileSync(harness, `'use strict';
const fs = require('fs');
const path = require('path');
const [root, scratch] = process.argv.slice(2);
let n = 0;
const line = (s) => process.stdout.write(s + '\\n');
const api = {
  root,
  ok: (m) => line('  ok    ' + m),
  bad: (m) => line('  FAIL  ' + m),
  note: (m) => line('  note  ' + m),
  eq: (g, w, m) => { const a = JSON.stringify(g), b = JSON.stringify(w); line(a === b ? '  ok    ' + m : '  FAIL  ' + m + ': got ' + a + ', want ' + b); },
  tmp: (name = 'd') => { const d = path.join(scratch, (++n) + '-' + name); fs.mkdirSync(d, { recursive: true }); return d; },
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
};
Promise.resolve().then(() => require(path.join(root, 'test', 'parts', '99c-test-corpus.js'))(api))
  .then(() => line('part ended'), (e) => line('part threw: ' + ((e && e.stack) || e)))
  .then(() => process.stdout.write('', () => process.exit(0)));
`);
  const engine = `'use strict';
const real = require(${JSON.stringify(path.join(root, 'src', 'engines', 'claude', 'index.js'))});
const never = () => { setInterval(() => {}, 1000); return new Promise(() => {}); };
module.exports = { ...real, createEngine(ctx) {
  const e = real.createEngine(ctx);
  if (process.env.CORPUS_STUCK === 'list') e.listSessions = never;
  if (process.env.CORPUS_STUCK === 'dispose') { const let_go = e.dispose; e.dispose = () => { let_go(); return never(); }; }
  return e;
} };
`;
  const blocker = path.join(tmp('corpus-stuck-blocker'), 'block-reader.js');
  fs.writeFileSync(blocker, `'use strict';
if (process.argv.some((a) => /opencode\\.db$/.test(a))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120000);
`);
  const cases = [
    { name: 'list', own: { 'src/engines/claude/index.js': engine },
      step: /^stuck: listing alpha's Claude Code conversations through the engine \(listSessions\) did not finish within 5 s; the checks after it did not run$/ },
    { name: 'dispose', own: { 'src/engines/claude/index.js': engine },
      step: /^stuck: letting go of the Claude Code engine \(dispose\) did not finish within 5 s; the checks after it did not run$/ },
    { name: 'reader', own: {}, env: { NODE_OPTIONS: `--require ${JSON.stringify(blocker)}` },
      step: /^stuck: reading opencode\.db in a child process with node:sqlite( and --experimental-sqlite)? did not finish within 5 s; the checks after it did not run$/ },
  ];
  for (const c of cases) {
    const repo = standIn(root, path.join(tmp(`corpus-stuck-${c.name}`), 'repo'), c.own);
    const env = { ...process.env, AGENT_TOWER_CORPUS_STEP_SECONDS: String(STEP_SECONDS), CORPUS_STUCK: c.name, ...(c.env || {}) };
    delete env.AGENT_TOWER_CORPUS_CODEX;
    delete env.AGENT_TOWER_CORPUS_OPENCODE;
    const t0 = Date.now();
    const r = cp.spawnSync(process.execPath, [harness, repo, tmp(`corpus-stuck-${c.name}-scratch`)], { encoding: 'utf8', env, timeout: GUARD_MS, killSignal: 'SIGKILL' });
    const lines = String(r.stdout || '').split('\n');
    const failed = lines.filter((l) => /^ {2}FAIL {2}/.test(l)).map((l) => l.replace(/^ {2}FAIL {2}/, ''));
    eq([r.status, lines.includes('part ended'), failed.length, c.step.test(failed[0] || ''), Date.now() - t0 < GUARD_MS],
      [0, true, 1, true, true],
      `${c.name}: the part fails once, naming the step it waited in, and comes back (FAIL lines ${JSON.stringify(failed)}, after ${Math.round((Date.now() - t0) / 1000)} s)`);
  }
};

/* A stand-in of the repository at `dest`: each entry of `root` linked there, but the files `own` names (paths under the
   root, with forward slashes), which are written with the contents it gives, in folders made for them. */
function standIn(root, dest, own) {
  const link = (from, to) => {
    if (fs.statSync(from).isDirectory()) fs.symlinkSync(from, to, 'junction');
    else if (process.platform === 'win32') fs.copyFileSync(from, to);
    else fs.symlinkSync(from, to);
  };
  const fill = (rel) => {
    fs.mkdirSync(path.join(dest, rel), { recursive: true });
    for (const name of fs.readdirSync(path.join(root, rel))) {
      const r = rel ? `${rel}/${name}` : name;
      if (Object.prototype.hasOwnProperty.call(own, r)) fs.writeFileSync(path.join(dest, r), own[r]);
      else if (Object.keys(own).some((f) => f.startsWith(`${r}/`))) fill(r);
      else link(path.join(root, r), path.join(dest, r));
    }
  };
  fill('');
  return dest;
}
