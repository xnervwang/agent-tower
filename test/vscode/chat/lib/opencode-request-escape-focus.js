// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Esc on a waiting OpenCode request card after the mouse or the keyboard went to the card, for test/vscode/chat/run.js
 * on the fake backend, whose "Run the command ..." turn asks to run a shell command, says "The command was not run."
 * when it is denied, and otherwise gives the command's output and the reply word the message asks for. After each Esc
 * below the command does not run and the reply word never comes: with the focus on the card the request is denied, as
 * Esc does on a Claude Code page's card; with the focus left in the message box the turn is
 * stopped, as on the Claude Code panel. The answers are found by their decision, not their words, so that the step runs
 * on a build whose card labels them Yes, "Yes, and don't ask again" and No as well as on one with Allow once, Allow in
 * this project and Deny.
 *   OF1  Esc with the focus on the card's first answer, given by the keyboard: the request denied;
 *   OF2  a click on the card's title, which leaves the focus in the message box, as a click on the Claude Code panel's
 *        card does, then Esc: the turn stopped, ending in an Interrupted row, and the request not denied;
 *   OF3  the mouse pressed on the card's first answer and let go over the log above the card, so that the answer has
 *        the focus and nothing is answered, then Esc: the request denied;
 *   OF4  a click on the card's fourth row, the box for other words, left empty, then Esc: the request denied;
 *   OF5  a click on the card's title, then Enter in the empty message box: the request allowed with its first answer,
 *        the command run and the reply word given, as with Enter when the focus is on the card.
 * The tab is closed at the end.
 */
const C = require('./t2-cards');
const { kit } = require('./t1-menu');

const OPEN = '#log .permission:not(.settled)';
const FIRST = `${OPEN} .perm-actions > button[data-decision="allowOnce"]`;
const TITLE = `${OPEN} .perm-title`;
const ROW = `${OPEN} .perm-deny-row`;
const NOT_RUN = 'The command was not run.';
const done = (n) => `of${n}done`;
const ask = (n) => `Run the command \`echo of${n}\` with the shell tool, then reply with only the word ${done(n)}.`;
/* The words of the card's three answers on the builds the step runs on. */
const WORDS = [['Allow once', 'Allow in this project', 'Deny'], ['Yes', "Yes, and don't ask again", 'No']];

/* In the page: the open and answered cards, the decision of the last one answered, the page's status, what has the
   focus on the open card ('card' for the card itself, an answer's decision, 'box' for the box for other words, '' for
   anything else), whether the message box has it, the words of its answers, how many times the log says the command
   was not run and gives the reply word `word`, the Interrupted rows, what the message box holds, and the log's end. */
