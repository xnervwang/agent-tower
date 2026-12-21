// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Why the program of a Codex channel cannot be started, said before the engine starts it. In the conversation host the
 * program runs in a runner (src/agent-host/runner.js), and a program the system could not start comes back from there
 * only as one that exited with no code, which names neither the program nor the cause. So the engine looks first, as
 * the Claude engine does for its own program, and says which program, why, and the setting that names it.
 *
 *   unusable(command, { platform, env })   'does not exist', 'is a folder', 'is not executable' or 'is not on PATH';
 *                                           '' when it can be started, and when that cannot be told here: a path
 *                                           relative to a folder (the runner starts it from its own), and a bare name
 *                                           with no PATH in `env`. Windows does not say whether a file is executable.
 *                                           A Windows absolute path off Windows does not exist here.
 *   notStarted(channel, command, why, { platform })   the EngineError ('notFound') that says so: for a channel that
 *                                           names its program, to set or remove it in that channel, and for one that
 *                                           does not exist and looks like another machine's, that it may have come
 *                                           with Settings Sync (../foreign-path.js); otherwise how to install Codex,
 *                                           or to name its program in a channel.
 */
const fs = require('fs');
const path = require('path');
const { EngineError } = require('../contract');
const { foreignNote, windowsAbsolute } = require('../foreign-path');

const SETTING = 'agentTower.chat.codex.channels';
const INSTALL = `Install OpenAI's Codex extension, or codex with npm install -g @openai/codex, or set "program" in a channel of the ${SETTING} setting to the path of the codex program.`;

function unusable(command, { platform = process.platform, env = process.env } = {}) {
  const c = String(command || '');
  if (!c) return '';
  const win = platform === 'win32';
  const executable = (f) => {
    let st;
    try { st = fs.statSync(f); } catch (_) { return false; }
    if (!st.isFile()) return false;
    if (win) return true;
    try { fs.accessSync(f, fs.constants.X_OK); return true; } catch (_) { return false; }
  };
  if (!/[\\/]/.test(c)) {
    const list = env && (env.PATH !== undefined ? env.PATH : env.Path);
    if (typeof list !== 'string') return '';
    /* As the system looks for it: on Windows the name as given, then with .com and .exe. */
    const names = win && !path.extname(c) ? [c, `${c}.com`, `${c}.exe`] : [c];
    const sep = win ? ';' : ':';
    for (const raw of list.split(sep)) {
      const dir = raw.replace(/^"(.*)"$/, '$1');
      if (dir && names.some((n) => executable(path.join(dir, n)))) return '';
    }
    return 'is not on PATH';
  }
  if (!win && windowsAbsolute(c)) return 'does not exist';
  if (!(win ? path.win32.isAbsolute(c) : path.isAbsolute(c))) return '';
  let st;
  try { st = fs.statSync(c); } catch (_) { return 'does not exist'; }
  if (st.isDirectory()) return 'is a folder';
  if (win) return '';
  try { fs.accessSync(c, fs.constants.X_OK); } catch (_) { return 'is not executable'; }
  return '';
}

function notStarted(channel, command, why, { platform = process.platform } = {}) {
  const own = channel && channel.program;
  const fix = own
    ? `Set "program" in the ${channel.name} channel of the ${SETTING} setting to the path of the codex program, or remove it to use the one Agent Tower finds.`
    : INSTALL;
  const note = own && why === 'does not exist' ? foreignNote(command, { platform }) : '';
  return new EngineError('notFound', `Codex could not be started: ${command} ${why}. ${fix}${note ? ` ${note}` : ''}`);
}

module.exports = { unusable, notStarted, INSTALL, SETTING };
