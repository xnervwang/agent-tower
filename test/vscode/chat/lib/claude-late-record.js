// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation whose program adds its reply's record to the transcript only after the turn has ended,
 * since Claude Code writes its transcript in batches. It is step claude-late-record of test/vscode/chat/run.js, on the
 * stand-in claude program (helper/stand-in-turns/claude-late-record.js, with its transcript). The late record is the
 * conversation's own: it is not taken for a turn another process added (src/engines/claude/conversation.js catchUp()),
 * so the program is not stopped for it, the next message is answered by the same program, and the reply shows once.
 * The channel setting and the tab are put back as they were.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const { LATE } = require('../helper/stand-in-turns/claude-late-record');

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot, sleep } = t;
  const c = await common.open(t, 'late-record', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) return;
  try {
    await c.send('[turn:claude-late-record]');
    check(!!(await c.ended(LATE.reply)), 'claude-late-record: the turn ends with its reply');
    /* The record comes LATE.ms after the turn's end; the engine looks at the transcript as it changes. */
    await sleep(LATE.ms + 4000);
    await c.send('Say the single word lateafter');
    const s = await c.ended('lateafter');
    check(!!s, 'claude-late-record: the next message is answered');
    const lines = c.received();
    /* The programs started for the conversation, not those asked only for their version. */
    const starts = lines.filter((l) => Array.isArray(l.args) && l.args.includes('--input-format'));
    const late = lines.find((l) => typeof l.received === 'string' && l.received.includes('[turn:claude-late-record]'));
    const next = lines.find((l) => typeof l.received === 'string' && l.received.includes('lateafter'));
    check(starts.length === 1 && !!late && !!next && late.pid === next.pid,
      'claude-late-record: the program that recorded its reply late is not stopped for it: the same one answers the next message', { starts: starts.map((l) => l.pid), late, next });
    const shown = s ? s.log.split(LATE.reply).length - 1 : -1;
    check(shown === 1, 'claude-late-record: the reply recorded late shows once, not again as a turn of another process', { shown });
    await pointerAway(t.page, c.f, t.until);
    await shot('cl1-late-record', { on: t.page, part: c.EDITOR, features: ['claude late transcript record'],
      expect: `A Claude Code chat tab in front: its page has the message "[turn:claude-late-record]" with the reply "${LATE.reply}" once, then "Say the single word lateafter" with the reply "lateafter"; its message box at the foot is empty and idle. No note that another process went on with the conversation, no error notice.` });
  } finally {
    await c.close().catch(() => {});
  }
}

module.exports = { run };
