// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The states of the Claude Code request that waits first, as the Claude Code panel's new look shows its card, for
 * test/vscode/chat/run.js on the stand-in claude program (the turn of helper/stand-in-turns/claude-card-states.js):
 *   the first request, the box empty   over the box: a group, the box saying Shift+Tab goes to it, which it does, to
 *       its answer lit, 1 Yes, and on to its command box, its fold button and out of the card; its view no taller than
 *       the page less the blocks under the log, the card fitting in it; folded with the pointer, the card is its title,
 *       one row, its view more than over the box and no more than the page, and the focus goes to the box; opened with
 *       the keys, the card stands in the box's place, its foot where the box's was, no group but its details, its view
 *       more than over the box, the box out of the page
 *       and the bar under the log fading nothing, the focus kept on its fold button, Collapse; answered with 1, the box
 *       is back with its words, its caret where it was and the focus.
 *   the second, the box's words changed folded as it comes in, the focus left in the box; 1 typed in the box is typed
 *   as text,
 *       Shift+Tab goes to its fold button, Expand, a letter typed there goes to the box, and Enter in the emptied box does
 *       nothing; in Light Modern the same.
 *   the third and fourth at once  the third over the box's unchanged words, a request having been answered since they
 *       changed; folded and opened, then answered, the fourth comes in opened with the focus, and once it is answered
 *       the box is back.
 *   the fifth, the box emptied  over it; Down and Up in the empty box go into the card's answers from the lit one, Up
 *       round to the box for other words; Esc in the empty box declines it as Esc on the card does, the box left empty
 *       and the turn going on to its end.
 *   a question after them, the box's words changed  folded to its title over the box, the group Waiting for your
 *       answer, the box saying Shift+Tab goes to it; opened with its fold button it stands in the box's place, no group,
 *       the box out of the page, the button Collapse; answered, the box is back with its words.
 * Beside the first request over the empty box the stop button, alone at the end of the box's row, stands further from
 * the mode before it than the row's buttons are from each other.
 * Then the turn is sent again in a tab 262px wide, where the row under the box needs fitting steps (composer-fit.js),
 * in the mode with the longest name, Bypass permissions, taken with Enter in its warning.
 * Each time the box comes back, its row is in its final layout from the box's first frame (lib/frame-rows.js), with
 * the same steps a fresh fit gives. The next request is opened in the box's place, the tab is made 300px wide while
 * the box is hidden, and the request is folded: the same holds at 300px.
 * The first request's card also has Down in the empty box going to its second answer; under the second, folded, the
 * command's row shows its command, as the panel's Bash row does.
 * Every length within half a pixel, or a screen pixel in a zoomed-out window, where the edges and the blocks are laid on
 * whole screen pixels (lib/screen-px.js). The channel setting, the theme and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const SP = require('./screen-px');
const FR = require('./frame-rows');
const { widthTo } = require('./editor-room');
const BW = require('./bypass-warning');
const { STATES } = require('../helper/stand-in-turns/claude-card-states');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-card-states]';
const DRAFT = 'a draft left in the box';
/* Tab widths at which the box comes back. */
const NARROW = Object.freeze([262, 300]);
const BACK_FRAMES = 30;

