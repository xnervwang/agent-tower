// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's question about a folder it does not trust, which the side bar's empty Claude Code page asks as soon as
 * it is up (VS Code's modal box "Trust this folder in Claude Code?", askTrustAhead in chat/src/ui/chat-panel.js), for
 * the steps that go on to click in that page: while the box is up it takes every click in the window. settle() waits
 * until the question is settled one way or the other, and answers the box with Cancel, so that nothing starts and
 * Claude Code's record of the folder is left as it is. A record that trusts the folder is not taken to mean no box
 * comes: the page asks as its own conversation reads the folder's trust, so the box is waited for there too, for
 * `quietMs`. It resolves to:
 *   'box'     the box came up and Cancel put it away
 *   'line'    the page shows its line that the folder is not trusted: this window answered the box before, so no box
 *             comes
 *   'record'  Claude Code's record trusts the folder and no box came in `quietMs`
 *   ''        none of these in the time given
 */
const TRUST = 'Trust this folder in Claude Code?';

async function settle({ page, call, until }, frame, folder, ms = 30000, quietMs = 10000) {
  const recorded = folder ? await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).folderTrust(arg).trusted === true;`, folder).catch(() => false) : false;
  const box = page.locator('.monaco-dialog-box', { hasText: TRUST });
  const lineShown = () => frame.evaluate(() => { const l = document.querySelector('#dock > .trust-line'); return !!l && !l.hidden && l.getClientRects().length > 0; }).catch(() => false);
  const seen = await until(async () => ((await box.count()) > 0 ? 'box' : (await lineShown()) ? 'line' : null), recorded ? quietMs : ms);
  if (!seen) return recorded ? 'record' : '';
  if (seen !== 'box') return seen;
  await box.locator('.monaco-button', { hasText: 'Cancel' }).first().click();
  return (await until(async () => ((await box.count()) === 0) || null, 5000)) ? 'box' : 'box still up';
}

module.exports = { settle, TRUST };
