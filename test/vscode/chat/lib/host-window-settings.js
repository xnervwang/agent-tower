// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two windows on the same home whose conversations run in the background, for test/vscode/chat/run.js on the stand-in
 * claude program (lib/t3-replies-common.js): one window's user settings turn agentTower.chat.promptSuggestions off,
 * the other's say nothing, so it is on. Both connect to the one conversation host of the machine before either starts
 * a conversation. A Claude Code conversation started in each then starts its program with prompt suggestions as its own
 * window has them (the program's initialize asks for them in the window that leaves them on and not in the other),
 * though the host has heard both windows' settings: the host keeps each window's settings for the conversations of
 * that window (src/agent-host/context.js). The engine's folder for the whole machine is the same in both windows. The
 * two windows are closed afterwards.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');

/* The word each window's conversation is asked to say, which tells its program apart in the stand-in's log. */
const WORDS = Object.freeze({ on: 'readyon', off: 'readyoff' });

const linesOf = (file) => { try { return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };

/* The promptSuggestions the program that read `word` was started with: the stand-in's log (`log`) names the program
   by its pid, the profile's (`starts`) gives each program's initialize; undefined while either is missing. */
function initializeOf(log, starts, word) {
  const read = linesOf(log).find((l) => typeof l.received === 'string' && l.received.includes(word));
  const start = read ? linesOf(starts).find((l) => l.pid === read.pid) : null;
  return start ? start.promptSuggestions : undefined;
}

/* t: { check, shot, until, second, folder, root } where second(settings, name) opens another window on the same home. */
async function run(t) {
  const { check, until } = t;
  const on = await t.second({ 'agentTower.chat.runInBackground': true }, 'hws-on');
  const off = await t.second({ 'agentTower.chat.runInBackground': true, 'agentTower.chat.promptSuggestions': false }, 'hws-off');
  const opened = [];
  try {
    const tOf = (w) => ({ page: w.page, call: w.call, check, until, folder: t.folder, root: t.root });
    /* One channel for both windows, as the host takes the channels of the window that configured last: the same
       stand-in, profile and logs. */
    const log = path.join(t.root, 'host-window-settings-stand-in.jsonl');
    const starts = path.join(t.root, 'host-window-settings-initialize.jsonl');
    const channel = { CLAUDE_STAND_IN_PROFILE: 'host-window-settings', CLAUDE_STAND_IN_LOG: log, HOST_WINDOW_SETTINGS_LOG: starts };
    const ca = await common.open(tOf(on), 'hws-on', channel);
    const cb = await common.open(tOf(off), 'hws-off', channel);
    for (const c of [ca, cb]) if (c) opened.push(c);
    if (!ca || !cb) return;
    await ca.send(`Say the single word ${WORDS.on}`);
    await cb.send(`Say the single word ${WORDS.off}`);
    check(!!(await ca.ended(WORDS.on)) && !!(await cb.ended(WORDS.off)), 'both conversations answer, each in its own window');
    await t.shot('host-window-settings-01', { on: off.page, part: common.EDITOR, features: ['host-window-settings'],
      expect: `A Claude Code chat page in the window whose prompt suggestions are off: the message "Say the single word ${WORDS.off}" and the reply "${WORDS.off}"; the message box at the foot is empty and idle. No error.` });
    const said = [await until(() => initializeOf(log, starts, WORDS.on), 10000), await until(() => initializeOf(log, starts, WORDS.off), 10000)];
    check(said[0] === true && said[1] === false,
      "each conversation's program starts with prompt suggestions as its own window has them, on in the one and off in the other", { said, read: linesOf(log).slice(-6), starts: linesOf(starts) });
    const dirs = await Promise.all([on, off].map((w) => w.call(`const e = vscode.extensions.getExtension('xnervwang.agent-tower');
      return require(require('path').join(e.extensionPath, 'src', 'engines', 'data-dir.js')).dataDirOf('claude');`).catch(() => null)));
    check(!!dirs[0] && dirs[0] === dirs[1], "the engine's folder for the whole machine is the same in both windows", dirs);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
    for (const w of [on, off]) await w.close().catch(() => {});
  }
}

module.exports = { run, initializeOf };