/* In the page: the request card waiting, the message box, the bar under the log and where the focus is. */
function readStates() {
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find((c) => !c.hidden && c.getClientRects().length > 0) || null;
  const input = document.getElementById('input');
  const bottom = document.getElementById('bottom');
  const inFlow = (e) => { const c = getComputedStyle(e); return c.display !== 'none' && c.position !== 'absolute' && c.position !== 'fixed'; };
  const under = [...bottom.children].filter(inFlow).reduce((a, d) => a + d.clientHeight, 0);
  const a = document.activeElement;
  const fold = card && card.querySelector('button.perm-fold');
  const shut = card && (card.querySelector('[aria-expanded="false"]') || card);
  const r = card && card.getBoundingClientRect();
  /* The question waiting over the box, and the row of the call that runs print(2). */
  const q = document.querySelector('#dock .question.docked:not(.settled)');
  const qFold = q && q.querySelector('button.q-card-fold');
  const row2 = [...document.querySelectorAll('#log .tool.cc-shell')].find((e) => e.textContent.includes('print(2)')) || null;
  /* The card's answers the arrows go round: its answers shown, then its box for other words. */
  const answers = () => [...card.querySelectorAll('.perm-actions button[data-decision]'), card.querySelector('.perm-deny, textarea')]
    .filter((b) => b && !b.hidden && !b.disabled && b.getClientRects().length > 0);
  return {
    page: innerHeight, log: document.getElementById('log').clientHeight, under, chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    card: card ? { state: card.getAttribute('data-card-state'), role: card.getAttribute('role'), label: card.getAttribute('aria-label'),
      view: parseFloat(card.style.getPropertyValue('--view')), top: r.top, bottom: r.bottom, height: r.height,
      words: (card.querySelector('.perm-what') || {}).textContent || '', details: !!card.querySelector('[role="group"][aria-label="Details of the request"]'),
      fold: fold ? { label: fold.getAttribute('aria-label'), title: fold.title, expanded: fold.getAttribute('aria-expanded') } : null } : null,
    box: { shown: document.getElementById('composer').getClientRects().length > 0, value: input.value, caret: [input.selectionStart, input.selectionEnd],
      bottom: document.getElementById('composer').getClientRects().length > 0 ? document.getElementById('composer').getBoundingClientRect().bottom : null,
      description: input.getAttribute('aria-description'), underFold: input.getAttribute('data-under-fold') },
    bar: { covered: bottom.hasAttribute('data-covered'), image: getComputedStyle(bottom).backgroundImage, padTop: parseFloat(getComputedStyle(bottom).paddingTop) },
    active: a === input ? 'box' : card && a === card ? 'card' : fold && a === fold ? 'fold' : card && card.contains(a) ? 'in-card' : a === document.body ? 'body' : (a && a.tagName) || '',
    onShut: !!shut && a === shut, onWhat: !!card && !!a && a === card.querySelector('.perm-what'), status: document.body.dataset.status || '',
    answer: card ? answers().indexOf(a) : -1, answers: card ? answers().length : 0, lit: card ? answers().findIndex((b) => b.classList.contains('primary')) : -1,
    dark: document.body.classList.contains('vscode-dark'), light: document.body.classList.contains('vscode-light'),
    question: q ? { state: q.getAttribute('data-card-state'), role: q.getAttribute('role'), label: q.getAttribute('aria-label'), folded: q.classList.contains('q-folded'),
      fold: qFold ? { label: qFold.getAttribute('aria-label'), expanded: qFold.getAttribute('aria-expanded'), focused: a === qFold } : null } : null,
    row2: row2 ? { open: row2.classList.contains('open'), shut: row2.classList.contains('shut-row'), command: row2.textContent.includes('$ python3') || row2.textContent.includes('python3 -c'), word: row2.textContent.includes('Command') } : null,
  };
}

let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Whether the card on page `x` has a view written, no taller than the page less the blocks under the log, and fits in
   it: a card over the message box. */
const overFits = (x) => !!x.card && x.card.view > 0 && x.card.view <= x.page - x.under + tol(0.5) && x.card.height <= x.card.view + tol(0.5);
/* Whether the card on page `x` has more room than it had over the box, `over`, the box being out of its way, and no
   more than the page: folded, or in the box's place. */
