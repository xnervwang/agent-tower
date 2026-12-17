// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a click on the file an Edit's row names lands on a Claude Code page, for test/vscode/chat/run.js, on the
 * stand-in claude program (helper/stand-in-turns/claude-edit-search.js), as the Claude Code panel opens it
 * (chat/media/claude-edit-search.js, chat/src/host/claude-edit-search.js, chat-panel.js openFile):
 *   the new text there   the file opens beside the chat in a preview tab with the call's new text selected from its
 *                        start to its end, the cursor at its end, in the middle of the editor: the middle of its visible
 *                        lines within a line and a half of the selection's; in Dark 2026 and in Light 2026
 *   the new text gone    the file edited again since: it opens at its first line with nothing selected; open already,
 *                        its cursor stays where it was and the editor does not scroll
 *   a CRLF file          the call's new text, written with LF, found in the file's CRLF lines and selected
 * The editor is read after a round trip to the workbench, so that a file the extension is opening has whatever
 * selection it gets by then. The channel setting, the theme and the editors it opened are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { FILES, EDITS, BEFORE } = require('../helper/stand-in-turns/claude-edit-search');

const PART = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-edit-search] Make the four changes.';
const ROW = '#log .tool[data-tool="Edit"] .tool-head .tool-summary';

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

/* Whether paths `a` and `b` name the same file: on Windows a drive letter or a folder may differ in case, the program
   giving the folder as it found it. */
