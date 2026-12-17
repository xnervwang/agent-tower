// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a Claude Code Edit while its own permission request waits, as the Claude Code panel's new look holds it,
 * for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-row-waits.js;
 * chat/media/claude-row-waits.js, claude-row-waits.css, chat/media/chat.js): while the card is open the row's head is no
 * button, out of the tab order and takes no focus, has no aria-expanded and no arrow, the pointer over it is not the hand,
 * and a click on it opens nothing, the change under it not drawn; in a dark and a light theme. The card
 * folded to its title gives the row back, opened on its change by itself; the card unfolded holds it again, its change
 * not drawn though the row is open. Once allowed the row is a button again, opens on its change with "+1 −1", and a
 * click on its count shuts it, one on the tool's name doing nothing. A row given back whose count folds its change has
 * that count as its one button, as the panel's: the head is then no button of its own, out of the tab order with no
 * aria-expanded and the page's own pointer over it, and the count is in the tab order, expanded while the change
 * shows. The theme is put back.
 */
const C = require('./t2-cards');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-row-waits] Raise the rate of the plan.';

/* The Edit's row: whether it is held and open, its head's role, tab index attribute, aria-expanded and title, the pointer
   over its head, how its arrow and its body show, whether its count has the caret after it in place of that arrow
   (claude-ended-fold.js), the role, tab index attribute and aria-expanded of that count where it is such a button
   (fold), whether the row's one button says it is open (opens: the count's where there is one, else the head's), the
   rows of its change drawn in sight, its state's words, whether its call runs, and the theme's kind. Null when there is
   no such row. */
function readRow() {
  const tool = document.querySelector('#log .tool[data-tool="Edit"]');
  if (!tool) return null;
  const head = tool.querySelector(':scope > .tool-head');
  const chev = head && head.querySelector(':scope > .chev');
  const body = tool.querySelector(':scope > .tool-body');
  const shown = (n) => !!n && n.getClientRects().length > 0;
  const count = head.querySelector(':scope > .tool-state.ended-fold');
  return {
    held: tool.classList.contains('waits-card'), open: tool.classList.contains('open'), running: tool.classList.contains('state-running'),
    role: head.getAttribute('role'), tabindex: head.getAttribute('tabindex'), expanded: head.getAttribute('aria-expanded'), title: head.getAttribute('title') || '',
    fold: count ? { role: count.getAttribute('role'), tabindex: count.getAttribute('tabindex'), expanded: count.getAttribute('aria-expanded') } : null,
    opens: (count || head).getAttribute('aria-expanded'),
    cursor: getComputedStyle(head).cursor, chev: chev ? getComputedStyle(chev).display : 'none', body: body ? getComputedStyle(body).display : 'none',
    caret: [...head.querySelectorAll(':scope > .tool-state > .ended-caret')].some((c) => c.getBoundingClientRect().width > 0),
    rows: body ? [...body.querySelectorAll('.diff-row')].filter(shown).length : 0,
    state: (head.querySelector(':scope > .tool-state') || {}).textContent || '',
    light: document.body.classList.contains('vscode-light'),
  };
}
/* Puts the focus on the Edit's head as a script can, and says whether the head then has it. */
function focusHead() {
  const head = document.querySelector('#log .tool[data-tool="Edit"] > .tool-head');
  if (!head) return null;
  document.getElementById('input').focus();
  head.focus();
  return document.activeElement === head;
}
/* Scrolls the log so that the Edit's row is in its upper part, the card under it. */
function bringIn() {
  const tool = document.querySelector('#log .tool[data-tool="Edit"]');
  if (tool) tool.scrollIntoView({ block: 'center' });
  return !!tool;
}

/* A held head: no button, out of the tab order, nothing of open or shut, no hover title, no arrow, the page's own pointer,
   its change not drawn. */
const held = (x) => !!x && x.held && x.role === null && x.tabindex === null && x.expanded === null && !x.title && x.chev === 'none' && !x.caret && x.cursor === 'auto'
  && x.body === 'none' && x.rows === 0;
/* A row given back: its count, with the caret after it, the one button in the tab order, the head no button then and
   the page's own pointer over it, as the panel's; or, with no such count, the head a button in the tab order with its
   arrow and the hand pointer over it. */
