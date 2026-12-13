// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude Code engine passes to the claude program, and where it finds the program when a channel names none.
 *
 * The program runs the way Claude Code's VS Code extension runs it: stream-json in and out, partial messages, the
 * user's messages echoed back with their ids, permission prompts asked over stdio, and the user's, the project's and
 * the local settings all read, so instructions files, hooks, skills and plugins load as they do in a terminal. A
 * channel's own arguments (src/engines/channels.js) come before these.
 *
 * Variables that tie a process to a Claude Code conversation already running (the one the editor may have been started
 * from) are not passed on: with them the program would take itself for that conversation's subprocess.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const STREAM_ARGS = Object.freeze([
  '--output-format', 'stream-json', '--verbose', '--input-format', 'stream-json', '--include-partial-messages',
  '--permission-prompt-tool=stdio', '--setting-sources=user,project,local', '--replay-user-messages',
]);
const PARENT_VARS = Object.freeze([
  'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_PID',
  'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_CHILD_NOTES_DIR', 'CLAUDE_AGENT_SDK_VERSION',
]);
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const MODES = Object.freeze(['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions']);
/* The folders VS Code and its remote servers install extensions in, under the home folder. */
const EXTENSION_DIRS = Object.freeze(['.vscode/extensions', '.vscode-server/extensions', '.vscode-insiders/extensions', '.vscode-server-insiders/extensions']);

const text = (v) => (typeof v === 'string' ? v.trim() : '');

/*
 * The engine's arguments for one start. `session` is { resume } for a conversation that exists, { id } for a new one
 * with its id chosen here, or { fork, id } for a copy of conversation `fork` under the new id `id`. `model`, `effort`
 * and `permissionMode` are passed only when given and valid.
 */
function argsFor({ session = {}, model = '', effort = '', permissionMode = '' } = {}) {
  const args = [...STREAM_ARGS];
  if (session.fork && SESSION_ID.test(session.fork) && SESSION_ID.test(session.id || '')) args.push('--resume', session.fork, '--fork-session', '--session-id', session.id);
  else if (session.resume && SESSION_ID.test(session.resume)) args.push('--resume', session.resume);
  else if (session.id && SESSION_ID.test(session.id)) args.push('--session-id', session.id);
  if (text(model)) args.push('--model', text(model));
  if (EFFORTS.includes(effort)) args.push('--effort', effort);
  if (MODES.includes(permissionMode)) args.push('--permission-mode', permissionMode);
  return args;
}

/* `env` without the variables of a parent conversation. */
function cleanEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env || {})) if (typeof v === 'string' && !PARENT_VARS.includes(k)) out[k] = v;
  return out;
}

function fileExists(p) {
  try { return fs.statSync(p).isFile(); } catch (_) { return false; }
}

/* The programs inside Claude Code's VS Code extension, the newest version first. */
function extensionPrograms({ home = os.homedir(), platform = process.platform, readdir = (d) => fs.readdirSync(d) } = {}) {
  const exe = platform === 'win32' ? 'claude.exe' : 'claude';
  const found = [];
  for (const rel of EXTENSION_DIRS) {
    const dir = path.join(home, ...rel.split('/'));
    let names = [];
    try { names = readdir(dir); } catch (_) { continue; }
    for (const n of names) {
      const m = /^anthropic\.claude-code-(\d+)\.(\d+)\.(\d+)/.exec(n);
      if (m) found.push({ v: [Number(m[1]), Number(m[2]), Number(m[3])], p: path.join(dir, n, 'resources', 'native-binary', exe) });
    }
  }
  found.sort((a, b) => b.v[0] - a.v[0] || b.v[1] - a.v[1] || b.v[2] - a.v[2]);
  return found.map((f) => f.p);
}

/*
 * The program to start when a channel names none: the first `claude` on PATH, else the newest one inside Claude
 * Code's VS Code extension; '' when there is none.
 */
function findProgram({ env = process.env, platform = process.platform, exists = fileExists, fallbacks = null } = {}) {
  const sep = platform === 'win32' ? ';' : ':';
  const exts = platform === 'win32' ? String(env.PATHEXT || '.EXE;.CMD;.BAT').split(';').filter(Boolean) : [''];
  for (const dir of String(env.PATH || env.Path || '').split(sep).filter(Boolean)) {
    for (const ext of exts) {
      const p = path.join(dir, 'claude' + ext.toLowerCase());
      if (exists(p)) return p;
    }
  }
  for (const f of fallbacks || extensionPrograms({ platform })) if (exists(f)) return f;
  return '';
}

module.exports = { STREAM_ARGS, PARENT_VARS, SESSION_ID, EFFORTS, MODES, argsFor, cleanEnv, findProgram, extensionPrograms };
