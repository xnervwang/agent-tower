// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Archive Closed Rows: the closed rows of a conversation's work plan moved to the archive beside it now, rather than a
 * day after they closed (src/workplan.js, plan_common.closed_file in the plugins). The move is the plugin's own, its
 * `plan-row.js PLAN archive`, run with the copy of the plugin of the conversation's agent that this extension ships
 * (chat/<engine>-plugin/agent-work-plan/hooks/). That command holds the plan's lock from its read through its write, as
 * every change of a row does, so a change another process makes meanwhile waits for it and is not lost, and it leaves
 * the same placeholders with the same numbers. Nothing here reads or writes a plan itself.
 *
 * Only a plan in its agent's own plan folder (a source's planDir()) is archived: while another copy of the plugin keeps
 * the plans, they are that copy's (chat/src/host/engine-source.js plansFrom), and nothing here writes there.
 *
 * No editor API here: the tests load this file directly.
 */
const childProcess = require('child_process');
const path = require('path');
const registry = require('./engines/registry');

/* The plan's lock is waited for for at most 11 seconds (plan_common LOCK_WAIT); a command still running well after that
   is stuck and is ended. */
const TIMEOUT_MS = 30000;
/* What is kept of what the command says, for a notification. */
const MAX_SAID = 400;

/* The plan-row.js of the plugin of the agent whose conversations have source id `sourceId`, as this extension ships it
   under `root`, or '' for a source with no work plan plugin here. */
function scriptFor(sourceId, root = path.join(__dirname, '..')) {
  const engine = registry.byId(registry.engineOfSource(sourceId));
  if (!engine || !engine.workPlan) return '';
  return path.join(root, 'chat', `${engine.id}-plugin`, 'agent-work-plan', 'hooks', 'plan-row.js');
}

/* Whether the plan `file` is directly in `planDir`, the folder its agent's own plugin keeps plans in. Letter case does
   not count where the file system ignores it. */
function inOwnFolder(file, planDir, platform = process.platform) {
  if (typeof file !== 'string' || !file || typeof planDir !== 'string' || !planDir) return false;
  const fold = platform === 'win32' || platform === 'darwin' ? (s) => s.toLowerCase() : (s) => s;
  return fold(path.resolve(path.dirname(file))) === fold(path.resolve(planDir));
}

/* How many rows the command says it moved, from its first line ("moved 3 closed rows to the archive: 1, 4.2"), 0 for
   "moved no rows: ...", or null for anything else. */
function movedOf(text) {
  const line = String(text || '').split('\n')[0];
  if (/^moved no rows\b/.test(line)) return 0;
  const m = /^moved (\d+) closed rows? to the archive\b/.exec(line);
  return m ? Number(m[1]) : null;
}

/* How many rows `archive` would move from `nodes`, a plan's rows as src/workplan.js readPlanAt() gives them: every row of
   each subtree whose rows are all done or dropped and that is not archived already. */
function toArchive(nodes) {
  const closed = (n) => n.state === 'done' || n.state === 'dropped';
  const rows = (n) => 1 + (n.children || []).reduce((k, c) => k + (c.archived ? 0 : rows(c)), 0);
  const whole = (n) => closed(n) && (n.children || []).every((c) => c.archived || whole(c));
  return (nodes || []).reduce((k, n) => k + (!n || n.archived ? 0 : whole(n) ? rows(n) : toArchive(n.children)), 0);
}

/*
 * Runs `script` (scriptFor()) on the plan `file` with `archive`, on Node: `execPath`, run as Node when `electron` (VS
 * Code's own program, which then needs ELECTRON_RUN_AS_NODE=1). Resolves to { outcome, moved, said }, never rejects:
 *   moved     rows were moved; `moved` is how many, or null when the command did not say
 *   none      there was nothing to move, and nothing was written
 *   refused   the command wrote nothing and said why in `said` (no plan there, the plan or its archive does not parse,
 *             a later format, work plans switched off, the lock not taken)
 *   failed    it could not be run, or ended some other way; `said` says how
 */
function archiveClosed({ script, file, execPath = process.execPath, electron = !!process.versions.electron, env = process.env,
  timeoutMs = TIMEOUT_MS, spawn = childProcess.spawn } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(Object.assign(r, { said: String(r.said || '').trim().slice(0, MAX_SAID) })); } };
    if (!script || !file) { finish({ outcome: 'failed', moved: null, said: 'no plan or no plan command' }); return; }
    let child;
    try {
      child = spawn(execPath, [script, file, 'archive'], { env: Object.assign({}, env, electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
        stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) { finish({ outcome: 'failed', moved: null, said: (e && e.message) || String(e) }); return; }
    let out = '', err = '';
    if (child.stdout) child.stdout.on('data', (d) => { out += d; });
    if (child.stderr) child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => {
      try { child.kill(); } catch (_) { /* gone */ }
      finish({ outcome: 'failed', moved: null, said: `the plan command did not end within ${Math.round(timeoutMs / 1000)} seconds` });
    }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); finish({ outcome: 'failed', moved: null, said: (e && e.message) || String(e) }); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) {
        const moved = movedOf(out);
        finish({ outcome: moved === 0 ? 'none' : 'moved', moved, said: out });
      } else if (code === 1 && err.trim()) finish({ outcome: 'refused', moved: null, said: err });
      else finish({ outcome: 'failed', moved: null, said: err || (signal ? `ended by ${signal}` : `exit status ${code}`) });
    });
  });
}

module.exports = { scriptFor, inOwnFolder, movedOf, toArchive, archiveClosed, TIMEOUT_MS };
