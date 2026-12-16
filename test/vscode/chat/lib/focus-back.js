// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The focus taken out of a chat page and given back as VS Code gives it back once another part of the window had it
 * (the Explorer shown, then the editor group focused again), for the window steps that check where it lands
 * (media/chat.js focusBack). The page's own handling of the focus coming back runs in a task the window's focus event
 * starts; a listener put after the page's starts one too, which runs after it, and that is what is waited for.
 */

/* In the page: counts each time the page has the focus back, once the page's own handling of it has run. Put once. */
function counter() {
  if (window.__focusBacks !== undefined) return;
  window.__focusBacks = 0;
  window.addEventListener('focus', () => { setTimeout(() => { window.__focusBacks++; }, 0); });
}

/* In the page: where the focus is: 'body' with nothing focused, 'message box', 'deny box' (a request card's box of
   words to deny with), 'answer <decision>' for an answer of a request card, or 'elsewhere'; and whether the page has
   the focus. */
function where() {
  const a = document.activeElement;
  let at = 'elsewhere';
  if (!a || a === document.body || a === document.documentElement) at = 'body';
  else if (a === document.getElementById('input')) at = 'message box';
  else if (a.classList.contains('perm-deny')) at = 'deny box';
  else if (a.dataset && a.dataset.decision && a.closest('.permission')) at = `answer ${a.dataset.decision}`;
  return { at, hasFocus: document.hasFocus() };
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

module.exports = { awayAndBack, where, counter };
