// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ways of leaving an OpenCode request card that waits, as on a Claude Code page and as the Claude Code panel ends
 * each, for test/vscode/chat/run.js on the fake backend, whose "Run the command ..." turn asks to run a shell command
 * and says "The command was not run." when it is denied. The card has the box for other words as its fourth answer,
 * as a Claude Code card has, and its Deny shows the Esc key; its three answers are OpenCode Agent Plus's Allow once,
 * Allow in this project and Deny. The answer sent to OpenCode cannot carry words, so Deny with words denies the
 * request and sends the words as the next message, which waits for the turn the denial ends.
 *   OE1  Esc with the focus on the card's first answer: the request is denied, the turn going on to say the command was
 *        not run, rather than the turn stopped;
 *   OE2  Esc with the focus in the message box: the turn is stopped, the request not denied;
 *   OE3  Stop with words in the box: the turn is stopped, the request not denied, and the words go to the message box;
 *   OE4  4 with the focus on the card's first answer goes to the box, whose Deny then says "Esc to cancel"; Enter there
 *        denies the request, and the words, "Reply with only the word oe4instead.", come after the turn's "The
 *        command was not run." as your next message, held until that turn is over, and get the reply "oe4instead";
 *   OE5  Esc in the box with words in it: the request is denied without them, the turn saying the command was not run,
 *        and the words go to the message box, nothing sent.
 *   OE6  The Interrupted rows OE2 and OE3 leave: the word Interrupted at 12/13 of the chat's size and the hollow dot in
 *        the quiet ink, as on a Claude Code page.
 * The tab is closed at the end.
 */
const C = require('./t2-cards');
const { kit } = require('./t1-menu');

const OPEN = '#log .permission:not(.settled)';
const FIRST = `${OPEN} .perm-actions > button[data-decision]`;
const NOT_RUN = 'The command was not run.';
const BOX = `${OPEN} input.perm-deny`;
const INSTEAD = 'Reply with only the word oe4instead.';
const ask = (n) => `Run the command \`echo oe${n}\` with the shell tool, then reply with only the word oe${n}done.`;

/* In the page: the open cards, the decision of the last card answered, the page's status, whether the open card
   shows a box for other words, the box's placeholder and the key its row shows, whether the focus is in the box, the
   words of its answers, the key its Deny names and what follows its words, how many times the log says the
   command was not run, your messages in the log, the messages queued, what the message box holds, and the log's end. */
