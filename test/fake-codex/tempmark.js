// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answer for the window step of a temporary conversation's hourglass
 * (test/vscode/chat/lib/temp-mark.js), loaded through FAKE_CODEX_EXTRA:
 *   "tempmark retitle <title>"   the conversation renames itself from its shell, as Codex conversations do: a command
 *                                that runs the work plan plugin's retitle.js with Node, the title on standard input and
 *                                the thread's id in CODEX_THREAD_ID; the window that has it open sees the command, takes
 *                                the request and renames the conversation; the turn ends with what retitle.js printed
 */
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const SCRIPT = path.join(ROOT, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks', 'retitle.js');
/* The plugin's data folder, where the window reads Codex's rename requests (chat/src/host/engine-source.js planDirFor). */
const dataDir = () => path.join(process.env.CODEX_HOME || path.join(require('os').homedir(), '.codex'), 'plugins', 'data', 'agent-work-plan-agent-tower');
/* The agent retitle.js names in its request and the variable it reads the conversation from: plan_agent.AGENT and
   SELF_ENV in shared/plugin/codex/plan_agent.js. */
const AGENT = 'Codex';
const ENV = 'CODEX_THREAD_ID';
const quote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

/* { out, code }: what retitle.js printed renaming thread `threadId` to `title`, and its exit status. */
function retitle(title, threadId) {
  return new Promise((resolve) => {
    let out = '';
    let p;
    try {
      p = spawn(process.execPath, [SCRIPT, dataDir()], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', [ENV]: threadId }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) { resolve({ out: `retitle.js did not start: ${e.message}`, code: 1 }); return; }
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('error', (e) => resolve({ out: `retitle.js did not start: ${e.message}`, code: 1 }));
    p.on('close', (code) => resolve({ out: out.trim() || 'retitle.js printed nothing', code: code == null ? 1 : code }));
    p.stdin.end(`${title}\n`);
  });
}

function handle(method, params, fake) {
  if (method !== 'turn/start') return false;
  const text = ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  const m = /^tempmark retitle (.+)$/.exec(text.trim());
  if (!m) return false;
  const title = m[1].trim();
  const threadId = params.threadId;
  const turnId = `turn-tempmark-${fake.uuid()}`;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const n = (name, p) => fake.send({ method: name, params: { threadId, turnId, ...p } });
  const command = `node ${quote(SCRIPT)} ${quote(dataDir())} <<'EOF'\n${title}\nEOF`;
  const item = { type: 'commandExecution', id: `cm-${fake.uuid()}`, command, cwd: (params && params.cwd) || '/w', status: 'inProgress', commandActions: [],
    aggregatedOutput: null, exitCode: null, durationMs: null, processId: null, source: 'agent' };
  setImmediate(async () => {
    n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    n('item/started', { item, startedAtMs: Date.now() });
    /* Give the window time to see the command before retitle.js writes the request. */
    await new Promise((r) => setTimeout(r, 300));
    const at = Date.now();
    const r = await retitle(title, threadId);
    n('item/completed', { item: { ...item, status: r.code === 0 ? 'completed' : 'failed', aggregatedOutput: r.out, exitCode: r.code, durationMs: Date.now() - at }, completedAtMs: Date.now() });
    n('item/started', { item: { type: 'agentMessage', id: 'm-tempmark', text: '' }, startedAtMs: Date.now() });
    n('item/completed', { item: { type: 'agentMessage', id: 'm-tempmark', text: r.out }, completedAtMs: Date.now() });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
  });
  return true;
}

module.exports = { handle, retitle, SCRIPT, dataDir, AGENT, ENV };
