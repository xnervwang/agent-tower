// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A click on the file a Read's row names on a Claude Code page, for test/vscode/chat/run.js, on the stand-in claude
 * program (helper/stand-in-turns/claude-read-lines.js), as the Claude Code panel opens it (chat/media/claude-read-lines.js
 * linkLines, chat/src/ui/chat-panel.js openFile, chat/src/host/claude-open-column.js):
 *   the lines it read     a limit of 5 selects lines 1-5, an offset of 10 with a limit of 4 lines 10-13; an offset alone
 *                         puts the cursor at the start of its line, a read of the whole file at the start of line 1;
 *                         in an editor already open on the file, a whole file's read leaves its selection and an offset
 *                         of 0 with no limit puts the cursor at the start of line 1
 *                         (helper/stand-in-turns/claude-read-offset-zero.js)
 *   the group             with the chat alone in its group, the file opens beside it; open already in the second group
 *                         with the focus there, a click on a Read's row in the chat opens it in that group again, no
 *                         third group
 * The editor is read after a round trip to the workbench. The theme and the editors it opened are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { FILES, READS, LEDGER_LINES, BIG_LINES, textOf, DONE } = require('../helper/stand-in-turns/claude-read-lines');
const ZERO = require('../helper/stand-in-turns/claude-read-offset-zero');

const ROWS = '#log .tool.tl[data-tool="Read"]';
/* In the extension host, after a round trip to the workbench: whether the active text editor is of file `arg`, its
   selection, its column, the chat tab's column and the number of groups; null while no text editor is active. */
