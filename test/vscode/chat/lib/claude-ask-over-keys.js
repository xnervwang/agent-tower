// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The keys the message box hands to a Claude Code question's card over it, as the Claude Code panel's new look hands
 * them to its card (media/claude-card-states.js askLanding, media/chat.js), for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/claude-ask-over-keys.js):
 *   the first question, the box holding a draft   folded to its title over the box; opened with its fold button, an
 *       answer picked and Submit answer pressed, the box is back with the draft, unchanged.
 *   the second, the draft unchanged since   over the box, not folded, a question having been answered since the box
 *       last changed; the box keeps the draft.
 *   the box emptied   Down in it goes to the question's second answer and picks none, Down again to Other, its third;
 *       Up in the box goes to Other, the last. In Light Modern, with an answer picked, Down in the box goes to Submit
 *       answer and stays there, and so does Up; Esc in the box cancels the question as Esc on its card does: its row
 *       Declined, "Interrupted" under it, the box empty with the focus.
 * The channel setting, the theme and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { KEYS } = require('../helper/stand-in-turns/claude-ask-over-keys');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-ask-over-keys]';
const DRAFT = 'a draft kept in the box';

/* In the page: the question waiting over the box, the message box, where the focus is, and the row of the question
   `second` once it is settled declined. */
