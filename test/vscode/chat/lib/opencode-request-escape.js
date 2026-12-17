// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ways of leaving an OpenCode request card that waits, as on a Claude Code page and as the Claude Code panel ends
 * each, for test/vscode/chat/run.js on the fake backend, whose "Run the command ..." turn asks to run a shell command
 * and says "The command was not run." when it is denied. The card has no box for other words, OpenCode taking no words
 * with a denial, and its Deny names Esc.
 *   OE1  Esc with the focus on the card's first answer: the request is denied, the turn going on to say the command was
 *        not run, rather than the turn stopped;
 *   OE2  Esc with the focus in the message box: the turn is stopped, the request not denied;
 *   OE3  Stop: the turn is stopped, the request not denied.
 *   OE4  The Interrupted rows those two leave: the word at 12/13 of the chat's size and the hollow dot in the quiet ink,
 *        as on a Claude Code page.
 * The tab is closed at the end.
 */
const C = require('./t2-cards');
const { kit } = require('./t1-menu');

const OPEN = '#log .permission:not(.settled)';
const FIRST = `${OPEN} .perm-actions > button[data-decision]`;
const NOT_RUN = 'The command was not run.';
const ask = (n) => `Run the command \`echo oe${n}\` with the shell tool, then reply with only the word oe${n}done.`;

/* In the page: the open cards, the decision of the last card answered, the page's status, whether the open card shows a
   box for other words, what its Deny names, how many times the log says the command was not run, and its end. */
function readPage(notRun) {
  const settled = [...document.querySelectorAll('#log .permission.settled')];
  const last = settled[settled.length - 1];
  const open = document.querySelector('#log .permission:not(.settled)');
  const box = open ? open.querySelector('.perm-deny-row, input.perm-deny') : null;
  const no = open ? open.querySelector('.perm-actions > button[data-decision="deny"]') : null;
  const log = document.getElementById('log').textContent;
  return { open: document.querySelectorAll('#log .permission:not(.settled)').length, settled: settled.length,
    decision: last ? ([...last.classList].find((c) => c.startsWith('decision-')) || '').slice('decision-'.length) : '',
    status: document.body.dataset.status || '', box: !!box && box.getClientRects().length > 0, esc: no ? no.dataset.esc || '' : null,
    notRun: log.split(notRun).length - 1, end: log.slice(-300) };
}

/* t: { page, call, check, shot, until } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const k = kit(t);
  let id = '';
  try {
    const known = ((await k.tabs()) || []).map((x) => x.id);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");');
    id = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    const f = id ? await until(() => k.pageOf(id), 30000) : null;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'OpenCode', 'New OpenCode Conversation opens an OpenCode chat page in a tab of its own', id)) return;
    const read = () => f.evaluate(readPage, NOT_RUN);
    /* Sends request `n`'s message and waits for its card; the page then, or null. */
    const asks = async (n) => {
      await f.fill('#input', '');
      await C.send(f, ask(n));
      const r = await until(async () => { const v = await read(); return v.open === 1 && v.esc !== null ? v : null; }, 30000, 200);
      check(!!r, `OE${n}: the turn asks to run echo oe${n} with its card`, r || (await read()).end);
      return r;
    };
    /* The turn over, the card answered: the page idle with no card open and `answered` cards answered. */
    const over = async (answered, more = () => true) => (await until(async () => { const v = await read(); return v.status === 'idle' && v.open === 0 && v.settled >= answered && more(v) ? v : null; }, 30000, 200)) || read();

    // OE1. Esc with the focus on the card's first answer.
    const one = await asks(1);
    if (!one) return;
    check(!one.box && one.esc === 'Esc', 'OE1: the card shows no box for other words, and its Deny names Esc', one);
    await f.focus(FIRST);
    check(await f.evaluate((sel) => document.activeElement === document.querySelector(sel), FIRST), 'OE1: the focus is on the card\'s first answer', {});
    await shot('opencode-request-escape-01-card', { features: ['opencode-request-escape'], part: C.EDITOR,
      expect: 'An OpenCode chat tab with a request card asking to run "echo oe1": its answers 1 Allow once (with the focus), 2 Allow in this project and 3 Deny, Deny followed by "Esc" in a quieter ink, and no box for other words under them.' });
    await page.keyboard.press('Escape');
    const denied = await over(1, (v) => v.notRun === 1);
    check(denied.decision === 'deny' && denied.notRun === 1, 'OE1: Esc on the answer denies the request, and the turn goes on to say the command was not run', denied);

    // OE2. Esc with the focus in the message box.
    if (!(await asks(2))) return;
    await f.focus('#input');
    await page.keyboard.press('Escape');
    const stopped = await over(2);
    check(stopped.decision !== 'deny' && stopped.notRun === 1, 'OE2: Esc in the message box stops the turn rather than denying the request', stopped);

    // OE3. Stop.
    if (!(await asks(3))) return;
    await C.tap(f, '#stop');
    const halted = await over(3);
    check(halted.decision !== 'deny' && halted.notRun === 1, 'OE3: Stop stops the turn rather than denying the request', halted);
    /* OE4. Each Interrupted row as on a Claude Code page (claude-interrupted.css): its word at 12/13 of the chat's size,
       its hollow dot in the quiet ink, as the Claude Code panel's new look draws the row. */
    const ends = await f.evaluate(() => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 1;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].join(); };
      const chat = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vscode-chat-font-size')) || 13;
      return [...document.querySelectorAll('#log .interrupted-row')].map((r) => {
        const p = document.createElement('span');
        p.style.color = 'var(--cc-quiet)';
        r.append(p);
        const quiet = rgba(getComputedStyle(p).color);
        p.remove();
        return { words: r.textContent.trim(), size: parseFloat(getComputedStyle(r.querySelector('.interrupted-words') || r).fontSize), want: chat * 12 / 13, dot: rgba(getComputedStyle(r, '::before').borderTopColor), quiet };
      });
    });
    check(ends.length >= 2 && ends.every((e) => e.words === 'Interrupted' && Math.abs(e.size - e.want) <= 0.5 && e.dot === e.quiet),
      'OE4: each Interrupted row says it at 12/13 of the chat\'s size, its dot in the quiet ink, as on a Claude Code page', ends);
    await shot('opencode-request-escape-02-after', { features: ['opencode-request-escape'], part: C.EDITOR,
      expect: `The same OpenCode chat tab after three requests to run a command: the first denied, followed by "${NOT_RUN}"; the second and third ended by stopping the turn, each with an Interrupted row and no "${NOT_RUN}" after it. No request card still waits.` });
  } finally {
    if (id) await k.close(id);
  }
}

module.exports = { run, readPage };
