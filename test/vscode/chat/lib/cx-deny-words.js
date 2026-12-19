// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-deny-words, for test/vscode/chat/run.js: the deny message box on a Codex request's card, tested on the stand-in
 * app-server with test/fake-codex/deny-words.js. The stand-in's turns go on after a denial as Codex's do, and its
 * FAKE_CODEX_WIRE file lists every line it read, in order.
 *
 * The step opens a new Codex conversation in a tab and sends "deny command": the stand-in asks to run a command, and
 * its card shows "Allow once", "Deny" and "Deny and stop the turn", then the box "Tell Codex what to do instead",
 * numbered 4, which takes up to 4000 characters. Key 4 moves the focus to the box. Esc in the box moves it back to the
 * card, leaving the request open and the words in place. Enter in the box denies the request: the stand-in reads the
 * denial (decline) first, then a turn/steer carrying the words, and the page shows them as a user message followed by
 * the model's reply. A second "deny command" asks again. This time, with words in the box, clicking Deny and stop the
 * turn sends the denial (cancel) first and, once the stopped turn is over, the words in a turn/start, with no
 * turn/steer; the page shows them and that turn's reply.
 */
const fs = require('fs');
const path = require('path');
const cx = require('./cx-timeline-rows');
const { readJsonLines } = require('../../../lib/jsonl');
const { ownTabsClosed } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const DENY_WORDS = path.join(ROOT, 'test', 'fake-codex', 'deny-words.js');
const EDITOR = '#workbench\\.parts\\.editor';
const STEER_WORDS = 'Run the tests in the staging folder instead';
const START_WORDS = 'Leave the build folder and list it';

/* In the page: the open request's card, its answers and its deny message box. */
function readCard() {
  const cards = [...document.querySelectorAll('.permission')].filter((c) => !c.hidden && c.getBoundingClientRect().height > 0 && !c.classList.contains('settled'));
  const c = cards.pop();
  if (!c) return null;
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0 && n.getBoundingClientRect().height > 0;
  const answers = [...c.querySelectorAll('.perm-actions button[data-decision]')].filter(shown).map((b) => ({ text: b.textContent.replace(/\s+/g, ' ').trim(), key: b.dataset.key || '', decision: b.dataset.decision }));
  const row = c.querySelector('.perm-deny-row');
  const box = c.querySelector('.perm-deny');
  const order = row ? [...c.querySelectorAll('.perm-actions > *')].filter(shown).indexOf(row) : -1;
  const lastAnswer = [...c.querySelectorAll('.perm-actions > button[data-decision]')].filter(shown).pop();
  const rowBox = row && shown(row) ? row.getBoundingClientRect() : null;
  const lastBox = lastAnswer ? lastAnswer.getBoundingClientRect() : null;
  return {
    answers, shown: shown(row), key: row ? (row.querySelector('.perm-key') || {}).textContent || '' : '', placeholder: box ? box.placeholder : '', max: box ? box.maxLength : 0,
    value: box ? box.value : '', focused: !!box && document.activeElement === box, cardFocused: document.activeElement === c, afterAnswers: order === answers.length,
    below: !!rowBox && !!lastBox && rowBox.top >= lastBox.bottom - 1, sameWidth: !!rowBox && !!lastBox && Math.abs(rowBox.width - lastBox.width) <= 2,
  };
}
/* In the page: marks the open request's card, its box and its Deny and stop the turn button (data-deny-step), so
   that a click reaches this card and not an answered one, which stays in the page; false with no card open. */