function readAsk(second) {
  const q = document.querySelector('#dock .question.cc-ask.docked:not(.settled)');
  const input = document.getElementById('input');
  const a = document.activeElement;
  const field = q ? [...q.querySelectorAll('.q-field')].find((x) => !x.hidden) || null : null;
  const answers = field ? [...field.querySelectorAll('input')].filter((i) => i.type === 'radio' || i.type === 'checkbox') : [];
  const submit = q ? q.querySelector('button.q-submit') : null;
  const row = [...document.querySelectorAll('#log .question.cc-ask.settled.q-declined')].find((r) => r.textContent.includes(second)) || null;
  const cut = document.querySelector('.interrupted-row');
  return {
    question: q ? { state: q.getAttribute('data-card-state'), folded: q.classList.contains('q-folded'), words: (q.querySelector('legend') || {}).textContent || '',
      answers: answers.length, picked: answers.findIndex((i) => i.checked), submit: !!submit && !submit.disabled } : null,
    box: { shown: document.getElementById('composer').getClientRects().length > 0, value: input.value },
    active: a === input ? 'box' : q && a === submit ? 'submit' : q && answers.includes(a) ? `answer-${answers.indexOf(a)}` : q && q.contains(a) ? 'in-card' : a === document.body ? 'body' : (a && a.tagName) || '',
    declined: row ? { state: ((row.querySelector('.q-state') || {}).textContent || '').trim(),
      interrupted: !!cut && !!(row.compareDocumentPosition(cut) & Node.DOCUMENT_POSITION_FOLLOWING) && cut.textContent.trim() === 'Interrupted' } : null,
    status: document.body.dataset.status || '', dark: document.body.classList.contains('vscode-dark'), light: document.body.classList.contains('vscode-light'),
  };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (tid) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', tid);
  const log = path.join(root, 'claude-ask-over-keys.jsonl');
  const second = KEYS.second[0].question;
  let id = '';
  try {
    await k.standIn('Stand-in ask over keys', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const read = () => f.evaluate(readAsk, second);
    /* The page read once `ok` holds of it, or as last read. */
    const once = async (ok, ms = 15000) => (await until(async () => { const y = await read(); return ok(y) ? y : null; }, ms, 150)) || read();
    const box = f.locator('textarea#input');

    const went = await k.send(f, log, TURN);
    check(went && !!(await k.readIn(log, (w) => w.startsWith(TURN))), 'the message goes to the stand-in program', sentIn(log));

    /* The first question, the box holding a draft: folded over it; opened, answered, the box back as it was. */
    await box.click();
    await box.fill(DRAFT);
    fs.mkdirSync(path.join(folder, path.dirname(KEYS.go)), { recursive: true });
    fs.writeFileSync(path.join(folder, KEYS.go), '');
    const first = await once((y) => !!y.question && y.question.words.includes('Which list goes first?') && y.question.state === 'folded', 30000);
    check(!!first.question && first.question.state === 'folded' && first.question.folded && first.box.value === DRAFT && first.active === 'box',
      'the first question comes in folded to its title over the box holding the draft, the focus left in the box', first);
    await f.locator('#dock .question button.q-card-fold').click();
    const opened = await once((y) => !!y.question && y.question.state === 'opened' && !y.box.shown);
    check(!!opened.question && opened.question.state === 'opened' && !opened.box.shown, 'opened with its fold button it stands in the box\'s place', { question: opened.question, box: opened.box });
    await f.locator('#dock .question .q-option').first().click();
    await f.locator('#dock .question button.q-submit').click();
    const back = await once((y) => !y.question && y.box.shown);
    check(!back.question && back.box.shown && back.box.value === DRAFT, 'answered, the box is back with the draft, unchanged', back.box);

    /* The second, the draft unchanged since that answer: over the box, as the panel's. */
    fs.writeFileSync(path.join(folder, KEYS.again), '');
    const over = await once((y) => !!y.question && y.question.words.includes(second) && !!y.question.state, 30000);
    check(!!over.question && over.question.state === 'over' && !over.question.folded && over.box.shown && over.box.value === DRAFT,
      'with a question answered since the box last changed, the next question comes in over the box\'s unchanged draft, not folded', { question: over.question, box: over.box });
    await shot('claude-ask-over-keys-01-over-dark', { features: ['claude-ask-over-keys'], part: EDITOR,
      expect: `A Claude Code chat tab in Dark Modern: the question card "Which colour is the base?" with the answers Red, Blue and Other, Submit answer under them, over the message box, which holds "${DRAFT}". Not: the card folded to one row, or the message box gone or empty.` });

    /* The box emptied: Down and Up in it go into the question's answers, as the panel's card takes them. */
    await box.fill('');
    await page.keyboard.press('ArrowDown');
    const down = await once((y) => y.active === 'answer-1');
    check(down.active === 'answer-1' && !!down.question && down.question.picked === -1 && down.question.state === 'over',
      'Down in the empty box goes to the question\'s second answer, picking none', { active: down.active, question: down.question });
    await shot('claude-ask-over-keys-02-down-dark', { features: ['claude-ask-over-keys'], part: EDITOR,
      expect: 'The same Claude Code chat tab in Dark Modern: the question card "Which colour is the base?" over the empty message box, the focus ring on its second answer, Blue, and no answer picked. Not: Red or Blue picked, or the ring on the message box.' });
    await page.keyboard.press('ArrowDown');
    const down2 = await once((y) => y.active === 'answer-2');
    check(down2.active === 'answer-2' && !!down2.question && down2.question.picked === -1, 'Down again goes on to Other, the question\'s third answer, picking none', { active: down2.active, question: down2.question });
    await box.click();
    check((await once((y) => y.active === 'box')).active === 'box', 'a click in the box puts the focus back in it', null);
    await page.keyboard.press('ArrowUp');
    const up = await once((y) => y.active === 'answer-2');
    check(up.active === 'answer-2' && !!up.question && up.question.answers === 3, 'Up in the empty box goes round to the question\'s last answer, Other', { active: up.active, question: up.question });

    /* Light Modern, an answer picked: the arrows from the box go to Submit answer and stay there. */
    await theme('Default Light Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-light'))) || null, 15000, 200);
    await f.locator('#dock .question .q-option').first().click();
    await once((y) => !!y.question && y.question.picked === 0 && y.question.submit);
    await box.click();
    await page.keyboard.press('ArrowDown');
    const toSubmit = await once((y) => y.active === 'submit');
    check(toSubmit.active === 'submit' && !!toSubmit.question && toSubmit.question.picked === 0 && toSubmit.light,
      'with an answer picked, Down in the empty box goes to Submit answer', { active: toSubmit.active, question: toSubmit.question });
    await page.keyboard.press('ArrowDown');
    const stays = await read();
    check(stays.active === 'submit', 'Down on Submit answer leaves the focus there', stays.active);
    await box.click();
    check((await once((y) => y.active === 'box')).active === 'box', 'a click in the box puts the focus back in it, the answer still picked', null);
    await page.keyboard.press('ArrowUp');
    const upSubmit = await once((y) => y.active === 'submit');
    check(upSubmit.active === 'submit', 'and Up in the empty box goes to Submit answer too', upSubmit.active);
    await shot('claude-ask-over-keys-03-submit-light', { features: ['claude-ask-over-keys'], part: EDITOR,
      expect: 'A Claude Code chat tab in Light Modern: the question card "Which colour is the base?" over the empty message box, Red picked and the focus ring on Submit answer. Not: the ring on an answer or on the message box, or Blue picked.' });

    /* Esc in the empty box cancels the question as Esc on its card does, and the turn stops with it. */
    await box.click();
    await once((y) => y.active === 'box');
    await page.keyboard.press('Escape');
    const end = await once((y) => !y.question && !!y.declined && y.declined.interrupted && y.status === 'idle' && y.active === 'box', 30000);
    check(!end.question && !!end.declined && end.declined.state === 'Declined', 'Esc in the empty box cancels the question as Esc on its card does: its row says Declined', end);
    check(!!end.declined && end.declined.interrupted && end.status === 'idle', 'the turn stops with it: "Interrupted" under the row', { declined: end.declined, status: end.status });
    check(end.box.shown && end.box.value === '' && end.active === 'box', 'the box is back empty, with the focus', { box: end.box, active: end.active });
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) {
      await k.close(id);
      await until(async () => (((await k.tabs()) || []).some((x) => x.id === id) ? null : true), 10000, 200);
    }
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readAsk };
