// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a click on the file an edit's row names lands on an OpenCode page, for test/vscode/chat/run.js, on the run's
 * fake backend (lib/opencode-turns.js), as on a Claude Code page (lib/claude-edit-search.js; chat/media/
 * claude-edit-search.js, chat/src/host/claude-edit-search.js, chat-panel.js openFile). OpenCode's edit names its new
 * text newString; the turn makes the edits of the Claude Code step's turn (helper/stand-in-turns/claude-edit-search.js
 * EDITS), which the step makes in the files on disk as OpenCode would:
 *   the new text there   the file opens beside the chat in a preview tab with the call's new text selected from its
 *                        start to its end, the cursor at its end, in the middle of the editor; in Dark 2026 and Light
 *                        2026
 *   the new text gone    the file edited again since: it opens at its first line with nothing selected
 *   a CRLF file          the call's new text, written with LF, found in the file's CRLF lines and selected
 * A write's row, whose call puts no new text in a part of the file, opens its file at its first line. The theme and the
 * editors it opened are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const oc = require('./opencode-turns');
const { centred, shows } = require('./claude-edit-search');
const { EDITS, BEFORE } = require('../helper/stand-in-turns/claude-edit-search');

const FOLDER = 'oc-edit-search';
const FILES = Object.freeze({ notes: `${FOLDER}/notes.txt`, crlf: `${FOLDER}/crlf.txt`, wrote: `${FOLDER}/wrote.txt` });
const ROW = '#log .tool[data-tool="edit"] .tool-head .tool-summary';
const WROTE = '#log .tool[data-tool="write"] .tool-head .tool-summary';
const DONE = 'Made the four changes and wrote the new file.';

/* In the extension host, after a round trip to the workbench: whether the active text editor is of file `arg`, and its
   selection, selected text, visible lines, column and line endings, whether the cursor is at the selection's end and
   the tab a preview, and the column of the chat's tab; null while no text editor is active. */
const EDITOR = `await vscode.commands.getCommands(true);
  const e = vscode.window.activeTextEditor;
  if (!e) return null;
  const s = e.selection;
  const tab = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((t) => t.input instanceof vscode.TabInputText && t.input.uri.toString() === e.document.uri.toString());
  const chat = vscode.window.tabGroups.all.find((g) => g.tabs.some((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat"));
  return { mine: !!arg && e.document.uri.fsPath === vscode.Uri.file(arg).fsPath, sel: [s.start.line, s.start.character, s.end.line, s.end.character], atEnd: s.active.isEqual(s.end),
    text: e.document.getText(s), vis: e.visibleRanges.map((r) => [r.start.line, r.end.line]), col: e.viewColumn, chatCol: chat ? chat.viewColumn : 0,
    preview: !!tab && tab.isPreview, eol: e.document.eol === vscode.EndOfLine.CRLF ? "CRLF" : "LF" };`;

/* Whether paths `a` and `b` name the same file: on Windows a drive letter or a folder may differ in case. */
const samePath = (a, b) => (process.platform === 'win32' ? path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase() : a === b);

/* The text of `was` once edit `e` is made in it as OpenCode makes it: its text matched with LF, the file's CRLF kept. */
function edited(was, e) {
  const crlf = was.includes('\r\n');
  const lf = was.replace(/\r\n/g, '\n');
  const at = lf.indexOf(e.old);
  if (at < 0) throw new Error(`${e.old} is not in the file`);
  const now = lf.slice(0, at) + e.new + lf.slice(at + e.old.length);
  return crlf ? now.replace(/\n/g, '\r\n') : now;
}