const wholeFits = (x, over) => !!x.card && x.card.view > over + 0.5 && x.card.view <= x.page + tol(0.5) && x.card.height <= x.card.view + tol(0.5);
/* Whether a folded card on page `x` is one row: no lower than a line of the chat's words, no higher than a few. */
const oneRow = (c, chat) => !!c && c.height >= chat * 1.5 && c.height <= chat * 4;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  PX = await SP.screenPx(page);
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (tid) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', tid);
  const log = path.join(root, 'claude-card-states.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in card states', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const read = () => f.evaluate(readStates);
    /* The page read once `ok` holds of it, or as last read. */
    const once = async (ok, ms = 15000) => (await until(async () => { const y = await read(); return ok(y) ? y : null; }, ms, 150)) || read();
    const box = f.locator('textarea#input');

    const went = await k.send(f, log, TURN);
    check(went && !!(await k.readIn(log, (w) => w.startsWith(TURN))), 'the message goes to the stand-in program', sentIn(log));

    /* The first request, the box empty: over the box. */
    const over = await once((y) => !!y.card && y.card.words.includes('print(1)') && y.card.state === 'over' && overFits(y), 30000);
    if (!check(!!over.card && over.card.state === 'over', 'the first request comes in over the empty message box', over)) return;
    check(over.card.role === 'group' && over.card.label === 'Waiting for permission' && over.card.details,
      'over the box the card is the group Waiting for permission, its details a group of their own', over.card);
    check(over.box.shown && over.box.underFold === 'open' && over.box.description === 'Waiting for permission. Shift+Tab goes to the request.',
      'the box under it says Shift+Tab goes to the request', over.box);
    /* The stop button alone at the end of the empty box's row, set well apart from the mode before it, as in the panel
       when a card is over its box: further from it than the row's buttons are from each other. */
    const stopAt = await f.evaluate(() => {
      const stop = document.getElementById('stop'), send = document.getElementById('send'), mode = stop && stop.parentElement.querySelector('.mode-pick');
      if (!stop || stop.hidden || !mode) return null;
      return { margin: getComputedStyle(stop).marginLeft, send: send.hidden, gap: stop.getBoundingClientRect().left - mode.getBoundingClientRect().right, column: getComputedStyle(stop.parentElement).columnGap };
    });
    check(!!stopAt && stopAt.send && parseFloat(stopAt.margin) > 0 && stopAt.gap > (parseFloat(stopAt.column) || 0) + 0.5,
      'beside the card over the box, the stop button alone at the row\'s end stands further from the mode than the row\'s buttons are from each other', stopAt);
    await shot('claude-card-states-00-over-stop', { features: ['claude-stop-beside-card'], part: EDITOR,
      expect: 'A Claude Code chat tab with the card "Allow this bash command?" over the empty message box. In the box\'s bottom row the mode button ("Manual" or the like) stands well in from the orange stop button at the right end, clearly further apart than the buttons before it are from one another. Not: the mode button right beside the stop button.' });
    check(overFits(over), 'its view is no taller than the page less the blocks under the log, and the card fits in it',
      { view: over.card.view, height: over.card.height, page: over.page, log: over.log, under: over.under });
    /* The permission mode the box's own Shift+Tab would move on: the Shift+Tabs that go to the card leave it as it is. */
    const modeNow = () => f.evaluate(() => { const s = document.querySelector('#tools .send-group .mode-pick select'); return s ? s.value : null; });
    const modeBeforeTabs = await modeNow();
    await box.click();
    await page.keyboard.press('Shift+Tab');
    const toCard = await once((y) => y.answer >= 0);
    check(toCard.answer === 0 && toCard.lit === 0 && !toCard.onShut,
      'Shift+Tab in the box goes to the card\'s answer lit, 1 Yes, as the panel\'s, not to the card itself', { active: toCard.active, answer: toCard.answer, lit: toCard.lit });
    await page.keyboard.press('x');
    const typed = await once((y) => y.active === 'box' && y.box.value === 'x');
    check(typed.active === 'box' && typed.box.value === 'x', 'a letter typed on the card goes to the box', typed.box);
    /* From the answer lit, Shift+Tab goes on through the card's command box and its fold button, then out of the card. */
    await box.fill('');
    await page.keyboard.press('Shift+Tab');
    await once((y) => y.answer === 0);
    await page.keyboard.press('Shift+Tab');
    const onWhat = await once((y) => y.onWhat);
    check(onWhat.onWhat, 'Shift+Tab from the answer lit goes to the card\'s command box', onWhat.active);
    await page.keyboard.press('Shift+Tab');
    const onFold = await once((y) => y.active === 'fold');
    check(onFold.active === 'fold' && !!onFold.card.fold && onFold.card.fold.label === 'Collapse', 'then to the card\'s fold button, Collapse', { active: onFold.active, fold: onFold.card && onFold.card.fold });
    const modeAfterTabs = await modeNow();
    check(!!modeBeforeTabs && modeAfterTabs === modeBeforeTabs, 'the Shift+Tabs that went from the box to the card left the permission mode as it was', { was: modeBeforeTabs, now: modeAfterTabs });
    await shot('claude-card-states-07-shift-tab-fold', { features: ['claude-card-states'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark Modern: the card "Allow this bash command?" over the empty message box, python3 -c "print(1)" in its box, the answers 1 Yes highlighted, 2 and 3 No under it; the arrow button at the card\'s top right has a focus ring and its hover "Collapse" may show; the mode button in the box\'s bottom row still "Manual". Not: a focus ring around the whole card or on an answer, the card folded, or the mode "Plan" or "Accept edits".' });
    await page.keyboard.press('Shift+Tab');
    const out = await once((y) => !['fold', 'card', 'in-card', 'box'].includes(y.active) && y.answer < 0);
    check(!['fold', 'card', 'in-card', 'box'].includes(out.active) && out.answer < 0 && !out.onWhat, 'and then out of the card, which is no stop of its own', out.active);
    /* Down in the empty box goes to the answer after the lit one. */
    await box.fill('');
    await page.keyboard.press('ArrowDown');
    const down = await once((y) => y.answer === 1);
    check(down.answer === 1, 'Down in the empty box goes into the card, to the answer after the lit one', { answer: down.answer, lit: down.lit, active: down.active });
    await box.click();
    await box.fill(DRAFT);

    /* Folded with the pointer: its title, the whole page its view, the focus in the box. */
    await f.locator('.permission:not(.settled) button.perm-fold').first().click();
    /* The card's --view is written a frame after its size changes (claude-command-cap.js measure()), so the step waits
       for it along with the fold. */
    const folded = await once((y) => !!y.card && y.card.state === 'folded' && y.active === 'box' && wholeFits(y, over.card.view));
    check(folded.card && folded.card.state === 'folded' && oneRow(folded.card, folded.chat),
      'folded with the pointer the card is its title, one row', { card: folded.card, chat: folded.chat });
    check(wholeFits(folded, over.card.view), 'folded, its view is more than it had over the box and no more than the page', { view: folded.card.view, over: over.card.view, page: folded.page, log: folded.log });
    check(folded.active === 'box' && folded.box.underFold === '' && folded.card.fold && folded.card.fold.label === 'Expand',
      'the focus goes to the box, which is under a folded card, and the fold button is Expand', { active: folded.active, box: folded.box, fold: folded.card.fold });

    /* Opened with the keys: in the box's place. */
    await box.press('End');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Shift+Tab');
    await once((y) => y.active === 'fold');
    await page.keyboard.press('Enter');
    const opened = await once((y) => !!y.card && y.card.state === 'opened' && !y.box.shown && near(y.card.bottom, over.box.bottom, 1) && wholeFits(y, over.card.view));
    check(opened.card && opened.card.state === 'opened' && !opened.box.shown && opened.bar.covered,
      'opened with Enter the card takes the box\'s place, the box out of the page', { card: opened.card, box: opened.box, bar: opened.bar });
    check(near(opened.card.bottom, over.box.bottom, 1) && opened.card.bottom < opened.page, 'its foot where the box\'s was, over the page\'s foot', { bottom: opened.card.bottom, box: over.box.bottom, page: opened.page });
    check(opened.card.role === null && opened.card.label === null && opened.card.details,
      'in the box\'s place the card is no group, its details still one', opened.card);
    check(wholeFits(opened, over.card.view), 'its view is more than it had over the box and no more than the page', { view: opened.card.view, over: over.card.view, page: opened.page, log: opened.log });
    check(opened.bar.image === 'none' && near(opened.bar.padTop, 0), 'the bar under the log fades no strip over it', opened.bar);
    check(opened.active === 'fold' && opened.card.fold.label === 'Collapse' && opened.card.fold.expanded === 'true',
      'the focus stays on the fold button, now Collapse', { active: opened.active, fold: opened.card.fold });
    await shot('claude-card-states-01-opened-dark', { features: ['claude-card-states'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark Modern whose card "Allow this bash command?" stands where the message box stands, its foot where the box\'s foot was, a little over the tab\'s foot, python3 -c "print(1)" in its box and the answers 1 Yes, 2, 3 No and 4 Tell Claude what to do instead under it, the arrow at its top right pointing down. Not: the message box under or over the card, or a fading strip over the card.' });

    /* Answered with 1: the box back as it was. */
    await page.keyboard.press('1');
    const back = await once((y) => !y.card && y.box.shown && y.active === 'box');
    check(!back.card && back.box.shown && !back.bar.covered && back.box.value === DRAFT && back.box.caret[0] === DRAFT.length - 1 && back.box.caret[1] === DRAFT.length - 1,
      'answered, the box is back with its words and its caret where it was', back.box);
    check(back.active === 'box' && back.box.description === null && back.box.underFold === null, 'the box has the focus and says nothing of a request', { active: back.active, box: back.box });

    /* The second request, the box's words changed since the answer: folded as it comes in. */
    await box.press('End');
    await page.keyboard.type(' more');
    fs.mkdirSync(path.join(folder, path.dirname(STATES.go)), { recursive: true });
    fs.writeFileSync(path.join(folder, STATES.go), '');
    const second = await once((y) => !!y.card && y.card.words.includes('print(2)') && y.card.state === 'folded' && wholeFits(y, over.card.view), 30000);
    check(!!second.card && second.card.state === 'folded' && oneRow(second.card, second.chat),
      'a request coming in while the box holds words changed since the last answer folds to its title', second.card);
    check(second.active === 'box' && second.box.value === `${DRAFT} more` && second.box.underFold === '' && second.box.description === 'Waiting for permission. Shift+Tab goes to the request.',
      'the box keeps its words and the focus, and says Shift+Tab goes to the request', { active: second.active, box: second.box });
    check(second.card.role === 'group' && second.card.label === 'Waiting for permission' && wholeFits(second, over.card.view),
      'the folded card is the group Waiting for permission, its view more than a card over the box has', second.card);
    const freed = await once((y) => !!y.row2 && y.row2.open);
    check(!!freed.row2 && freed.row2.open && !freed.row2.shut && !freed.row2.word,
      'under the folded card the command\'s row is open on its command, with no Command word at its right, as the panel\'s Bash row', freed.row2);
    await page.keyboard.press('1');
    const digit = await once((y) => y.box.value.endsWith('1'));
    check(digit.box.value === `${DRAFT} more1` && !!digit.card && digit.card.state === 'folded', '1 typed in the box types, the folded card left waiting', digit);
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Shift+Tab');
    const toFold = await once((y) => y.active === 'fold');
    check(toFold.active === 'fold' && toFold.card.fold.label === 'Expand', 'Shift+Tab in the box goes to the folded card\'s fold button, Expand', { active: toFold.active, fold: toFold.card && toFold.card.fold });
    await page.keyboard.press('y');
    const toBox = await once((y) => y.active === 'box' && y.box.value.endsWith('y'));
    check(toBox.active === 'box' && toBox.box.value === `${DRAFT} morey`, 'a letter typed on its fold button goes to the box', toBox.box);
    await page.keyboard.press('Backspace');
    /* Enter in the emptied box answers nothing and does nothing. */
    await box.fill('');
    await box.press('Enter');
    const empty = await once((y) => y.box.value === '' && !!y.card && y.card.state === 'folded');
    check(empty.box.value === '' && !!empty.card && empty.card.state === 'folded' && empty.card.words.includes('print(2)'),
      'Enter in the emptied box leaves it empty and the folded card waiting', { box: empty.box, card: empty.card });
    await box.fill(`${DRAFT} more`);
    await shot('claude-card-states-02-folded-dark', { features: ['claude-card-states'], part: EDITOR,
      expect: `A Claude Code chat tab in Dark Modern: over the message box, which holds "${DRAFT} more", a card folded to one row, a blue dot before "Allow this bash command?" and an arrow pointing up at its right. Not: the card's command or answers, or the box empty.` });

    /* Light Modern: the same. */
    await theme('Default Light Modern');
    const lit = await once((y) => y.light && !!y.card && y.card.state === 'folded' && wholeFits(y, over.card.view));
    check(lit.light && near(lit.card.height, second.card.height) && near(lit.card.view, second.card.view) && lit.box.underFold === '',
      'in Light Modern the folded card, its view and the box are those of Dark Modern', { height: [second.card.height, lit.card && lit.card.height], view: [second.card.view, lit.card && lit.card.view] });
    await shot('claude-card-states-03-folded-light', { features: ['claude-card-states'], part: EDITOR,
      expect: `The same Claude Code chat tab in Light Modern: the card folded to one row with its blue dot and "Allow this bash command?" over the message box holding "${DRAFT} more". Not: the card open.` });
    await f.locator('.permission:not(.settled) button.perm-fold').first().click();
    await once((y) => !!y.card && y.card.state === 'opened');
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="allowOnce"]').first().click();
    await once((y) => !y.card && y.box.shown);

    /* The third and fourth at once: the third over the box's unchanged words, the fourth opened after it. */
    fs.writeFileSync(path.join(folder, STATES.again), '');
    const third = await once((y) => !!y.card && y.card.words.includes('print(3)') && !!y.card.state, 30000);
    check(!!third.card && third.card.state === 'over' && third.box.shown, 'with a request answered since the box\'s words changed, the next comes in over them', third.card);
    await f.locator('.permission:not(.settled) button.perm-fold').first().click();
    await once((y) => !!y.card && y.card.state === 'folded');
    await f.locator('.permission:not(.settled) button.perm-fold').first().click();
    await once((y) => !!y.card && y.card.state === 'opened' && y.active === 'fold');
    await page.keyboard.press('1');
    const fourth = await once((y) => !!y.card && y.card.words.includes('print(4)') && y.card.state === 'opened' && y.active === 'card');
    check(!!fourth.card && fourth.card.state === 'opened' && !fourth.box.shown && fourth.bar.covered && fourth.active === 'card',
      'the request waiting behind one answered in the box\'s place comes in opened there, with the focus', fourth);
    await shot('claude-card-states-04-chained-light', { features: ['claude-card-states'], part: EDITOR,
      expect: 'The Claude Code chat tab in Light Modern with the card "Allow this bash command?" for python3 -c "print(4)" standing where the message box stands, its foot where the box\'s foot was. Not: the message box, or the card for print(3).' });
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="allowOnce"]').first().click();
    const back2 = await once((y) => !y.card && y.box.shown && !y.bar.covered);
    check(!back2.card && back2.box.shown && !back2.bar.covered && back2.box.value === `${DRAFT} more`, 'once none waits the box is back with its words', back2);

    /* A question after them, the box's words changed: folded over the box, opened in its place, answered. */
    await box.click();
    await box.press('End');
    await page.keyboard.type(' again');
    fs.writeFileSync(path.join(folder, STATES.ask), '');
    const asked = await once((y) => !!y.question && y.question.state === 'folded', 30000);
    check(!!asked.question && asked.question.state === 'folded' && asked.question.folded && asked.question.role === 'group' && asked.question.label === 'Waiting for your answer',
      'a question coming in while the box holds changed words folds to its title, the group Waiting for your answer', asked.question);
    check(asked.box.shown && asked.box.value === `${DRAFT} more again` && asked.active === 'box' && asked.box.description === 'Waiting for your answer. Shift+Tab goes to the request.',
      'the box keeps its words and the focus, and says Shift+Tab goes to the question', { active: asked.active, box: asked.box });
    check(!!asked.question.fold && asked.question.fold.label === 'Expand' && asked.question.fold.expanded === 'false', 'the question\'s fold button is Expand', asked.question.fold);
    await shot('claude-card-states-05-question-folded-light', { features: ['claude-card-states'], part: EDITOR,
      expect: `A Claude Code chat tab in Light Modern: over the message box, which holds "${DRAFT} more again", a question card folded to one row, its header "Lists" and an arrow pointing up at its right. Not: the question's answers, or the box empty.` });
    await f.locator('#dock .question button.q-card-fold').click();
    const qOpen = await once((y) => !!y.question && y.question.state === 'opened' && !y.box.shown);
    check(!!qOpen.question && qOpen.question.state === 'opened' && !qOpen.question.folded && !qOpen.box.shown && qOpen.bar.covered,
      'opened with its fold button the question takes the box\'s place, the box out of the page', { question: qOpen.question, box: qOpen.box, bar: qOpen.bar });
    check(qOpen.question.role === null && qOpen.question.label === null && qOpen.question.fold && qOpen.question.fold.label === 'Collapse',
      'in the box\'s place the question is no group, its fold button Collapse', qOpen.question);
    await shot('claude-card-states-06-question-opened-light', { features: ['claude-card-states'], part: EDITOR,
      expect: 'The Claude Code chat tab in Light Modern with the question card "Lists" standing where the message box stands: its question "Which list goes first?" and the answers Short list and Long list, Submit answer under them. Not: the message box under or over the card.' });
    await f.locator('#dock .question .q-option').first().click();
    await f.locator('#dock .question button.q-submit').click();
    const qBack = await once((y) => !y.question && y.box.shown && !y.bar.covered);
    check(!qBack.question && qBack.box.shown && !qBack.bar.covered && qBack.box.value === `${DRAFT} more again`,
      'answered, the box is back with its words', { box: qBack.box, bar: qBack.bar });

    /* The fifth over the emptied box: the arrows go into it, Esc there declines it. */
    await box.fill('');
    fs.writeFileSync(path.join(folder, STATES.last), '');
    const fifth = await once((y) => !!y.card && y.card.words.includes('print(5)') && y.card.state === 'over', 30000);
    check(!!fifth.card && fifth.card.state === 'over', 'a request coming in over the emptied box is over', fifth.card);
    await box.click();
    await page.keyboard.press('ArrowUp');
    const up = await once((y) => y.answer >= 0);
    check(up.answer >= 0 && up.answer === up.answers - 1, 'Up in the empty box goes round to the card\'s last part, its box for other words', { answer: up.answer, of: up.answers, active: up.active });
    await box.click();
    await page.keyboard.press('ArrowDown');
    const down2 = await once((y) => y.answer === 1);
    check(down2.answer === 1, 'and Down to the answer after the lit one', { answer: down2.answer, active: down2.active });
    await box.click();
    await page.keyboard.press('Escape');
    const end = await once((y) => !y.card && y.box.shown && y.status === 'idle', 30000);
    check(!end.card && end.box.shown && end.box.value === '' && end.status === 'idle',
      'Esc in the empty box declines the request as Esc on its card does: the box stays empty and the turn goes on to its end', { box: end.box, status: end.status });

    /* In a narrow tab the box comes back twice from under a request opened in its place: when the request is folded to
       its title and when it is answered. Each time the row is drawn in its settled layout as soon as the box
       reappears, not first in the layout fitted while the box was hidden. */
    for (const name of [STATES.go, STATES.again, STATES.ask, STATES.last]) fs.rmSync(path.join(folder, name), { force: true });
    const narrowAt = await widthTo({ page, call, until }, f, NARROW[0]);
    check(!!narrowAt.width && Math.abs(narrowAt.width - NARROW[0]) <= 2, `the tab is made ${NARROW[0]}px wide`, narrowAt);
    /* Pick the mode with the longest name, the widest the mode picker is drawn, so that the row in this narrow tab
       needs its fitting steps. The picker keeps no room beside it for a wider mode's name (pick-room.js keeps that only
       for the channel picker), which the check below holds to. */
    const MODE = '#tools .send-group .mode-pick select';
    const modeWas = await f.evaluate((sel) => { const s = document.querySelector(sel); return s ? s.value : ''; }, MODE).catch(() => '');
    const widest = await f.evaluate((sel) => {
      const s = document.querySelector(sel);
      if (!s) return '';
      const c = document.createElement('canvas').getContext('2d');
      const cs = getComputedStyle(s);
      c.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const opts = [...s.options].filter((o) => !o.hidden);
      return opts.reduce((a, o) => (!a || c.measureText(o.text).width > c.measureText(a.text).width ? o : a), null).value;
    }, MODE).catch(() => '');
    if (widest) await f.selectOption(MODE, widest).catch(() => {});
    /* The longest name is Bypass permissions, which the menu always lists: a conversation that has not been in it goes
       into it only through VS Code's warning (chat/src/ui/chat-panel.js confirmOption), a modal box over the window that
       takes every click until it is answered. Enter in it takes the mode, and the step goes on once the box is shut. */
    if (widest === 'bypassPermissions') {
      check(await BW.answer(page, until, 'Enter'), 'the longest mode name, Bypass permissions, is taken with Enter in its warning, which then shuts', await BW.read(page));
    }
    /* Waits until the picker shows that mode and reserves no space, to within a screen pixel in a zoomed-out window,
       where the select's width and the measured text differ by a fraction of a pixel. Until then it can still hold the
       space reserved for the mode shown before. A failure reports the select's width and the measured width of its
       text. */
    const roomOf = () => f.evaluate(([sel, v]) => {
      const s = document.querySelector(sel);
      if (!s || s.value !== v) return null;
      const c = document.createElement('canvas').getContext('2d');
      const cs = getComputedStyle(s);
      c.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const o = s.options[s.selectedIndex];
      const tools = document.getElementById('tools');
      return { room: s.parentElement.style.getPropertyValue('--pick-room') || '0px', width: s.getBoundingClientRect().width, scrollWidth: s.scrollWidth,
        clientWidth: s.clientWidth, words: o ? c.measureText(o.textContent).width : null, maxWidth: cs.maxWidth, font: c.font,
        lowered: (tools && tools.dataset.lowered) || '' };
    }, [MODE, widest]).catch(() => null);
    let roomLast = null;
    const roomNow = await until(async () => { const x = await roomOf(); if (x) roomLast = x; return x && SP.near(parseFloat(x.room), 0, PX, 0) ? x : null; }, 5000, 100);
    check(!!widest && !!roomNow, 'the longest mode name is selected, with no extra space reserved beside the picker', { widest, ...(roomNow || roomLast || {}) });
    const again = await k.send(f, log, `${TURN} once more`);
    check(again, 'the turn is sent again from the empty box', sentIn(log));
    const foldBtn = () => f.locator('.permission:not(.settled) button.perm-fold').first();
    /* Opens the waiting request with its fold button; it arrives folded over the box. */
    const openIt = async (words) => {
      const y = await once((x) => !!x.card && x.card.words.includes(words) && !!x.card.state, 30000);
      for (let i = 0; i < 3 && y.card && ((await read()).card || {}).state !== 'opened'; i++) {
        await foldBtn().click();
        await sleep(300);
      }
      return once((x) => !!x.card && x.card.words.includes(words) && x.card.state === 'opened' && !x.box.shown);
    };
    /* Reads the row on every frame while `act` brings the box back and for BACK_FRAMES frames after; returns the
       readings taken with the box shown. */
    const backWith = async (act, done) => {
      await f.evaluate(FR.startRows);
      await act();
      const y = await once(done);
      const from = await f.evaluate(FR.rowsCount).catch(() => -1);
      await until(async () => ((await f.evaluate(FR.rowsCount).catch(() => -1)) >= from + BACK_FRAMES ? true : null), 10000, 100);
      const samples = (await f.evaluate(FR.rowsStop).catch(() => null)) || [];
      return { y, shown: samples.filter((x) => x.box > 0) };
    };
    const folds = () => backWith(() => foldBtn().click(), (y) => !!y.card && y.card.state === 'folded' && y.box.shown);
    const answers = () => backWith(() => f.locator('.permission:not(.settled) .perm-actions > button[data-decision="allowOnce"]').first().click(),
      (y) => !y.card && y.box.shown && !y.bar.covered);
    /* The row's steps after a fresh fit at the page's width, triggered the same way a change to the row's parts
       triggers one. */
    const fittedAgain = () => f.evaluate(async () => {
      const model = document.querySelector('#tools .model-pill');
      if (model) { model.classList.add('cc-refit'); model.classList.remove('cc-refit'); }
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return document.getElementById('tools').dataset.lowered || '';
    }).catch(() => null);
    const sameFromFirst = async (got, width, how) => {
      const breaks = FR.shapeBreaks(got.shown);
      const first = got.shown[0], last = got.shown[got.shown.length - 1];
      const fresh = await fittedAgain();
      check(!!last && !!last.lowered && last.lowered === fresh, `${how}, at ${width}px the row under the box has the same steps as a fresh fit`,
        { kept: last && FR.shapeOf(last), fresh });
      check(!!first && !breaks.length && FR.shapeOf(first) === FR.shapeOf(last),
        `${how}, the row's layout does not change after the box's first frame back`,
        { first: first && FR.shapeOf(first), last: last && FR.shapeOf(last), breaks: breaks.slice(0, 10), frames: got.shown.length });
    };
    const firstOpen = await openIt(STATES.first);
    check(!!firstOpen.card && firstOpen.card.state === 'opened' && !firstOpen.box.shown, `at ${NARROW[0]}px the request opens in the box's place and hides the box`, firstOpen.card);
    await sameFromFirst(await folds(), NARROW[0], 'folded to its title at the width the box left at');
    await openIt(STATES.first);
    await sameFromFirst(await answers(), NARROW[0], 'answered at the width the box left at');
    fs.writeFileSync(path.join(folder, STATES.go), '');
    const nextOpen = await openIt(STATES.second);
    check(!!nextOpen.card && nextOpen.card.state === 'opened' && !nextOpen.box.shown, 'the next request is opened in the box\'s place', nextOpen.card);
    const widened = await widthTo({ page, call, until }, f, NARROW[1]);
    check(!!widened.width && Math.abs(widened.width - NARROW[1]) <= 2, `the tab is resized to ${NARROW[1]}px while the box is hidden`, widened);
    await sameFromFirst(await folds(), NARROW[1], `folded to its title after the tab was made ${NARROW[1]}px wide meanwhile`);
    if (modeWas) await f.selectOption(MODE, modeWas).catch(() => {});
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) {
      await k.close(id);
      await until(async () => (((await k.tabs()) || []).some((x) => x.id === id) ? null : true), 10000, 200);
    }
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readStates };
