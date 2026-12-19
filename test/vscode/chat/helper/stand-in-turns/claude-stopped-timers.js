// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-stopped-timers]`, for the window test
 * of the prompts a conversation scheduled once its program or the conversation host stops (lib/claude-stopped-timers.js):
 * the model schedules two one-shot prompts with CronCreate, one kept only by its session and one durable, and ends its
 * turn. The calls' results are what Claude Code 2.1.346 gives CronCreate, as src/engines/claude/background.js reads
 * them. With CLAUDE_STAND_IN_TRANSCRIPT=1, PAD_BYTES of a record the engine does not read (a file-history snapshot)
 * follow them in the transcript, so that the CronCreate calls are further than 8 MB from its end. With the words `exit`
 * the turn is an answer alone, after which the program exits by itself, as a program that ends normally. With `more`
 * the model schedules one more session-only prompt (TIMERS.extra); with `swap` it deletes that one with CronDelete
 * and schedules another (TIMERS.later), for a rewind to before that message. The ids and words are made up.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const TIMERS = Object.freeze({
  opening: 'I will schedule two reminders.',
  closing: 'Both reminders are scheduled.',
  leaving: 'Leaving now.',
  session: Object.freeze({ id: 'st-session', prompt: 'Check the build again', durable: false }),
  durable: Object.freeze({ id: 'st-durable', prompt: 'Look at the nightly report', durable: true }),
  extra: Object.freeze({ id: 'st-extra', prompt: 'Read the release notes', durable: false }),
  later: Object.freeze({ id: 'st-later', prompt: 'Ask about the deploy', durable: false }),
  /* The prompt the stand-in's answer to initialize lists, which no turn schedules (claude-stand-in.js
     CLAUDE_STAND_IN_CRON_LIST). */
  listed: Object.freeze({ id: 'st-listed', prompt: 'Water the plants', durable: false }),
  more: 'One more reminder is scheduled.',
  swapped: 'The release notes reminder is gone; the deploy one is scheduled.',
});
const PAD_BYTES = 9 * 1024 * 1024;

/* Where the stand-in writes the transcript of session `sessionId` (claude-stand-in.js transcriptOf()). */
const transcriptOf = (sessionId) => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects',
  process.cwd().replace(/[^a-zA-Z0-9]/g, '-'), `${sessionId}.jsonl`);

async function play(ctx, words) {
  if (/^\s*exit\b/.test(String(words || ''))) {
    ctx.answer([{ type: 'text', text: TIMERS.leaving }], 'end_turn');
    ctx.end(TIMERS.leaving);
    setTimeout(() => process.exit(0), 300);
    return;
  }
  const at = Date.now() + 3600000;
  const when = new Date(at);
  const cron = `${when.getMinutes()} ${when.getHours()} ${when.getDate()} ${when.getMonth() + 1} *`;
  const create = (t, id) => ctx.result(id, `Scheduled one-shot task ${t.id} (${cron}). Session-only (not written to disk, dies when Claude exits).`,
    { id: t.id, humanSchedule: cron, recurring: false, durable: false, nextFireAt: at });
  if (/^\s*more\b/.test(String(words || ''))) {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'CronCreate', input: { cron, prompt: TIMERS.extra.prompt, recurring: false, durable: false } }], 'tool_use');
    create(TIMERS.extra, id);
    ctx.answer([{ type: 'text', text: TIMERS.more }], 'end_turn');
    ctx.end(TIMERS.more);
    return;
  }
  if (/^\s*swap\b/.test(String(words || ''))) {
    const del = ctx.id('toolu');
    const add = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: del, name: 'CronDelete', input: { id: TIMERS.extra.id } },
      { type: 'tool_use', id: add, name: 'CronCreate', input: { cron, prompt: TIMERS.later.prompt, recurring: false, durable: false } }], 'tool_use');
    ctx.result(del, `Cancelled job ${TIMERS.extra.id}.`, { id: TIMERS.extra.id });
    create(TIMERS.later, add);
    ctx.answer([{ type: 'text', text: TIMERS.swapped }], 'end_turn');
    ctx.end(TIMERS.swapped);
    return;
  }
  const calls = [TIMERS.session, TIMERS.durable].map((t) => ({ t, id: ctx.id('toolu') }));
  ctx.answer([{ type: 'text', text: TIMERS.opening },
    ...calls.map(({ t, id }) => ({ type: 'tool_use', id, name: 'CronCreate', input: { cron, prompt: t.prompt, recurring: false, durable: t.durable } }))], 'tool_use');
  for (const { t, id } of calls) {
    ctx.result(id, `Scheduled one-shot task ${t.id} (${cron}).${t.durable ? '' : ' Session-only (not written to disk, dies when Claude exits).'}`,
      { id: t.id, humanSchedule: cron, recurring: false, durable: t.durable, nextFireAt: at });
  }
  if (process.env.CLAUDE_STAND_IN_TRANSCRIPT === '1') {
    const pad = { type: 'file-history-snapshot', messageId: ctx.id('pad'), snapshot: { trackedFileBackups: {}, pad: 'p'.repeat(PAD_BYTES) }, isSnapshotUpdate: false };
    try { fs.appendFileSync(transcriptOf(ctx.base().session_id), `${JSON.stringify(pad)}\n`); } catch (_) { /* no transcript */ }
  }
  ctx.answer([{ type: 'text', text: TIMERS.closing }], 'end_turn');
  ctx.end(TIMERS.closing);
}

module.exports = { play, TIMERS, PAD_BYTES };
