// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The auto mode lines closed on this computer (chat/media/claude-permission-mode.js), for the window steps of
 * test/vscode/chat/run.js that close a line or need one to show. A closed line is kept twice: by the chat pages in
 * their own storage, which the chat tabs share, and by the extension in a file of the chat pages' folder
 * (chat/src/host/claude-mode-line-kept.js) that it names with every auto mode message it posts. A line one step closes
 * so stays closed in every page a later step opens, even once that page's storage is cleared, until the file is too.
 *
 *   keepFile(call, { clear })  reads the file, and empties it with `clear`; resolves with a function that puts it back
 *                              as it was, removed again where there was none
 *   keepPage(f, { clear })     the same for the pages' storage of the lines, on frame `f` of a chat page; the function it
 *                              resolves with takes the frame of any chat page, the storage being theirs in common
 *   closedKinds(call)          the kinds the file holds closed ('fromDefault', 'on')
 *   autoFirst(f, until)        on frame `f` of a first chat page, picks Auto when the program reports another mode. A
 *                              new conversation starts in the mode used last in this window
 *                              (chat/src/host/claude-settings.js), an earlier step may have left that at another mode,
 *                              and the line shows only in auto mode. Resolves with { was, picked, ok }: the mode the
 *                              program reported ('' if it reported none within 30 s), whether Auto was picked, and
 *                              whether the page then shows Auto with its line, which means the extension has stored
 *                              the pick before a second page asks for its mode
 *   modeBack(f, was, until)    on frame `f` of any chat page, picks `was` again after autoFirst() picked Auto, so that
 *                              the mode used last is restored
 *   autoShown                  in the page: whether it is in Auto with the auto mode line docked on top of its message box
 *
 * `call` is run.js's: it runs its code in the extension host, `arg` its second argument; `until` is run.js's too.
 */
const path = require('path');
const PM = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'media', 'claude-permission-mode.js'));

/* In the extension host: the record's module of the extension installed in the window. */
const KEPT = `const fs = require("fs"), path = require("path");
  const e = vscode.extensions.getExtension("xnervwang.agent-tower");
  const K = require(path.join(e.extensionPath, "chat", "src", "host", "claude-mode-line-kept.js"));`;

/* In the extension host: the file's path and text, null where there is no file; emptied with arg.clear. */
const READ = `${KEPT}
  const file = K.fileOf();
  let text = null;
  try { text = fs.readFileSync(file, "utf8"); } catch (_) { return { file, text: null }; }
  if (arg && arg.clear) fs.writeFileSync(file, "{}\\n");
  return { file, text };`;

/* In the extension host: file arg.file holding arg.text again, or removed where that is null. */
const PUT = `const fs = require("fs");
  if (arg.text === null) fs.rmSync(arg.file, { force: true });
  else fs.writeFileSync(arg.file, arg.text);
  return true;`;

async function keepFile(call, { clear = false } = {}) {
  const was = await call(READ, { clear });
  return () => call(PUT, { file: was.file, text: was.text });
}

/* In the page: each key's value, null where it has none, the keys removed with `clear`. */
function readStore({ keys, clear }) {
  const out = {};
  for (const k of keys) {
    out[k] = localStorage.getItem(k);
    if (clear) localStorage.removeItem(k);
  }
  return out;
}

/* In the page: puts `values` back into the keys, removing a key whose value is null. */
function putStore(values) {
  for (const [k, v] of Object.entries(values)) {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  }
  return true;
}

async function keepPage(f, { clear = false } = {}) {
  const was = await f.evaluate(readStore, { keys: Object.values(PM.KEYS), clear });
  return (g) => g.evaluate(putStore, was);
}

const closedKinds = (call) => call(`${KEPT}
  return K.closedKinds(K.fileOf());`);

/* In the page: the mode picker's value, or '' until the program has reported its mode. */
function modeNow() {
  const s = document.getElementById('mode');
  return s ? s.value : '';
}
/* In the page: whether the page is in Auto with the auto mode line docked on top of its message box, which the page
   puts just before the box, outside it (chat.js form.before). */
function autoShown() {
  return (document.getElementById('mode') || {}).value === 'auto' && !!document.querySelector('.cl-mode-line:has(~ #composer)');
}

async function autoFirst(f, until) {
  const was = await until(async () => (await f.evaluate(modeNow)) || null, 30000, 200) || '';
  if (!was || was === 'auto') return { was, picked: false, ok: was === 'auto' };
  await f.selectOption('#mode', 'auto');
  const ok = !!(await until(async () => (await f.evaluate(autoShown)) || null, 15000, 200));
  return { was, picked: true, ok };
}

async function modeBack(f, was, until) {
  if (!was || was === 'auto') return;
  await f.selectOption('#mode', was).catch(() => {});
  await until(async () => ((await f.evaluate(modeNow).catch(() => '')) === was) || null, 10000, 200);
}

module.exports = { keepFile, keepPage, closedKinds, autoFirst, modeBack, autoShown, READ, PUT };
