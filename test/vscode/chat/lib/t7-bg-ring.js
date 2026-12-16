// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a Claude Code call whose command runs on in the background, for test/vscode/chat/run.js on the fake
 * backend. The stand-in claude program's turn t7-bg-task runs a build with Bash's run_in_background and ends while the
 * build runs: the call's row starts with a hollow ring, an edge in the colour of a running call's dot and nothing
 * inside, as the Claude Code panel's new look draws a background command's row, and the background pill under the box
 * counts the task. Once the build's task ends as completed, the row has its own filled dot again and the pill goes.
 */
const kit = require('./t7-bg-kit');
const { TASK } = require('../helper/stand-in-turns/t7-bg-task');

const ASK = '[turn:t7-bg-task] Run the build in the background.';

/* The Bash row of the turn and the pill, as the page draws them. */
function readRing() {
  const row = [...document.querySelectorAll('#log .tool:not(.other)')].find((r) => (r.querySelector('.tool-name') || {}).textContent === 'Bash') || null;
  const pill = document.getElementById('background');
  const s = row ? getComputedStyle(row, '::before') : null;
  return { found: !!row, classes: row ? row.className : '', summary: row ? ((row.querySelector('.tool-summary') || {}).textContent || '').trim() : '',
    dot: s ? { borderWidth: s.borderTopWidth, borderStyle: s.borderTopStyle, borderColor: s.borderTopColor, background: s.backgroundColor } : null,
    pill: pill && !pill.hidden ? ((pill.querySelector('summary') || {}).textContent || '').trim() : null, status: document.body.dataset.status || '',
    log: (document.getElementById('log') || {}).textContent || '' };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot, until } = t;
  const c = await kit.conversation(t, 'ring');
  if (!c) return;
  try {
    // R1. A turn that leaves its build running in the background: the Bash row starts with a hollow ring.
    await c.send(ASK);
    const left = await until(async () => {
      const r = await c.f.evaluate(readRing);
      return r.status === 'idle' && r.log.includes(TASK.closing) && /\bbg-runs\b/.test(r.classes) ? r : null;
    }, 60000, 300);
    const seen = left || await c.f.evaluate(readRing);
    check(!!left && c.received().some((w) => w === ASK), 'the message plays the stand-in\'s turn, which ends while its build runs in the background', { page: seen, received: c.received() });
    if (!left) return;
    check(seen.summary === TASK.description && kit.hollow(seen.dot),
      'the Bash row of the command left running in the background starts with a hollow ring: an edge drawn and nothing inside', seen);
    check(/^1 task\b/.test(seen.pill || ''), 'the background pill under the box counts the task as Claude Code counts it ("1 task")', seen.pill);
    await shot('t7-bg-ring-01-running', { features: ['claude-background-row'], part: kit.EDITOR,
      expect: `A Claude Code chat tab: the message "${ASK}", the reply "${TASK.opening}", then a call row "Bash" with "${TASK.description}" whose dot on the line down the left is a hollow ring (an orange circle, empty inside, the size of the other dots), not a filled dot; the reply "${TASK.closing}" under it. Under the message box a pill saying "1 task". No red card saying "Something went wrong".` });

    // R2. The build's task ends as completed: the row has its own filled dot again and the pill goes.
    c.open(TASK.gate, 'completed');
    const done = await until(async () => {
      const r = await c.f.evaluate(readRing);
      return !/\bbg-runs\b/.test(r.classes) && r.pill === null ? r : null;
    }, 30000, 300);
    const after = done || await c.f.evaluate(readRing);
    check(!!done && /\bstate-done\b/.test(after.classes) && kit.filled(after.dot) && !/\bbg-(failed|stopped)\b/.test(after.classes),
      'once the build\'s task ends as completed, its row has its own filled dot again, and the pill under the box goes', after);
    await kit.clean(t, c, 'background row');
    await shot('t7-bg-ring-02-completed', { features: ['claude-background-row'], part: kit.EDITOR,
      expect: `The same chat tab: the "Bash" row with "${TASK.description}" now has a filled green dot like the rows of calls that finished, no hollow ring; nothing red on it. No pill under the message box.` });
  } finally {
    await c.close();
  }
}

module.exports = { run, ASK };
