// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * VS Code's warning that a Claude Code page asks before it goes into Bypass permissions (chat/src/host/
 * claude-bypass-ask.js), for the window steps that pick the mode:
 *   ASK                          its words: { title, detail, enter }
 *   read(page)                   the warning as the window draws it, { message, detail, buttons }, or null while none
 *                                shows
 *   answer(page, until, label)   presses its button `label` ('Enter' or 'Cancel') once it shows; resolves to whether it
 *                                showed and shut
 *   pick(page, f, until, label)  opens the mode menu of chat page `f`, picks Bypass permissions there and answers the
 *                                warning with `label`; resolves to whether the warning showed and shut
 */
const { BYPASS_ASK } = require('../../../../chat/src/host/claude-bypass-ask');

const BOX = '.monaco-dialog-box';

function read(page) {
  return page.evaluate((title) => {
    const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent && (e.textContent || '').includes(title));
    if (!b) return null;
    const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
    return { message: text(b.querySelector('.dialog-message-text')), detail: text(b.querySelector('.dialog-message-detail')),
      buttons: [...b.querySelectorAll('.dialog-buttons .monaco-button')].map(text) };
  }, BYPASS_ASK.title).catch(() => null);
}

async function answer(page, until, label, ms = 10000) {
  if (!await until(async () => (await read(page)) || null, ms, 100)) return false;
  const box = page.locator(BOX, { hasText: BYPASS_ASK.title });
  await box.locator('.dialog-buttons .monaco-button', { hasText: new RegExp(`^${label}$`) }).first().click({ timeout: 5000 });
  return !!await until(async () => (!(await read(page)) ? true : null), 5000, 100);
}

async function pick(page, f, until, label) {
  await f.locator('.send-group .mode-pick').first().click({ timeout: 5000 });
  const row = f.locator('.mode-menu .mode-row[data-mode="bypassPermissions"]');
  if (!await until(async () => ((await row.count()) > 0) || null, 5000, 100)) return false;
  await row.first().click({ timeout: 5000 });
  return answer(page, until, label);
}

module.exports = { ASK: BYPASS_ASK, read, answer, pick };