function readPage(notRun) {
  const settled = [...document.querySelectorAll('#log .permission.settled')];
  const last = settled[settled.length - 1];
  const open = document.querySelector('#log .permission:not(.settled)');
  const row = open ? open.querySelector('.perm-deny-row') : null;
  const box = open ? open.querySelector('input.perm-deny') : null;
  const no = open ? open.querySelector('.perm-actions > button[data-decision="deny"]') : null;
  const log = document.getElementById('log').textContent;
  const after = no ? getComputedStyle(no, '::after').content : '';
  return { open: document.querySelectorAll('#log .permission:not(.settled)').length, settled: settled.length,
    decision: last ? ([...last.classList].find((c) => c.startsWith('decision-')) || '').slice('decision-'.length) : '',
    status: document.body.dataset.status || '', box: !!box && box.getClientRects().length > 0, placeholder: box ? box.placeholder : '',
    key: row ? (row.querySelector('.perm-key') || {}).textContent || '' : '', inBox: !!box && document.activeElement === box,
    answers: open ? [...open.querySelectorAll('.perm-actions > button[data-decision]')].filter((b) => !b.hidden).map((b) => b.textContent.trim()) : [],
    esc: no ? no.dataset.esc || '' : null, after: after === 'none' || after === 'normal' ? '' : after.replace(/^"|"$/g, ''),
    notRun: log.split(notRun).length - 1, log, users: [...document.querySelectorAll('#log .msg.user')].map((m) => (m.querySelector('.bubble') || m).textContent.trim()),
    queued: document.querySelectorAll('#queued > *').length, input: document.getElementById('input').value, end: log.slice(-300) };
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
    check(one.box && one.key === '4' && one.placeholder === 'Tell OpenCode what to do instead' && one.esc === 'Esc',
      'OE1: the card shows the box for other words as its fourth answer, "Tell OpenCode what to do instead", and its Deny shows the Esc key', { ...one, log: undefined });
    check(JSON.stringify(one.answers) === JSON.stringify(['Allow once', 'Allow in this project', 'Deny']),
      'OE1: its answers are Allow once, Allow in this project and Deny, as on an OpenCode Agent Plus card: each says how much it allows OpenCode to do', one.answers);
    await f.focus(FIRST);
    check(await f.evaluate((sel) => document.activeElement === document.querySelector(sel), FIRST), 'OE1: the focus is on the card\'s first answer', {});
    await shot('opencode-request-escape-01-card', { features: ['opencode-request-escape'], part: C.EDITOR,
      expect: 'An OpenCode chat tab with a request card asking to run "echo oe1": its answers 1 Allow once (with the focus), 2 Allow in this project and 3 Deny, Deny followed by "Esc" in a quieter ink, and under them a fourth row, 4 and a box whose grey placeholder reads "Tell OpenCode what to do instead".' });
    await page.keyboard.press('Escape');
    const denied = await over(1, (v) => v.notRun === 1);
    check(denied.decision === 'deny' && denied.notRun === 1, 'OE1: Esc on the answer denies the request, and the turn goes on to say the command was not run', denied);

    // OE2. Esc with the focus in the message box.
    if (!(await asks(2))) return;
    await f.focus('#input');
    await page.keyboard.press('Escape');
    const stopped = await over(2);
    check(stopped.decision !== 'deny' && stopped.notRun === 1, 'OE2: Esc in the message box stops the turn rather than denying the request', { ...stopped, log: undefined });

    // OE3. Stop with words in the box.
    if (!(await asks(3))) return;
    await f.fill(BOX, 'oe3words');
    await C.tap(f, '#stop');
    const halted = await over(3);
    check(halted.decision !== 'deny' && halted.notRun === 1, 'OE3: Stop stops the turn rather than denying the request', { ...halted, log: undefined });
    check(halted.input === 'oe3words' && !halted.users.includes('oe3words'), 'OE3: the words in the box go to the message box, not sent', { input: halted.input, users: halted.users });

    // OE4. 4 goes to the box; Enter there denies with its words, which go as the next message.
    if (!(await asks(4))) return;
    await f.focus(FIRST);
    await page.keyboard.press('4');
    const inBox = await read();
    check(inBox.inBox, 'OE4: 4 with the focus on the card\'s first answer puts the focus in the box for other words', { ...inBox, log: undefined });
    await page.keyboard.type(INSTEAD);
    const typed = await read();
    check(typed.inBox && typed.after === 'Esc to cancel', 'OE4: with the focus and words in the box, Deny says "Esc to cancel"', { after: typed.after, inBox: typed.inBox });
    await shot('opencode-request-escape-03-words', { features: ['opencode-request-escape'], part: C.EDITOR,
      expect: `An OpenCode chat tab with a request card asking to run "echo oe4": its answers 1 Allow once, 2 Allow in this project and 3 Deny, Deny followed by "Esc to cancel" in a quieter ink, and in the fourth row the box with the focus, the 4 before it hidden while the box has the focus, holding "${INSTEAD}" with "Enter to send" in a quieter ink at its right end.` });
    await page.keyboard.press('Enter');
    const said = await over(4, (v) => {
      const at = v.log.lastIndexOf(NOT_RUN), words = v.log.lastIndexOf(INSTEAD);
      return v.notRun === 2 && v.queued === 0 && at >= 0 && words > at && v.log.indexOf('oe4instead', words + INSTEAD.length) > words;
    });
    check(said.decision === 'deny' && said.notRun === 2, 'OE4: Enter in the box denies the request, and the turn goes on to say the command was not run', { ...said, log: undefined });
    const at = said.log.lastIndexOf(NOT_RUN), words = said.log.lastIndexOf(INSTEAD);
    check(said.users[said.users.length - 1] === INSTEAD && words > at && said.log.indexOf('oe4instead', words + INSTEAD.length) > words && said.queued === 0,
      `OE4: the words come after "${NOT_RUN}" as your next message, once the turn the denial ended is over, and get their reply`, { users: said.users, end: said.end, queued: said.queued });

    // OE5. Esc in the box with words in it.
    if (!(await asks(5))) return;
    await f.fill(BOX, 'oe5words');
    await f.focus(BOX);
    await page.keyboard.press('Escape');
    const left = await over(5, (v) => v.notRun === 3);
    check(left.decision === 'deny' && left.notRun === 3, 'OE5: Esc in the box denies the request without its words, and the turn says the command was not run', { ...left, log: undefined });
    check(left.input === 'oe5words' && !left.users.includes('oe5words'), 'OE5: the words go to the message box, not sent', { input: left.input, users: left.users });

    /* OE6. Each Interrupted row looks as on a Claude Code page (claude-interrupted.css), the way the Claude Code panel's
       new look draws it: the word at 12/13 of the chat's size and a hollow dot in the quiet ink. */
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
      'OE6: each Interrupted row has its word at 12/13 of the chat\'s size and its dot in the quiet ink, as on a Claude Code page', ends);
    await shot('opencode-request-escape-02-after', { features: ['opencode-request-escape'], part: C.EDITOR,
      expect: `The same OpenCode chat tab after five requests to run a command: the first denied, followed by "${NOT_RUN}"; the second and third ended by stopping the turn, each with an Interrupted row and no "${NOT_RUN}" after it; the fourth denied, followed by "${NOT_RUN}", then your message "${INSTEAD}" and the reply "oe4instead"; the fifth denied, followed by "${NOT_RUN}". The message box holds "oe5words". No request card still waits.` });
  } finally {
    if (id) await k.close(id);
  }
}

module.exports = { run, readPage };
