// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ways of leaving an OpenCode request card that waits, as on a Claude Code page and as the Claude Code panel ends
 * each, for test/vscode/chat/run.js on the fake backend, whose "Run the command ..." turn asks to run a shell command
 * and says "The command was not run." when it is denied:
 *   OE1  Stop with words in the card's box for other words: the turn is stopped, not the request answered, and the
 *        words go to the message box with the focus there;
 *   OE2  Esc in that box with words in it: while the focus is in the box Deny says "Esc to cancel"; the request is
 *        denied without the words, the turn going on to say the command was not run, and the words go to the message
 *        box with the focus there;
 *   OE3  Esc with the focus on the card's first answer, words in the box: the same, the turn not stopped.
 * The tab is closed at the end.
 */
const C = require('./t2-cards');
const { kit } = require('./t1-menu');

const OPEN = '#log .permission:not(.settled)';
const BOX = `${OPEN} input.perm-deny`;
const NOT_RUN = 'The command was not run.';
const ask = (n) => `Run the command \`echo oe${n}\` with the shell tool, then reply with only the word oe${n}done.`;
const WORDS = { 1: 'use oe1 instead', 2: 'put oe2 elsewhere', 3: 'skip oe3' };

/* In the page: the open card, the decision of the last card answered, the page's status, the message box's text and
   whether it has the focus, what Deny's mark says, and the log's text. */
function readPage() {
  const open = document.querySelectorAll('#log .permission:not(.settled)').length;
  const settled = [...document.querySelectorAll('#log .permission.settled')];
  const last = settled[settled.length - 1];
  const decision = last ? ([...last.classList].find((c) => c.startsWith('decision-')) || '').slice('decision-'.length) : '';
  const no = document.querySelector('#log .permission:not(.settled) .perm-actions > button[data-decision="deny"]');
  const input = document.getElementById('input');
  return { open, settled: settled.length, decision, status: document.body.dataset.status || '', input: input.value, inInput: document.activeElement === input,
    esc: no ? no.dataset.esc || '' : null, after: no ? getComputedStyle(no, '::after').content : null, log: document.getElementById('log').textContent };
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
    const read = () => f.evaluate(readPage);
    /* Sends request `n`'s message into an empty message box and waits for its card; true once it waits. */
    const asks = async (n) => {
      await f.fill('#input', '');
      await C.send(f, ask(n));
      const r = await until(async () => { const v = await read(); return v.open === 1 && v.esc !== null ? v : null; }, 30000, 200);
      return check(!!r, `OE${n}: the turn asks to run echo oe${n} with its card`, r || (await read()).log.slice(-300));
    };
    const typeInBox = async (words) => {
      await C.tap(f, BOX);
      await page.keyboard.type(words);
      return !!(await until(() => f.evaluate(([sel, w]) => { const b = document.querySelector(sel); return !!b && document.activeElement === b && b.value === w; }, [BOX, words]), 10000, 100));
    };
    /* The turn of request `n` over: the page idle with no card open, `answered` cards answered. */
    const over = async (answered) => (await until(async () => { const v = await read(); return v.status === 'idle' && v.open === 0 && v.settled >= answered ? v : null; }, 30000, 200)) || read();

    // OE1. Stop with words in the box.
    if (!(await asks(1))) return;
    check(await typeInBox(WORDS[1]), 'OE1: the words are typed in the card\'s box for other words');
    await C.tap(f, '#stop');
    const one = await over(1);
    check(one.input === WORDS[1] && one.inInput, 'OE1: Stop puts the box\'s words in the message box, the focus there', { input: one.input, inInput: one.inInput });
    check(!one.log.includes(NOT_RUN), 'OE1: the turn is stopped, not the request denied', one.log.slice(-300));

    // OE2. Esc in the box with words in it.
    if (!(await asks(2))) return;
    check(await typeInBox(WORDS[2]), 'OE2: the words are typed in the box');
    const marked = await until(async () => { const v = await read(); return v.after === '"Esc to cancel"' ? v : null; }, 5000, 100);
    check(!!marked && marked.esc === 'Esc', 'OE2: with the focus in the box, Deny says "Esc to cancel"', marked || await read());
    await shot('opencode-request-escape-01-box', { features: ['opencode-request-escape'], part: C.EDITOR,
      expect: `An OpenCode chat tab with a request card asking to run "echo oe2": its answers 1 Allow once, 2 Allow in this project and 3 Deny, Deny followed by "Esc to cancel" in a quieter ink, and under them the box for other words holding "${WORDS[2]}" with the focus in it. Not: Deny without "Esc to cancel".` });
    await page.keyboard.press('Escape');
    const two = await until(async () => { const v = await read(); return v.status === 'idle' && v.open === 0 && v.log.includes(NOT_RUN) ? v : null; }, 30000, 200) || await read();
    check(two.decision === 'deny' && two.log.includes(NOT_RUN), 'OE2: Esc denies the request, and the turn goes on to say the command was not run', { decision: two.decision, log: two.log.slice(-300) });
    check(two.input === WORDS[2] && two.inInput, 'OE2: the words are in the message box, the focus there', { input: two.input, inInput: two.inInput });

    // OE3. Esc with the focus on the card's first answer, words in the box.
    if (!(await asks(3))) return;
    check(await typeInBox(WORDS[3]), 'OE3: the words are typed in the box');
    await f.focus(`${OPEN} .perm-actions > button[data-decision]`);
    const focused = await f.evaluate((sel) => document.activeElement === document.querySelector(sel), `${OPEN} .perm-actions > button[data-decision]`);
    check(focused, 'OE3: the focus is on the card\'s first answer', focused);
    await page.keyboard.press('Escape');
    const three = await until(async () => { const v = await read(); return v.status === 'idle' && v.open === 0 && v.log.split(NOT_RUN).length > 2 ? v : null; }, 30000, 200) || await read();
    check(three.decision === 'deny' && three.log.split(NOT_RUN).length > 2, 'OE3: Esc on the answer denies the request rather than stopping the turn', { decision: three.decision, log: three.log.slice(-300) });
    check(three.input === WORDS[3] && three.inInput, 'OE3: the box\'s words are in the message box, the focus there', { input: three.input, inInput: three.inInput });
    await shot('opencode-request-escape-02-after', { features: ['opencode-request-escape'], part: C.EDITOR,
      expect: `The same OpenCode chat tab after three requests: the first turn stopped, the second and third requests to run a command denied, each followed by "${NOT_RUN}"; the message box holds "${WORDS[3]}" with the focus in it. Not: a request card still waiting, or the words "${WORDS[3]}" sent as a message.` });
  } finally {
    if (id) await k.close(id);
  }
}

module.exports = { run, readPage };