const samePath = (a, b) => (process.platform === 'win32' ? path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase() : a === b);
/* Whether editor state `x` shows line `n`. */
const shows = (x, n) => x.vis.some(([a, b]) => a <= n && n <= b);
/* Whether selection [l0, c0, l1, c1] sits in the middle of editor state `x`'s visible lines, within a line and a half. */
const centred = (x) => {
  const top = x.vis[0][0];
  const bottom = x.vis[x.vis.length - 1][1];
  return Math.abs((top + bottom) / 2 - (x.sel[0] + x.sel[2]) / 2) <= 1.5;
};

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-edit-search.jsonl');
  const notes = path.join(folder, FILES.notes);
  const crlf = path.join(folder, FILES.crlf);
  const editor = (file) => call(EDITOR, file || '');
  const closeFiles = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && arg.some((p) => x.input.uri.fsPath === vscode.Uri.file(p).fsPath));
    await vscode.window.tabGroups.close(tabs); return true;`, [notes, crlf]);
  let id = '';
  try {
    fs.mkdirSync(path.dirname(notes), { recursive: true });
    fs.writeFileSync(notes, BEFORE.notes);
    fs.writeFileSync(crlf, BEFORE.crlf);
    await k.standIn('Stand-in edits files', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-edit-search]'))), 'the message goes to the stand-in program', sentIn(log));
    const rows = await until(async () => {
      const x = await f.evaluate((s) => ({ idle: document.body.dataset.status === 'idle', names: [...document.querySelectorAll(s)].map((e) => ({ text: e.textContent, link: e.classList.contains('file-link'), path: e.dataset.path || '' })) }), ROW);
      return x.idle && x.names.length === EDITS.length ? x.names : null;
    }, 30000, 200);
    if (!check(!!rows, `the turn makes ${EDITS.length} edits and ends`, await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    check(rows.every((r, i) => r.link && samePath(r.path, path.join(folder, EDITS[i].file))), 'each Edit\'s row names its file as a link', rows);
    check(fs.readFileSync(notes, 'utf8').includes('line 080 changed\nline 080 added\n') && fs.readFileSync(crlf, 'utf8').includes('row 060 x\r\nrow 061 x\r\n'),
      'the files hold the edits, the CRLF file still CRLF');

    /* Clicks the file of the `n`th Edit's row with the focus on the chat, so no text editor is active until the click
       opens one; the editor as it is then, once `ok` holds for it. */
    const open = async (n, file, ok = () => true) => {
      await f.locator('#input').click();
      check(!!await until(async () => (await editor()) === null || null, 10000, 100), 'the chat has the focus before the click');
      await f.locator(ROW).nth(n).click();
      return until(async () => { const x = await editor(file); return x && x.mine && ok(x) ? x : null; }, 15000, 200);
    };
    const found = (x) => x.sel[0] !== x.sel[2] || x.sel[1] !== x.sel[3];

    // ES1. The new text there: selected, in the middle, in Dark 2026 and in Light 2026.
    for (const [name, idOf, kind] of [['dark', 'Dark 2026', 'vscode-dark'], ['light', 'Light 2026', 'vscode-light']]) {
      await theme(idOf);
      check(!!await until(async () => (await f.evaluate(() => document.body.className)).split(/\s+/).includes(kind) || null, 15000, 200), `the page takes ${idOf}`);
      await closeFiles();
      const x = await open(0, notes, (e) => found(e) && shows(e, e.sel[0]));
      if (!check(!!x, `(${name}) a click on the first Edit's notes.txt opens it with a selection in view`, x || await editor())) continue;
      check(JSON.stringify(x.sel) === JSON.stringify([79, 0, 80, 14]) && x.text === EDITS[0].new && x.atEnd,
        `(${name}) its new text is selected, lines 80 and 81, the cursor at its end`, x);
      check(centred(x) && x.vis[0][0] > 0, `(${name}) in the middle of the editor`, x.vis);
      check(x.col !== x.chatCol && x.preview, `(${name}) beside the chat, in a preview tab`, { col: x.col, chatCol: x.chatCol, preview: x.preview });
      if (name === 'dark') {
        await shot('claude-edit-search-01-found-dark', { features: ['claude-edit-search'], part: PART,
          expect: 'Dark 2026: the Claude Code chat tab on the left with four rows "Edit notes.txt", "Edit notes.txt", "Edit notes.txt", "Edit crlf.txt"; on the right the editor of notes.txt with lines 80 "line 080 changed" and 81 "line 080 added" selected, about halfway down the editor, the cursor after "added". Not: the editor at line 1, or nothing selected.' });
      } else {
        await shot('claude-edit-search-02-found-light', { features: ['claude-edit-search'], part: PART,
          expect: 'The same in Light 2026: notes.txt beside the chat, lines 80 and 81 selected in the light selection colour, about halfway down. Not: the editor at line 1, or nothing selected.' });
      }
    }
    await theme('Dark 2026');

    // ES2. The new text gone: at the start with nothing selected; open already, the cursor stays.
    await closeFiles();
    const gone = await open(1, notes);
    check(!!gone && JSON.stringify(gone.sel) === JSON.stringify([0, 0, 0, 0]) && gone.vis[0][0] === 0,
      'the second Edit, whose "line 120 first" was changed again: notes.txt opens at its first line with nothing selected', gone);
    await shot('claude-edit-search-03-gone-dark', { features: ['claude-edit-search'], part: PART,
      expect: 'Dark 2026: the chat tab on the left; on the right notes.txt from its line 1 "line 001", nothing selected, the cursor at the start of line 1; the word "line" on every line has the faint box VS Code draws around the word under the cursor, which is no selection. Not: a selected line, the editor scrolled to line 121, or a warning.' });
    const again = await open(2, notes, (e) => found(e) && shows(e, e.sel[0]));
    check(!!again && JSON.stringify(again.sel) === JSON.stringify([120, 0, 120, 15]) && again.text === EDITS[2].new, 'the third Edit: "line 120 second" selected, line 121', again);
    await call('const e = vscode.window.activeTextEditor; const p = new vscode.Position(10, 3); e.selection = new vscode.Selection(p, p); e.revealRange(new vscode.Range(p, p), vscode.TextEditorRevealType.AtTop); return true;');
    const moved = await until(async () => { const x = await editor(notes); return x && x.mine && x.sel[0] === 10 && x.sel[1] === 3 && x.vis[0][0] <= 10 ? x : null; }, 10000, 200);
    check(!!moved, 'the cursor put at line 11, column 4', moved);
    const stays = await open(1, notes);
    check(!!stays && !!moved && JSON.stringify(stays.sel) === JSON.stringify([10, 3, 10, 3]) && stays.vis[0][0] === moved.vis[0][0],
      'open already: a click on the second Edit leaves the cursor and the scroll where they were', { moved, stays });

    // ES3. A CRLF file: the new text written with LF found and selected.
    await closeFiles();
    const r = await open(3, crlf, (e) => found(e) && shows(e, e.sel[0]));
    check(!!r && r.eol === 'CRLF' && JSON.stringify(r.sel) === JSON.stringify([59, 0, 60, 9]) && r.text === 'row 060 x\r\nrow 061 x' && centred(r),
      'the Edit of crlf.txt: lines 60 and 61 selected, in the middle', r);
    await shot('claude-edit-search-04-crlf-dark', { features: ['claude-edit-search'], part: PART,
      expect: 'Dark 2026: crlf.txt beside the chat with lines 60 "row 060 x" and 61 "row 061 x" selected, about halfway down the editor. Not: the editor at line 1, or nothing selected.' });
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await closeFiles().catch(() => {});
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    for (const p of [notes, crlf]) { try { fs.unlinkSync(p); } catch (_) { /* not written */ } }
    try { fs.rmdirSync(path.dirname(notes)); } catch (_) { /* not empty or not made */ }
  }
}

module.exports = { run, centred, shows };