function readPage([notRun, word]) {
  const settled = [...document.querySelectorAll('#log .permission.settled')];
  const last = settled[settled.length - 1];
  const open = document.querySelector('#log .permission:not(.settled)');
  const a = document.activeElement;
  const focus = !open || !a || !open.contains(a) ? '' : a === open ? 'card' : a.matches('input.perm-deny') ? 'box'
    : a.matches('button[data-decision]') ? a.dataset.decision : a.className || a.tagName;
  const input = document.getElementById('input');
  const log = document.getElementById('log').textContent;
  return { open: document.querySelectorAll('#log .permission:not(.settled)').length, settled: settled.length,
    decision: last ? ([...last.classList].find((c) => c.startsWith('decision-')) || '').slice('decision-'.length) : '',
    status: document.body.dataset.status || '', focus, inInput: !!a && a === input,
    answers: open ? [...open.querySelectorAll('.perm-actions > button[data-decision]')].filter((b) => !b.hidden).map((b) => b.textContent.trim()) : [],
    row: !!open && !!open.querySelector('.perm-deny-row') && open.querySelector('.perm-deny-row').getClientRects().length > 0,
    notRun: log.split(notRun).length - 1, said: word ? log.split(word).length - 1 : 0,
    interrupted: [...document.querySelectorAll('#log .interrupted-row')].filter((r) => r.textContent.trim() === 'Interrupted').length,
    input: input.value, end: log.slice(-300) };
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
    const read = (word = '') => f.evaluate(readPage, [NOT_RUN, word]);
    let notRun = 0;
    /* Sends request `n`'s message and waits for its card; the page then, or null. */
    const asks = async (n) => {
      await f.fill('#input', '');
      await C.send(f, ask(n));
      const r = await until(async () => { const v = await read(done(n)); return v.open === 1 && v.answers.length === 3 ? v : null; }, 30000, 200);
      check(!!r && WORDS.some((w) => JSON.stringify(w) === JSON.stringify(r.answers)), `OF${n}: the turn asks to run echo of${n} with its card and its three answers`, r || (await read()).end);
      return r;
    };
    /* Esc, then the turn ends with the card answered: the command does not run and the request is denied. */
    const escape = async (n, how) => {
      await page.keyboard.press('Escape');
      const v = (await until(async () => { const x = await read(done(n)); return x.status === 'idle' && x.open === 0 && x.settled >= n ? x : null; }, 30000, 200)) || await read(done(n));
      check(v.said === 1 && v.notRun === notRun + 1, `OF${n}: ${how}, then Esc: the command is not run, the turn saying "${NOT_RUN}" and giving no ${done(n)}`, { ...v, end: v.end });
      check(v.decision === 'deny', `OF${n}: the request is denied, as Esc does on a Claude Code page's card`, { decision: v.decision });
      notRun = v.notRun;
      return v;
    };

    // OF1. Esc with the focus on the card's first answer.
    if (!(await asks(1))) return;
    await f.focus(FIRST);
    check((await read()).focus === 'allowOnce', 'OF1: the focus is on the card\'s first answer', {});
    await escape(1, 'the focus on the card\'s first answer');

    // OF2. A click on the card's title, then Esc: the turn is stopped.
    if (!(await asks(2))) return;
    await f.focus('#input');
    await f.click(TITLE, { position: { x: 6, y: 6 } });
    const titled = await read(done(2));
    check(titled.inInput && titled.focus === '' && titled.open === 1 && titled.settled === 1,
      'OF2: a click on the card\'s title leaves the focus in the message box and answers nothing', { ...titled, end: undefined });
    await shot('opencode-request-escape-focus-01-title', { features: ['opencode-request-escape-focus'], part: C.EDITOR,
      expect: 'An OpenCode chat tab with a request card asking to run "echo of2", clicked on its title: the card\'s edge in the plain border colour, not the focus colour, its first answer filled as the one Enter would give, the other two answers and the fourth row with the box for other words not filled, and no answer given yet; the message box under it with its edge in the focus colour.' });
    await page.keyboard.press('Escape');
    const stopped = (await until(async () => { const x = await read(done(2)); return x.status === 'idle' && x.open === 0 && x.settled >= 2 ? x : null; }, 30000, 200)) || await read(done(2));
    check(stopped.said === 1 && stopped.notRun === notRun && stopped.interrupted === titled.interrupted + 1,
      `OF2: a click on the card's title, then Esc: the turn is stopped, ending in an Interrupted row, the command not run and no ${done(2)} given`, { ...stopped, end: stopped.end });
    check(stopped.decision !== 'deny', 'OF2: the request is not denied, as Esc in the message box on the Claude Code panel stops the turn', { decision: stopped.decision });

    // OF3. The mouse pressed on the first answer and let go off the card, then Esc.
    if (!(await asks(3))) return;
    /* Let go over the log above the card, so that the click the browser gives the two presses' common parent lands on
       the log and on no answer. */
    const box = await (await f.$(FIRST)).boundingBox();
    const card = await (await f.$(OPEN)).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, Math.max(card.y - 40, 1), { steps: 4 });
    await page.mouse.up();
    const pressed = await read(done(3));
    check(pressed.focus === 'allowOnce' && pressed.open === 1 && pressed.settled === 2, 'OF3: the first answer pressed and let go off the card has the focus, nothing answered', { ...pressed, end: undefined });
    await escape(3, 'the first answer pressed and let go off the card');

    // OF4. A click on the box for other words, left empty, then Esc.
    if (!(await asks(4))) return;
    const row = (await read()).row;
    if (row) {
      await f.click(ROW, { position: { x: 6, y: 6 } });
      const inBox = await read(done(4));
      check(inBox.focus === 'box' && inBox.open === 1 && inBox.settled === 3, 'OF4: a click on the fourth row puts the focus in the box for other words, nothing answered', { ...inBox, end: undefined });
      await escape(4, 'a click on the box for other words');
    } else {
      /* A build whose card has no fourth row: Esc on its first answer once more, so that the turn ends. */
      check(true, 'OF4: this build\'s card has no box for other words; its first answer is used instead', {});
      await f.focus(FIRST);
      await escape(4, 'the focus on the card\'s first answer (no fourth row)');
    }
    await shot('opencode-request-escape-focus-02-after', { features: ['opencode-request-escape-focus'], part: C.EDITOR,
      expect: `The same OpenCode chat tab after four requests to run "echo of1" to "echo of4": the first, third and fourth bash rows declined, each followed by "${NOT_RUN}"; the second followed by an Interrupted row and no "${NOT_RUN}"; no row with the command's output, and the words of1done to of4done only in your messages. No request card still waits.` });

    // OF5. A click on the card's title, then Enter in the empty message box: the first answer is given.
    if (!(await asks(5))) return;
    await f.focus('#input');
    await f.click(TITLE, { position: { x: 6, y: 6 } });
    const clicked = await read(done(5));
    check(clicked.inInput && clicked.input === '' && clicked.open === 1, 'OF5: after a click on the card\'s title the empty message box has the focus', { ...clicked, end: undefined });
    await page.keyboard.press('Enter');
    const ran = (await until(async () => { const x = await read(done(5)); return x.status === 'idle' && x.open === 0 && x.said >= 2 ? x : null; }, 30000, 200)) || await read(done(5));
    check(ran.said === 2 && ran.notRun === notRun && /^allow/i.test(ran.decision),
      `OF5: Enter in the empty box allows the request with its first answer: the command runs and the turn gives ${done(5)}`, { ...ran, end: ran.end });
  } finally {
    if (id) await k.close(id);
  }
}

module.exports = { run, readPage };
