// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t5-signin-reply] <words>`: the model answers
   with REPLY, and the session's transcript gets the message and the reply, where Claude Code keeps it: in the projects
   folder of its own folder (CLAUDE_CONFIG_DIR, else .claude in the home folder), in the folder named after the one the
   program runs in with each character that is not a letter or a digit made a hyphen, as <session id>.jsonl. Where it was
   written goes into CLAUDE_STAND_IN_LOG, when that is set, as { pid, transcript }. */
const fs = require('fs');
const os = require('os');
const path = require('path');

const TAG = '[turn:t5-signin-reply]';
const REPLY = 'The lantern is on the shelf.';

async function play(ctx, words) {
  const at = ctx.base();
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects', ctx.cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  const file = path.join(dir, `${at.session_id}.jsonl`);
  const common = { isSidechain: false, userType: 'external', cwd: ctx.cwd, sessionId: at.session_id, version: '2.1.346' };
  const user = { parentUuid: null, ...common, type: 'user', message: { role: 'user', content: `${TAG} ${words}`.trim() }, uuid: at.uuid, timestamp: new Date().toISOString() };
  const reply = { parentUuid: user.uuid, ...common, type: 'assistant', uuid: ctx.base().uuid, timestamp: new Date().toISOString(),
    message: { id: ctx.id('msg'), type: 'message', role: 'assistant', model: ctx.model, content: [{ type: 'text', text: REPLY }], stop_reason: 'end_turn', usage: ctx.usage } };
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(user)}\n${JSON.stringify(reply)}\n`);
  if (process.env.CLAUDE_STAND_IN_LOG) {
    try { fs.appendFileSync(process.env.CLAUDE_STAND_IN_LOG, `${JSON.stringify({ pid: process.pid, transcript: file })}\n`); } catch (_) { /* no log */ }
  }
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, TAG, REPLY };