const EDITOR = `await vscode.commands.getCommands(true);
  const e = vscode.window.activeTextEditor;
  const groups = vscode.window.tabGroups.all.length;
  if (!e) return null;
  const s = e.selection;
  const chat = vscode.window.tabGroups.all.find((g) => g.tabs.some((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat"));
  return { mine: e.document.uri.fsPath.toLowerCase() === vscode.Uri.file(arg).fsPath.toLowerCase(), sel: [s.start.line, s.start.character, s.end.line, s.end.character],
    col: e.viewColumn, chatCol: chat ? chat.viewColumn : 0, groups };`;

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  fs.mkdirSync(path.join(folder, path.dirname(FILES.ledger)), { recursive: true });
  fs.writeFileSync(path.join(folder, FILES.ledger), textOf(LEDGER_LINES));
  fs.writeFileSync(path.join(folder, FILES.big), textOf(BIG_LINES));
  const ledger = path.join(folder, FILES.ledger);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', 'Dark 2026');
  const editor = () => call(EDITOR, ledger);
  const closeLedger = () => call(`const want = vscode.Uri.file(arg).fsPath.toLowerCase();
    await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.toLowerCase() === want)); return true;`, ledger).catch(() => false);
  const c = await common.open(t, 'open-read-lines');
  if (!c) return;
  try {
    await c.send('[turn:claude-read-lines]');
    const ended = await c.ended(DONE);
    if (!check(!!ended, 'the turn of seven Reads of the ledger and one of a file cut short ends', ended && ended.log.slice(-400))) return;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    /* Clicks the file name of the `n`th Read's row; the editor of the ledger once its selection is `sel`. */
    const open = async (n, sel) => {
      await c.f.locator(ROWS).nth(n).locator(':scope > .tool-head .tool-summary').click();
      return until(async () => { const x = await editor(); return x && x.mine && same(x.sel, sel) ? x : null; }, 15000, 200);
    };

    // OR1. The lines it read are selected.
    const cases = [[0, [0, 0, 5, 0], 'a limit of 5: lines 1-5 selected'], [1, [9, 0, 13, 0], 'an offset of 10 and a limit of 4: lines 10-13 selected'],
      [2, [24, 0, 24, 0], 'an offset of 25 alone: the cursor at the start of line 25'], [3, [0, 0, 0, 0], 'the whole file: the cursor at the start of line 1']];
    for (const [n, sel, what] of cases) {
      await closeLedger();
      const x = await open(n, sel);
      check(!!x, `${READS[n] ? JSON.stringify(READS[n].input) : n}: ${what}`, x || await editor());
      if (x) check(x.col !== x.chatCol && x.groups === 2, `${what}: beside the chat, the chat alone in its group`, x);
      if (n === 1) {
        await shot('claude-open-read-lines-01-selected-dark', { features: ['claude-open-read-lines'], part: common.EDITOR,
          expect: 'Dark 2026: the Claude Code chat tab on the left with eight Read rows; on the right the editor of ledger/accounts.txt with lines 10 to 13 ("entry 10: paid 30 coins" to "entry 13: paid 39 coins") selected, the cursor at the start of line 14. Not: nothing selected, or only the cursor on line 10.' });
      }
    }

    // OR2. Open already in the second group with the focus there: the same group again.
    const first = await open(1, [9, 0, 13, 0]);
    await call('await vscode.commands.executeCommand("workbench.action.focusSecondEditorGroup"); return true;');
    const focused = await until(async () => { const x = await editor(); return x && x.mine && x.col === 2 ? x : null; }, 10000, 200);
    check(!!first && !!focused, 'the ledger open in the second group, the focus in its editor', focused || await editor());
    const again = await open(0, [0, 0, 5, 0]);
    check(!!again && again.col === 2 && again.groups === 2, 'a click on the first Read\'s file name in the chat opens it in the second group again, no third group', again || await editor());
    await shot('claude-open-read-lines-02-same-group-dark', { features: ['claude-open-read-lines'], part: common.EDITOR,
      expect: 'Dark 2026: two editor groups, the chat on the left and ledger/accounts.txt on the right with lines 1 to 5 selected. Not: a third group, or the file open twice.' });

    // OR3. In an editor already open on the file: a whole file's read leaves its selection, an offset of 0 puts the
    // cursor at the start of line 1, as the panel gives the editor line 1 for any read with an offset.
    /* The ledger's selection would go with the message ahead of its words: it is closed, and the message sent once
       the pill under the box no longer offers it. */
    await closeLedger();
    const unlit = await until(() => c.f.evaluate(() => { const p = document.getElementById('ctxPill'); return !p || p.hidden || !p.classList.contains('on'); }), 10000, 200);
    check(!!unlit, 'with the ledger closed, none of it goes with the next message', unlit);
    await c.send('[turn:claude-read-offset-zero]');
    const again2 = await c.ended(ZERO.DONE);
    if (!check(!!again2, 'a second turn of three Reads of the ledger ends', again2 && again2.log.slice(-400))) return;
    const first2 = (await c.f.locator(ROWS).count()) - ZERO.READS.length;
    /* Clicks the file name of the `n`th Read of the second turn once the chat has the focus and no text editor is
       active; the editor of the ledger once it is active again. */
    const reopen = async (n) => {
      await call('await vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup"); return true;');
      await until(async () => (await editor()) === null, 10000, 200);
      await c.f.locator(ROWS).nth(first2 + n).locator(':scope > .tool-head .tool-summary').click();
      return until(async () => { const x = await editor(); return x && x.mine ? x : null; }, 15000, 200);
    };
    await closeLedger();
    const lit = await reopen(0);
    check(!!lit && same(lit.sel, [9, 0, 13, 0]), 'the second turn\'s first Read (an offset of 10 and a limit of 4): lines 10-13 selected', lit);
    const whole = await reopen(1);
    check(!!whole && same(whole.sel, [9, 0, 13, 0]), 'a click on a whole file\'s Read with the ledger open: lines 10-13 still selected', whole);
    const zero = await reopen(2);
    check(!!zero && same(zero.sel, [0, 0, 0, 0]), 'a click on a Read with an offset of 0 and no limit: the cursor at the start of line 1, nothing selected', zero);
    await shot('claude-open-read-lines-03-offset-zero-dark', { features: ['claude-read-offset-zero'], part: common.EDITOR,
      expect: 'Dark 2026: the chat on the left with the second turn\'s three Read rows, the last "Read accounts.txt (from line 1)"; on the right ledger/accounts.txt with the cursor at the start of line 1 and nothing selected; the faint marks on the word "entry" down the lines are the editor\'s highlight of the word at the cursor, not a selection. Not: lines 10 to 13 still selected.' });
  } finally {
    await closeLedger();
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run };
