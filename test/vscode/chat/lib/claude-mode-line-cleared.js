// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Clears the auto mode lines closed on this computer for a window step that looks at one, and puts them back after it.
 * A close made by an earlier step stays in two places: the extension's record in the chat pages' folder
 * (chat/src/host/claude-mode-line-kept.js), which the extension reads before it tells a page about auto mode, and the
 * closing page's own storage (media/claude-permission-mode.js KEYS), which the page reads each time it draws the line.
 *
 *   clearKept(call)  empties the extension's record; resolves to a function that puts the record back as it was, or
 *                    leaves nothing closed if there was no record
 *   clearPage(f)     removes the closed lines from the storage of the page in frame `f`
 */
const path = require('path');
const PM = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'media', 'claude-permission-mode.js'));

async function clearKept(call) {
  const kept = await call(`const fs = require("fs"), path = require("path");
    const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const K = require(path.join(e.extensionPath, "chat", "src", "host", "claude-mode-line-kept.js"));
    const file = K.fileOf();
    let text = null;
    try { text = fs.readFileSync(file, "utf8"); } catch (_) { text = null; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "{}\\n");
    return { file, text };`).catch(() => null);
  return async () => {
    if (kept) await call('require("fs").writeFileSync(arg[0], arg[1]); return true;', [kept.file, kept.text === null ? '{}\n' : kept.text]).catch(() => {});
  };
}

const clearPage = (f) => f.evaluate((keys) => { for (const k of keys) localStorage.removeItem(k); }, Object.values(PM.KEYS));

module.exports = { clearKept, clearPage };
