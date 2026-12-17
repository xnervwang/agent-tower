// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The focus taken out of a chat page and given back as VS Code gives it back once another part of the window had it
 * (the Explorer shown, then the editor group focused again), for the window steps that check where it lands
 * (media/chat.js focusBack). The page's own handling of the focus coming back runs in a task the window's focus event
 * starts; a listener put after the page's starts one too, which runs after it, and that is what is waited for. Given
 * back also by a click on the log's empty room, as the agents' panels' lists of messages take one, and a click there
 * with the page keeping the focus.
 */

/* In the page: counts each time the page has the focus back, once the page's own handling of it has run. Put once. */
function counter() {
  if (window.__focusBacks !== undefined) return;
  window.__focusBacks = 0;
  window.addEventListener('focus', () => { setTimeout(() => { window.__focusBacks++; }, 0); });
}

/* In the page: where the focus is: 'body' with nothing focused, 'message box', 'log', 'deny box' (a request card's box
   of words to deny with), 'answer <decision>' for an answer of a request card, or 'elsewhere'; whether the page has
   the focus; and the decision of the answer the waiting request's card lights (`lit`). */
function where() {
  const a = document.activeElement;
  let at = 'elsewhere';
  if (!a || a === document.body || a === document.documentElement) at = 'body';
  else if (a === document.getElementById('input')) at = 'message box';
  else if (a === document.getElementById('log')) at = 'log';
  else if (a.classList.contains('perm-deny')) at = 'deny box';
  else if (a.dataset && a.dataset.decision && a.closest('.permission')) at = `answer ${a.dataset.decision}`;
  const lit = document.querySelector('#log .permission:not(.settled) .perm-actions > button.primary[data-decision]:not([hidden])');
  return { at, hasFocus: document.hasFocus(), lit: lit ? lit.dataset.decision : '' };
}

/* In the page: a point of the log's empty room, relative to the log, that a click on reaches the log itself or an
   element in it with no words, no control and the arrow cursor under it: the top right first, where no row is. */
function blankOfLog() {
  const log = document.getElementById('log');
  const b = log.getBoundingClientRect();
  const controls = 'a, button, input, textarea, select, label, summary, [role="button"], [contenteditable], img, svg, pre, code';
  const onWords = (x, y) => {
    const r = document.caretRangeFromPoint(x, y);
    const n = r && r.startContainer;
    if (!n || n.nodeType !== 3 || !n.textContent.trim()) return false;
    const w = document.createRange();
    w.selectNodeContents(n);
    return [...w.getClientRects()].some((q) => x >= q.left && x <= q.right && y >= q.top && y <= q.bottom);
  };
  for (const strict of [true, false]) {
    for (let y = b.top + 8; y < b.bottom - 8; y += 10) {
      for (let x = b.right - 30; x > b.left + 8; x -= 25) {
        const t = document.elementFromPoint(x, y);
        if (!t || !log.contains(t) || t.closest(controls) || onWords(x, y)) continue;
        if (strict && t !== log && (t.innerText || '').trim()) continue;
        const cursor = getComputedStyle(t).cursor;
        if (cursor !== 'auto' && cursor !== 'default') continue;
        return { x: Math.round(x - b.left), y: Math.round(y - b.top) };
      }
    }
  }
  return null;
}

/* A click on the log's empty room in `frame` with the page keeping the focus: { clicked, at, hasFocus, lit }. */
async function clickLog({ until }, frame) {
  const spot = await frame.evaluate(blankOfLog);
  if (!spot) return { clicked: false, ...(await frame.evaluate(where)) };
  await frame.locator('#log').click({ position: spot });
  await until(async () => ((await frame.evaluate(() => document.activeElement && document.activeElement.id)) === 'log' ? true : null), 2000, 100);
  return { clicked: true, ...(await frame.evaluate(where)) };
}

/* Takes the focus out of the page in `frame` and gives it back by a click on the log's empty room: { left, clicked,
   back, at, hasFocus, lit }, as awayAndBack. */
async function awayAndBackByLog({ call, until }, frame) {
  const exec = (command) => call(`await vscode.commands.executeCommand(${JSON.stringify(command)}); return true;`);
  await frame.evaluate(counter);
  const spot = await frame.evaluate(blankOfLog);
  const before = await frame.evaluate(() => window.__focusBacks);
  await exec('workbench.view.explorer');
  const left = await until(async () => (!(await frame.evaluate(() => document.hasFocus())) ? true : null), 5000, 100);
  if (spot) await frame.locator('#log').click({ position: spot });
  const back = await until(async () => ((await frame.evaluate(() => window.__focusBacks)) > before ? true : null), 5000, 100);
  return { left: !!left, clicked: !!spot, back: !!back, ...(await frame.evaluate(where)) };
}

/* Takes the focus out of the page in `frame` and gives it back: { left, back, at, hasFocus }, `left` and `back` saying
   whether the page lost the focus and had it back, `at` where the focus is once the page's own handling has run. */
async function awayAndBack({ call, until }, frame) {
  const exec = (command) => call(`await vscode.commands.executeCommand(${JSON.stringify(command)}); return true;`);
  await frame.evaluate(counter);
  const before = await frame.evaluate(() => window.__focusBacks);
  await exec('workbench.view.explorer');
  const left = await until(async () => (!(await frame.evaluate(() => document.hasFocus())) ? true : null), 5000, 100);
  await exec('workbench.action.focusActiveEditorGroup');
  const back = await until(async () => ((await frame.evaluate(() => window.__focusBacks)) > before ? true : null), 5000, 100);
  return { left: !!left, back: !!back, ...(await frame.evaluate(where)) };
}

module.exports = { awayAndBack, awayAndBackByLog, clickLog, blankOfLog, where, counter };