const OPEN_OR_SHUT = /^(true|false)$/;
const button = (x) => !!x && !x.held && (x.fold
  ? x.cursor === 'auto' && x.caret && x.role === null && x.tabindex === null && x.expanded === null && x.fold.role === 'button' && x.fold.tabindex === '0' && OPEN_OR_SHUT.test(x.fold.expanded || '')
  : x.cursor === 'pointer' && x.role === 'button' && x.tabindex === '0' && OPEN_OR_SHUT.test(x.expanded || '') && x.chev !== 'none');

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const { RATES, DONE } = C.turnOf('claude-row-waits');
  C.putFiles(folder, { [RATES.file]: RATES.before });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in row waits' });
  if (!conv) return;
  const { f } = conv;
  const row = () => f.evaluate(readRow);
  const rowWhen = (pred, ms = 15000) => until(async () => { const x = await row(); return pred(x) ? x : null; }, ms, 200);
  const away = () => pointerAway(t.page, f, until);
  /* The tool's name on the head, in the box it shares with the file's name (tool-file-row.js lead); not the file's name,
     which opens the file. */
  const HEAD_NAME = '#log .tool[data-tool="Edit"] > .tool-head .tool-name';
  /* The count that folds the row's change once the row is given back (claude-ended-fold.js). */
  const COUNT = '#log .tool[data-tool="Edit"] > .tool-head > .tool-state.ended-fold';
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);
    const card = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((x) => x.label === 'Make this edit to' && x.tool === 'rates.py?') || null; }, 30000, 300);
    if (!check(!!card, 'the Edit of rates.py asks with its card', await f.evaluate(C.readCards))) return;

    // RW1. While the card is open: the row's head is no button, opens nothing on a click and takes no focus.
    const waiting = await rowWhen(held) || await row();
    check(held(waiting) && waiting.running && !waiting.open,
      "while its request waits the Edit's head is no button, out of the tab order, with no aria-expanded, no title and no arrow, the page's own pointer over it rather than the hand, its change not drawn", waiting);
    await C.tap(f, HEAD_NAME);
    await away();
    const clicked = await row();
    check(held(clicked) && !clicked.open, 'a click on its head opens nothing', clicked);
    /* Out of the tab order and taking no focus, it gets no key: Enter on the page still answers the card. */
    check(await f.evaluate(focusHead) === false, 'and it takes no focus, so no key reaches it', null);
    await f.evaluate(bringIn);
    await away();
    await shot('claude-row-waits-01-held-dark', { features: ['claude-row-waits'], part: C.EDITOR,
      expect: 'In the conversation the row "Edit rates.py waits", closed, no words and no arrow at its right (the Open diff button may show there); under it the card "Make this edit to rates.py?" with the change RATE = 0.05 to RATE = 0.07 and its answers Yes, "Yes, allow all edits and deletes this session", No and "Tell Claude what to do instead". Not: the row open on its change above the card, or an arrow at the row\'s right.' });

    // RW2. A light theme: held the same.
    const light = await call(`const all = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || []);
      const x = all.find((e) => e.uiTheme === "vs" && /light_modern|light_plus/.test(e.path || "")); return x ? (x.id || x.label) : null;`);
    if (check(!!light, 'VS Code has its light theme to pick', light)) {
      changedTheme = true;
      await setTheme(light);
      const lit = await rowWhen((x) => !!x && x.light) || await row();
      check(held(lit) && lit.light, `with the light theme ${light} the head is held the same`, lit);
      await C.tap(f, HEAD_NAME);
      await away();
      const litClicked = await row();
      check(held(litClicked) && !litClicked.open, 'and a click on it opens nothing there too', litClicked);
      await f.evaluate(bringIn);
      await shot('claude-row-waits-02-held-light', { features: ['claude-row-waits'], part: C.EDITOR,
        expect: 'The window in a light theme. The row "Edit rates.py waits" closed with no arrow at its right (the Open diff button may show there), the card "Make this edit to rates.py?" under it with its change and answers. Not: the row open on its change.' });
      await setTheme(themeWas);
      changedTheme = false;
      await rowWhen((x) => !!x && !x.light, 20000);
    }

    // RW3. The card folded to its title gives the row back: a button again, opened on its change by itself
    // (lib/claude-row-folds.js has the rest of that state).
    await C.tap(f, '#log .permission:not(.settled) button.perm-fold');
    const opened = await rowWhen((x) => button(x) && x.open && x.body !== 'none' && x.rows > 0) || await row();
    check(button(opened) && opened.open && opened.opens === 'true' && opened.rows > 0,
      'with the card folded to its title the row has its button again, its count with the caret after it, the head out of the tab order with the page\'s own pointer over it, and the row opens on its change by itself', opened);
    await f.evaluate(bringIn);
    await away();
    await shot('claude-row-waits-03-card-folded', { features: ['claude-row-waits'], part: C.EDITOR,
      expect: 'The row "Edit rates.py waits" open on its change, RATE = 0.05 removed and RATE = 0.07 added; at the foot of the log the card folded to its title "Make this edit to rates.py?" alone, its arrow pointing up. Not: the card\'s change or its answers drawn, or the row closed.' });

    // RW4. Unfolded, the card holds the row again: its change is not drawn though the row was opened.
    await C.tap(f, '#log .permission:not(.settled) button.perm-fold');
    const again = await rowWhen(held) || await row();
    check(held(again) && again.open, 'unfolded, the card holds the row again: no button, no arrow, its change not drawn though the row stays opened', again);

    // RW5. Allowed: a button again, open on the lines it changed, and a click shuts it.
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${card.request}"]`);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, RATES.file) === RATES.before.replace(RATES.old, RATES.new), 'the Edit was made', C.fileText(folder, RATES.file));
    const ran = await rowWhen((x) => button(x) && !x.running && x.open && x.rows > 0) || await row();
    check(button(ran) && ran.open && ran.state.replace(/\s+/g, ' ').trim() === '+1 −1', 'once allowed and run its count "+1 −1" is the row\'s button again, open on the lines it changed', ran);
    /* A click on the tool's name opens and shuts nothing, as the panel's head; the count's click after it shuts the row. */
    await C.tap(f, HEAD_NAME);
    await C.tap(f, COUNT);
    const shut = await rowWhen((x) => button(x) && !x.open) || await row();
    check(button(shut) && !shut.open && shut.opens === 'false' && shut.body === 'none', 'and a click on its name does nothing, one on its count shuts it', shut);
    await C.tap(f, COUNT);
    const reopened = await rowWhen((x) => button(x) && x.open && x.rows > 0) || await row();
    check(button(reopened) && reopened.open, 'and opens it again', reopened);
    await f.evaluate(bringIn);
    await away();
    await shot('claude-row-waits-04-allowed', { features: ['claude-row-waits'], part: C.EDITOR,
      expect: 'The row "Edit rates.py waits" with "+1 −1" and its arrow at its right, open on line 4, line 5 removed (RATE = 0.05) and added (RATE = 0.07) and line 6, numbered as in the file; then the reply "The rate is now 0.07.". Not: a card still waiting, or the row shut.' });
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readRow };