function markCard() {
  for (const n of document.querySelectorAll('[data-deny-step]')) n.removeAttribute('data-deny-step');
  const c = [...document.querySelectorAll('.permission')].filter((x) => !x.hidden && x.getBoundingClientRect().height > 0 && !x.classList.contains('settled')).pop();
  if (!c) return false;
  c.setAttribute('data-deny-step', 'card');
  const box = c.querySelector('.perm-deny');
  if (box) box.setAttribute('data-deny-step', 'box');
  const stop = c.querySelector('.perm-actions button[data-decision="cancel"]');
  if (stop) stop.setAttribute('data-deny-step', 'cancel');
  return !!box && !!stop;
}
/* In the page: the user's messages and the log's words. */
function readLog() {
  const log = document.getElementById('log');
  return { users: [...document.querySelectorAll('#log .msg.user')].map((m) => m.textContent.replace(/\s+/g, ' ').trim()), text: log ? log.innerText : '',
    open: [...document.querySelectorAll('.permission')].filter((c) => !c.hidden && c.getBoundingClientRect().height > 0 && !c.classList.contains('settled')).length };
}

/* t: { page, call, check, shot, until, sleep, frameWith, out } */
async function run(t) {
  const { page, check, shot, until, out } = t;
  const work = path.join(out, 'cx-deny-words');
  fs.mkdirSync(work, { recursive: true });
  const wireFile = path.join(work, 'wire.jsonl');
  const wire = () => { try { return readJsonLines(wireFile); } catch (_) { return []; } };
  const textOf = (p) => ((p && p.input) || []).filter((c) => c && c.type === 'text').map((c) => c.text).join('');
  /* What the stand-in read after line `from`: each answer to its request as `answer:<decision>`, and the method of
     each request that carries `words`. */
  const read = (from, words) => wire().slice(from).map((l) => (l.answer !== undefined ? `answer:${(l.result && l.result.decision) || '?'}`
    : (l.method === 'turn/steer' || l.method === 'turn/start') && textOf(l.params) === words ? l.method : '')).filter(Boolean);
  try {
    const opened = await cx.codexPage(t, { FAKE_CODEX_EXTRA: DENY_WORDS, FAKE_CODEX_WIRE: wireFile, FAKE_CODEX_LOG: path.join(work, 'requests.jsonl') }, 'Deny words stand-in');
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const { chat } = opened;
    await cx.pageSettled(t, chat);
    const ask = async () => {
      await chat.click('#input', { timeout: 10000 }).catch(() => {});
      await page.keyboard.type('deny command', { delay: 2 });
      await page.keyboard.press('Enter');
      return until(async () => { const c = await chat.evaluate(readCard); return c && c.answers.length >= 3 && c.shown ? c : null; }, 30000, 200);
    };

    /* First request: Enter in the box steers the words into the running turn. */
    let from = wire().length;
    const card = await ask();
    if (!check(!!card, 'the stand-in\'s request to run a command comes as a card with a deny message box', card || await chat.evaluate(readCard))) return;
    check(JSON.stringify(card.answers.map((a) => [a.key, a.text])) === JSON.stringify([['1', 'Allow once'], ['2', 'Deny'], ['3', 'Deny and stop the turn']])
      && card.key === '4' && card.placeholder === 'Tell Codex what to do instead' && card.max === 4000 && card.afterAnswers && card.below,
      'the box comes after the last answer, numbered 4, with Claude Code\'s placeholder "Tell Codex what to do instead" and room for 4000 characters', card);
    await cx.pointerAway(chat);
    await shot('cx-deny-words-01-card', { features: ['codex-deny-words'], part: EDITOR,
      expect: 'At the foot of a Codex conversation, in place of the message box, the request "Allow this command?" with "$ rm -rf build" and its numbered answers 1 Allow once, 2 Deny with Esc at its right, 3 Deny and stop the turn, and under them a row numbered 4: a text box whose placeholder reads "Tell Codex what to do instead".' });
    await chat.evaluate(markCard);
    await chat.evaluate(() => { const c = document.querySelector('[data-deny-step="card"]'); if (c) c.focus(); });
    await page.keyboard.press('4');
    const inBox = await until(async () => { const c = await chat.evaluate(readCard); return c && c.focused ? c : null; }, 5000, 100);
    check(!!inBox, 'with the focus on the card, 4 takes it to the box', await chat.evaluate(readCard));
    await page.keyboard.type(STEER_WORDS, { delay: 2 });
    await page.keyboard.press('Escape');
    const left = await until(async () => { const c = await chat.evaluate(readCard); return c && !c.focused ? c : null; }, 5000, 100);
    check(!!left && left.cardFocused && left.value === STEER_WORDS && read(from, STEER_WORDS).length === 0,
      'Esc in the box moves the focus back to the card; the request stays open, the words stay in the box and nothing is sent', { card: left, wire: read(from, STEER_WORDS) });
    await chat.click('[data-deny-step="box"]', { timeout: 5000 }).catch(() => {});
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    const steered = await until(() => { const r = read(from, STEER_WORDS); return r.includes('turn/steer') ? r : null; }, 20000, 200);
    check(!!steered && steered[0] === 'answer:decline' && steered.indexOf('turn/steer') > 0 && !steered.includes('turn/start'),
      'Enter in the box: the stand-in reads the denial (decline) first, then a turn/steer with the words', read(from, STEER_WORDS));
    const shown1 = await until(async () => { const l = await chat.evaluate(readLog); return l.users.some((u) => u.includes(STEER_WORDS)) && l.text.includes(`Instead: ${STEER_WORDS}`) ? l : null; }, 20000, 200);
    check(!!shown1 && shown1.users.filter((u) => u.includes(STEER_WORDS)).length === 1, 'the page shows the words once as the user\'s message, and the reply the model gave them', shown1 || await chat.evaluate(readLog));
    await cx.pointerAway(chat);
    await shot('cx-deny-words-02-steered', { features: ['codex-deny-words'], part: EDITOR,
      expect: `A Codex conversation: the message "deny command", the command's row marked declined, then the user's message "${STEER_WORDS}" and the reply "Instead: ${STEER_WORDS}". No request card is left at the foot of the page.` });

    /* Deny and stop the turn; the words then start a new turn. */
    from = wire().length;
    const card2 = await ask();
    if (!check(!!card2, 'a second request comes with its box', card2 || await chat.evaluate(readCard))) return;
    check(await chat.evaluate(markCard), 'the second card has a deny message box and a Deny and stop the turn button');
    await chat.click('[data-deny-step="box"]', { timeout: 5000 }).catch(() => {});
    await page.keyboard.type(START_WORDS, { delay: 2 });
    const typed = await until(async () => { const c = await chat.evaluate(readCard); return c && c.value === START_WORDS ? c : null; }, 5000, 100);
    check(!!typed, 'the words are typed into the second card\'s box', await chat.evaluate(readCard));
    await chat.click('[data-deny-step="cancel"]', { timeout: 5000 }).catch(() => {});
    const started = await until(() => { const r = read(from, START_WORDS); return r.includes('turn/start') ? r : null; }, 20000, 200);
    check(!!started && JSON.stringify(started) === JSON.stringify(['answer:cancel', 'turn/start']),
      'Deny and stop the turn with words in the box: the denial (cancel), then, after the turn ends, one turn/start with the words', read(from, START_WORDS));
    const shown2 = await until(async () => { const l = await chat.evaluate(readLog); return l.users.some((u) => u.includes(START_WORDS)) && l.text.includes(`Got: ${START_WORDS}`) ? l : null; }, 20000, 200);
    check(!!shown2 && shown2.users.filter((u) => u.includes(START_WORDS)).length === 1 && shown2.open === 0, 'the page shows them once as the user\'s message, with that turn\'s reply, and no card is left',
      shown2 || await chat.evaluate(readLog));
    await cx.closeTab(t.call, opened.uri);
  } finally {
    await cx.dropStandIn(t.call);
  }
}

/* However the step ends, its tab is closed by its id (lib/own-tabs.js). */
module.exports = { run: ownTabsClosed(run), readCard };