/* t: { page, call, check, shot, until, folder } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const notes = path.join(folder, FILES.notes);
  const crlf = path.join(folder, FILES.crlf);
  const wrote = path.join(folder, FILES.wrote);
  const editor = (file) => call(EDITOR, file || '');
  const closeFiles = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && arg.some((p) => x.input.uri.fsPath === vscode.Uri.file(p).fsPath));
    await vscode.window.tabGroups.close(tabs); return true;`, [notes, crlf, wrote]);
  let c = null;
  try {
    /* The files as the turn leaves them: each edit of EDITS made in turn, the CRLF file still CRLF. */
    fs.mkdirSync(path.dirname(notes), { recursive: true });
    const text = { [FILES.notes]: BEFORE.notes, [FILES.crlf]: BEFORE.crlf };
    const byFile = (f) => (f.endsWith('notes.txt') ? FILES.notes : FILES.crlf);
    for (const e of EDITS) text[byFile(e.file)] = edited(text[byFile(e.file)], e);
    fs.writeFileSync(notes, text[FILES.notes]);
    fs.writeFileSync(crlf, text[FILES.crlf]);
    fs.writeFileSync(wrote, 'one\ntwo\n');
    c = await oc.open(t);
    if (!c) return;
    const f = c.f;
    const steps = [{ type: 'text', delta: 'I will make the four changes.' }];
    EDITS.forEach((e, i) => steps.push(
      { type: 'toolCall', id: `oe-${i + 1}`, name: 'edit', input: { filePath: path.join(folder, byFile(e.file)), oldString: e.old, newString: e.new } },
      { type: 'toolResult', id: `oe-${i + 1}`, content: 'Edit applied successfully.', isError: false }));
    steps.push({ type: 'toolCall', id: 'oe-w', name: 'write', input: { filePath: wrote, content: 'one\ntwo\n' } },
      { type: 'toolResult', id: 'oe-w', content: 'Wrote file successfully.', isError: false });
    await c.play(steps, DONE, 'Make the four changes and write the new file.');
    const ended = await c.ended(DONE);
    check(!!ended, `the turn of ${EDITS.length} edits and a write ends`, ended && ended.log.slice(-400));
    oc.drewCleanly(check, ended, 'the edit rows');
    const rows = await until(async () => {
      const x = await f.evaluate((s) => [...document.querySelectorAll(s)].map((e) => ({ text: e.textContent, link: e.classList.contains('file-link'), path: e.dataset.path || '' })), ROW);
      return x.length === EDITS.length ? x : null;
    }, 15000, 200);
    if (!check(!!rows, `the page draws a row for each of the ${EDITS.length} edits`, await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    check(rows.every((r, i) => r.link && samePath(r.path, path.join(folder, byFile(EDITS[i].file)))), 'each edit\'s row names its file as a link', rows);

    /* Clicks the file of the `n`th row of `sel` with the focus on the chat, so no text editor is active until the click
       opens one; the editor as it is then, once `ok` holds for it. */
    const open = async (n, file, ok = () => true, sel = ROW) => {
      /* The editor a click opened may take the focus back a moment after it showed, so the click into the chat is made
         again until the chat keeps it. */
      let away = null;
      for (let i = 0; i < 3 && !away; i++) {
        await f.locator('#input').click();
        away = await until(async () => (await editor()) === null || null, 5000, 100);
      }
      check(!!away, 'the chat has the focus before the click');
      await f.locator(sel).nth(n).click();
      return until(async () => { const x = await editor(file); return x && x.mine && ok(x) ? x : null; }, 15000, 200);
    };
    const found = (x) => x.sel[0] !== x.sel[2] || x.sel[1] !== x.sel[3];

    // OE1. The new text there: selected, in the middle, in Dark 2026 and in Light 2026.
    for (const [name, idOf, kind] of [['dark', 'Dark 2026', 'vscode-dark'], ['light', 'Light 2026', 'vscode-light']]) {
      await theme(idOf);
      check(!!await until(async () => (await f.evaluate(() => document.body.className)).split(/\s+/).includes(kind) || null, 15000, 200), `the page takes ${idOf}`);
      await closeFiles();
      const x = await open(0, notes, (e) => found(e) && shows(e, e.sel[0]));
      if (!check(!!x, `(${name}) a click on the first edit's notes.txt opens it with a selection in view`, x || await editor())) continue;
      check(JSON.stringify(x.sel) === JSON.stringify([79, 0, 80, 14]) && x.text === EDITS[0].new && x.atEnd,
        `(${name}) its new text, OpenCode's newString, is selected, lines 80 and 81, the cursor at its end`, x);
      check(centred(x) && x.vis[0][0] > 0, `(${name}) in the middle of the editor`, x.vis);
      check(x.col !== x.chatCol && x.preview, `(${name}) beside the chat, in a preview tab`, { col: x.col, chatCol: x.chatCol, preview: x.preview });
      const opts = { features: ['opencode-edit-search'], part: oc.EDITOR,
        expect: `${idOf}: the OpenCode chat tab on the left with four edit rows, three of notes.txt and one of crlf.txt, and a write row of wrote.txt; on the right the editor of notes.txt with lines 80 "line 080 changed" and 81 "line 080 added" selected, about halfway down the editor, the cursor after "added". Not: the editor at line 1, or nothing selected.` };
      if (name === 'dark') await shot('opencode-edit-search-01-found-dark', opts);
      else await shot('opencode-edit-search-02-found-light', opts);
    }
    await theme('Dark 2026');

    // OE2. The new text gone: at the start with nothing selected; the next edit's text selected.
    await closeFiles();
    const gone = await open(1, notes);
    check(!!gone && JSON.stringify(gone.sel) === JSON.stringify([0, 0, 0, 0]) && gone.vis[0][0] === 0,
      'the second edit, whose "line 120 first" was changed again: notes.txt opens at its first line with nothing selected', gone);
    await closeFiles();
    const again = await open(2, notes, (e) => found(e) && shows(e, e.sel[0]));
    check(!!again && JSON.stringify(again.sel) === JSON.stringify([120, 0, 120, 15]) && again.text === EDITS[2].new, 'the third edit: "line 120 second" selected, line 121', again);

    // OE3. A CRLF file: the new text written with LF found and selected.
    await closeFiles();
    const r = await open(3, crlf, (e) => found(e) && shows(e, e.sel[0]));
    check(!!r && r.eol === 'CRLF' && JSON.stringify(r.sel) === JSON.stringify([59, 0, 60, 9]) && r.text === 'row 060 x\r\nrow 061 x' && centred(r),
      'the edit of crlf.txt: lines 60 and 61 selected, in the middle', r);
    await shot('opencode-edit-search-03-crlf-dark', { features: ['opencode-edit-search'], part: oc.EDITOR,
      expect: 'Dark 2026: crlf.txt beside the OpenCode chat with lines 60 "row 060 x" and 61 "row 061 x" selected, about halfway down the editor. Not: the editor at line 1, or nothing selected.' });

    // OE4. A write's row opens its file at the start, nothing selected.
    await closeFiles();
    const w = await open(0, wrote, () => true, WROTE);
    check(!!w && JSON.stringify(w.sel) === JSON.stringify([0, 0, 0, 0]), 'a click on the write\'s wrote.txt opens it at its first line with nothing selected', w);
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await closeFiles().catch(() => {});
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (c) await c.close();
    for (const p of [notes, crlf, wrote]) { try { fs.unlinkSync(p); } catch (_) { /* not written */ } }
    try { fs.rmdirSync(path.dirname(notes)); } catch (_) { /* not empty or not made */ }
  }
}

module.exports = { run };
