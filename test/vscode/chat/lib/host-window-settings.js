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

const WORD = 'ready';

/* The promptSuggestions field of the initialize request in a stand-in log, or undefined. */
function initializeOf(file) {
  let lines = [];
  try { lines = fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return undefined; }
  const r = lines.map((l) => l.received).find((m) => m && m.type === 'control_request' && m.request && m.request.subtype === 'initialize');
  return r ? r.request.promptSuggestions : undefined;
}

/* t: { check, until, second, folder, root } where second(settings, name) opens another window on the same home. */
async function run(t) {
  const { check, until } = t;
  const on = await t.second({ 'agentTower.chat.runInBackground': true }, 'hws-on');
  const off = await t.second({ 'agentTower.chat.runInBackground': true, 'agentTower.chat.promptSuggestions': false }, 'hws-off');
  const opened = [];
  try {
    const tOf = (w) => ({ page: w.page, call: w.call, check, until, folder: t.folder, root: t.root });
    const ca = await common.open(tOf(on), 'hws-on', {});
    const cb = await common.open(tOf(off), 'hws-off', {});
    for (const c of [ca, cb]) if (c) opened.push(c);
    if (!ca || !cb) return;
    await ca.send(`Say the single word ${WORD}`);
    await cb.send(`Say the single word ${WORD}`);
    check(!!(await ca.ended(WORD)) && !!(await cb.ended(WORD)), 'both conversations answer, each in its own window');
    const said = [await until(() => initializeOf(ca.log), 10000), await until(() => initializeOf(cb.log), 10000)];
    check(said[0] === true && said[1] === false,
      "each conversation's program starts with prompt suggestions as its own window has them, on in the one and off in the other", said);
    const dirs = await Promise.all([on, off].map((w) => w.call(`const e = vscode.extensions.getExtension('xnervwang.agent-tower');
      return require(require('path').join(e.extensionPath, 'src', 'engines', 'data-dir.js')).dataDirOf('claude');`).catch(() => null)));
    check(!!dirs[0] && dirs[0] === dirs[1], "the engine's folder for the whole machine is the same in both windows", dirs);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
    for (const w of [on, off]) await w.close().catch(() => {});
  }
}

module.exports = { run, initializeOf };
