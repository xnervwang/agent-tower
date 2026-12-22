// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answer for the window step of a conversation that renames itself from a shell
 * (test/vscode/chat/lib/retitle-shells.js), loaded through FAKE_CODEX_EXTRA:
 *   "retitle-line powershell <title>"   the conversation runs the work plan plugin's retitle.js with Node as Codex runs a
 *                                       command on Windows: Windows PowerShell with -Command and the script, the title
 *                                       in a here-string piped into retitle.js
 *   "retitle-line bash <title>"         as Codex runs one on Linux and macOS: /bin/bash -lc and the script, the title in
 *                                       a here-document
 * The command's item holds those words joined into the line Codex's app-server reports (command-line.js). The window
 * that has the conversation open reads the script out of the line as that shell reads it, on any system, takes the
 * request and renames the conversation. retitle.js runs as in tempmark.js, and the turn ends with what it printed.
 */
const { retitle, SCRIPT, dataDir } = require('./tempmark');
const { shlexJoin } = require('./command-line');

/* The Windows PowerShell Codex starts when it finds no other (POWERSHELL_FALLBACK_PATHS in its shell-command crate). */
const POWERSHELL = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const quote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
const WORDS = {
  powershell: (title) => [POWERSHELL, '-Command', `$OutputEncoding = [Text.UTF8Encoding]::new($false)\n@'\n${title}\n'@ | node "${SCRIPT}" "${dataDir()}"`],
  bash: (title) => ['/bin/bash', '-lc', `node ${quote(SCRIPT)} ${quote(dataDir())} <<'EOF'\n${title}\nEOF`],
};
const line = (shell, title) => shlexJoin(WORDS[shell](title));

function handle(method, params, fake) {
  if (method !== 'turn/start') return false;
  const text = ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  const m = /^retitle-line (powershell|bash) (.+)$/.exec(text.trim());
  if (!m) return false;
  const title = m[2].trim();
  const threadId = params.threadId;
  const turnId = `turn-retitle-line-${fake.uuid()}`;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const n = (name, p) => fake.send({ method: name, params: { threadId, turnId, ...p } });
  const item = { type: 'commandExecution', id: `cm-${fake.uuid()}`, command: line(m[1], title), cwd: (params && params.cwd) || '/w', status: 'inProgress', commandActions: [],
    aggregatedOutput: null, exitCode: null, durationMs: null, processId: null, source: 'agent' };
  setImmediate(async () => {
    n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    n('item/started', { item, startedAtMs: Date.now() });
    /* Gives the window time to see the command before retitle.js writes the request. */
    await new Promise((r) => setTimeout(r, 300));
    const at = Date.now();
    const r = await retitle(title, threadId);
    n('item/completed', { item: { ...item, status: r.code === 0 ? 'completed' : 'failed', aggregatedOutput: r.out, exitCode: r.code, durationMs: Date.now() - at }, completedAtMs: Date.now() });
    n('item/started', { item: { type: 'agentMessage', id: 'm-retitle-line', text: '' }, startedAtMs: Date.now() });
    n('item/completed', { item: { type: 'agentMessage', id: 'm-retitle-line', text: r.out }, completedAtMs: Date.now() });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
  });
  return true;
}

module.exports = { handle, line };
