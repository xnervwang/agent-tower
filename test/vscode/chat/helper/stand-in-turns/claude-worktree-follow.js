// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for lib/claude-worktree-follow.js.
   `[turn:claude-worktree-follow] enter` calls EnterWorktree, which moves the session into the worktree NAME under
   .claude/worktrees in the folder the session starts in, and answers ENTERED; `[turn:claude-worktree-follow] leave`
   calls ExitWorktree and answers LEFT. EnterWorktree's result ends, as the program's does, with the sentence that the
   session now works in the worktree (TAIL); it comes as one text, as the transcript keeps it, and with `enter blocks`
   as one block of text. As Claude Code does, each turn is also written to the session's transcript, its records
   carrying the folder the session works in after the call: the worktree on entering, then the folder itself on
   leaving. The ids and words are made up. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { transcriptOf } = require('./t3-replies-subagent');

const NAME = 'wt-follow';
const ENTERED = 'Now working in the worktree.';
const LEFT = 'Back in the folder.';
const TAIL = ' The session is now working in the worktree. Use ExitWorktree to leave mid-session, or exit the session to be prompted.';
const treeOf = (cwd) => path.join(cwd, '.claude', 'worktrees', NAME);
/* What each call's result says (on entering, ahead of TAIL): the worktree the session moved into, or the folder it
   works in again. */
const saidOf = (enter, now) => (enter ? `Switched to worktree ${NAME} at ${now}.` : `Left the worktree; working in ${now} again.`);

function play(ctx, words) {
  const enter = String(words || '').trim() !== 'leave';
  const blocks = /\bblocks\b/.test(String(words || ''));
  const tool = ctx.id('toolu');
  const name = enter ? 'EnterWorktree' : 'ExitWorktree';
  const input = enter ? { name: NAME } : { action: 'keep' };
  const now = enter ? treeOf(ctx.cwd) : ctx.cwd;
  const said = `${saidOf(enter, now)}${enter ? TAIL : ''}`;
  const text = enter ? ENTERED : LEFT;
  ctx.answer([{ type: 'tool_use', id: tool, name, input }], 'tool_use');
  ctx.result(tool, blocks ? [{ type: 'text', text: said }] : said);
  ctx.answer([{ type: 'text', text }], 'end_turn');

  const session = ctx.base().session_id;
  const ids = Array.from({ length: 4 }, () => crypto.randomUUID());
  const t0 = Date.now();
  const at = (ms) => new Date(t0 + ms).toISOString();
  const rec = (cwd, o) => `${JSON.stringify({ isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd, sessionId: session, version: '2.1.346', gitBranch: '', ...o })}\n`;
  const model = (cwd, uuid, parent, id, content, ms, stop) => rec(cwd, { parentUuid: parent, type: 'assistant', uuid, timestamp: at(ms), requestId: `req_stand_in_${uuid.slice(0, 8)}`,
    message: { model: ctx.model, id, type: 'message', role: 'assistant', content, stop_reason: stop, usage: ctx.usage } });
  const before = enter ? ctx.cwd : treeOf(ctx.cwd);
  const file = transcriptOf(ctx.cwd, session);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, [
    rec(before, { parentUuid: null, type: 'user', uuid: ids[0], timestamp: at(0), message: { role: 'user', content: `[turn:claude-worktree-follow] ${String(words || '').trim()}` }, permissionMode: 'default', promptSource: 'sdk' }),
    model(before, ids[1], ids[0], `msg_stand_in_${name}`, [{ type: 'tool_use', id: tool, name, input }], 100, 'tool_use'),
    rec(now, { parentUuid: ids[1], type: 'user', uuid: ids[2], timestamp: at(200), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content: blocks ? [{ type: 'text', text: said }] : said }] } }),
    model(now, ids[3], ids[2], 'msg_stand_in_after', [{ type: 'text', text }], 300, 'end_turn'),
  ].join(''));
  ctx.end(text, { num_turns: 2 });
}

module.exports = { play, NAME, ENTERED, LEFT, TAIL, treeOf, saidOf };
