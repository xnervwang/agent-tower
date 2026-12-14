// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two pages of a Codex conversation as Codex's own page has them, for test/vscode/chat/run.js, drawn in the page of a
 * new conversation by posting it what the extension posts. First a conversation that takes no message, as one started
 * with no folder open: its caps say so (chat/src/host/send-blocked.js), and a message sent from it brings up the
 * dialog "Unable to send message" in the page, which OK, its close button and Escape each close, the message staying in
 * the box and nothing going to the agent. Then the red row of a conversation that did not open
 * (chat/src/host/resume-failed.js), whose close button puts the row away.
 */
const NO_FOLDER = 'Please open a folder or workspace to continue';
const FAILED = 'Failed to resume chat\nno rollout found for thread id 01a00000-0000-7000-8000-000000000000';

/* What the page shows of the dialog and the box. */
function readDialog() {
  const cover = document.querySelector('.sb-cover');
  const box = cover && !cover.hidden ? cover.querySelector('[role=dialog]') : null;
  return { open: !!box, title: box ? box.querySelector('.sb-title').textContent : '', text: box ? box.querySelector('.sb-text').textContent : '',
    buttons: box ? [...box.querySelectorAll('button')].map((b) => b.textContent.trim() || b.getAttribute('aria-label')) : [],
    focus: (document.activeElement && (document.activeElement.id || document.activeElement.className)) || '',
    input: document.getElementById('input').value, users: document.querySelectorAll('#log .msg.user').length };
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  await sleep(1500);
  const chat = await frameWith(page, '#input', 20000);
  if (!check(!!chat, 'a new conversation opens for the pages of a Codex conversation')) return;
  await chat.evaluate((m) => window.postMessage({ type: 'caps', images: true, sendBlock: { title: 'Unable to send message', message: m }, now: Date.now() }, '*'), NO_FOLDER);
  const users = await chat.evaluate(() => document.querySelectorAll('#log .msg.user').length);
  await chat.fill('#input', 'This message has nowhere to go.');
  const send = async () => { await chat.press('#input', 'Enter'); return until(async () => { const d = await chat.evaluate(readDialog); return d.open ? d : null; }, 5000); };
  const shown = await send();
  check(!!shown && shown.title === 'Unable to send message' && shown.text === NO_FOLDER && shown.buttons.join(', ') === 'OK, Close dialog' && /sb-ok/.test(shown.focus),
    "a message sent brings up Codex's dialog in the page: its title, the reason, OK with the focus and the close button", shown);
  check(!!shown && shown.input === 'This message has nowhere to go.' && shown.users === users, 'the message stays in the box and is not sent', shown);
  await shot('cx3-codex-no-folder', { features: ['codex no folder'], part: '#workbench\\.parts\\.editor',
    expect: 'Over the dimmed page a wide dialog with round corners: "Unable to send message" in bold, "Please open a folder or workspace to continue" under it in grey, a wide blue OK, and a close button at its top right corner. Under it the message box still holds "This message has nowhere to go."' });
  const closedBy = async (how) => {
    if (how === 'Escape') await page.keyboard.press('Escape');
    else await chat.evaluate((label) => { const b = [...document.querySelectorAll('.sb-dialog button')].find((x) => (x.textContent.trim() || x.getAttribute('aria-label')) === label); if (b) b.click(); }, how);
    return until(async () => { const d = await chat.evaluate(readDialog); return d.open ? null : d; }, 5000);
  };
  for (const how of ['OK', 'Close dialog', 'Escape']) {
    if (how !== 'OK' && !(await send())) { check(false, `the dialog comes up again before ${how}`); continue; }
    const after = await closedBy(how);
    check(!!after && after.input === 'This message has nowhere to go.' && after.focus === 'input' && after.users === users,
      `${how} closes it, the message still in the box, which has the focus`, after);
  }
  await chat.evaluate((text) => window.postMessage({ type: 'readOnly', text, retry: true, error: true, now: Date.now() }, '*'), FAILED);
  const bar = await until(() => chat.evaluate(() => { const b = document.getElementById('heldBar'); return b && !b.hidden ? [...b.querySelectorAll('button')].filter((x) => !x.hidden).map((x) => x.textContent.trim() || x.getAttribute('aria-label')) : null; }), 5000);
  check(!!bar && bar.join(', ') === 'Retry, Close', "the red row of a conversation that did not open has Retry and a close button after it, as on Codex's page", bar);
  await chat.evaluate(() => { const x = document.querySelector('#heldBar .held-close'); if (x) x.click(); });
  const gone = await until(() => chat.evaluate(() => { const b = document.getElementById('heldBar'); return b && b.hidden ? true : null; }), 5000);
  check(gone === true, 'its close button puts the row away', gone);
  await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
}

module.exports = { run, readDialog };
