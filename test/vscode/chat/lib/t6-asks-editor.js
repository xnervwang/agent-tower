// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the editor adds to a Claude Code conversation, for test/vscode/chat/run.js on the stand-in claude program, as
 * Claude Code's panel adds it: a few words with the place's @ reference in the message box, and the rest as a text
 * attached from the editor, a card above the box with a × that removes it. Add Cell to Chat on a notebook's first cell
 * (from the cell's ... menu, else as that menu runs it) gives "@<notebook>" and the card "Cell 1 of <notebook>",
 * which a click opens in an editor named Attachment, holding the cell's source and what it printed. Fix with Agent
 * Tower among the quick fixes of a JSON error gives "Fix this problem in @<file>#L<line>" and the card
 * "Problem: <the error's message>". Fix with Agent Tower on a failed test's message gives "Fix this test failure in
 * @<test file>#L<line>" and the card "Failed test: <the test's name>". The files the step writes into the workspace
 * folder, the editors it opens and its test controller go when it ends.
 */
const fs = require('fs');
const path = require('path');
const { open } = require('./t6-asks-claude');
const { helpers } = require('./window');
const { CLOSE_DOC } = require('./t3-replies-paste');
const { pickMenuItem } = require('./menu-pick');

const EDITOR = '#workbench\\.parts\\.editor';
const NOTEBOOK = 'sums.ipynb';
const SOURCE = 'print(1 + 2)';
const PRINTED = '3';
const PRICES = 'prices.json';
const TESTS = 'test_totals.py';
const TEST_NAME = 'test_totals_add_up';
const CELL_MENU = 'Agent Tower: Add Cell to Chat';

/* A notebook of one code cell that printed PRINTED, as Jupyter saves one. */
const notebook = () => JSON.stringify({
  cells: [{ cell_type: 'code', execution_count: 1, id: 'c0ffee01', metadata: {}, outputs: [{ name: 'stdout', output_type: 'stream', text: [`${PRINTED}\n`] }], source: [SOURCE] }],
  metadata: { kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' }, language_info: { name: 'python' } }, nbformat: 4, nbformat_minor: 5,
}, null, 1);

/* What the page's message box holds: its words, and the cards above it with whether each sits above the box. */
function readBox() {
  const input = document.getElementById('input');
  const top = input ? input.getBoundingClientRect().top : 0;
  const cards = [...document.querySelectorAll('#attachments .att-chip.att-document')].filter((c) => c.getClientRects().length).map((c) => ({
    name: (c.querySelector('.att-name') || {}).textContent || '', remove: !!c.querySelector('.att-remove'), opens: c.dataset.open !== undefined,
    above: c.getBoundingClientRect().bottom <= top + 1 }));
  return { words: input ? input.value : '', cards, agent: document.body.dataset.agent || '' };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder } = t;
  const { viaUi } = helpers(call);
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, { part: EDITOR, ...opts }); };
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  const c = await open(t, 'claude-editor-cards');
  if (!c) return;
  const f = c.page;
  const boxNow = () => f.evaluate(readBox);
  const cardNamed = (name) => until(async () => { const b = await f.evaluate(readBox); return b.cards.some((x) => x.name === name) ? b : null; }, 15000, 250);
  /* Removes every card with its × and empties the box. */
  const clear = async () => {
    for (let i = 0; i < 5 && (await boxNow()).cards.length; i++) await f.locator('#attachments .att-chip.att-document .att-remove').first().click().catch(() => {});
    await f.fill('#input', '');
  };
  /* Closes the editors that show `file`, a file of the folder, without saving. */
  const closeFile = (file) => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => (t.input instanceof vscode.TabInputText || t.input instanceof vscode.TabInputNotebook) && t.input.uri.fsPath === vscode.Uri.file(arg).fsPath);
    await vscode.window.tabGroups.close(tabs); return true;`, file).catch(() => {});
  const nb = path.join(folder, NOTEBOOK);
  const prices = path.join(folder, PRICES);
  const tests = path.join(folder, TESTS);
  try {
    // E1. Add Cell to Chat on a notebook's first cell: "@sums.ipynb" in the box and the cell as a card above it.
    fs.writeFileSync(nb, notebook());
    const shown = await call(`const d = await vscode.workspace.openNotebookDocument(vscode.Uri.file(arg));
      await vscode.window.showNotebookDocument(d, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false, selections: [new vscode.NotebookRange(0, 1)] });
      return { type: d.notebookType, cells: d.cellCount };`, nb).catch((e) => ({ error: String((e && e.message) || e) }));
    check(!!shown && shown.cells === 1, `${NOTEBOOK} opens as a notebook of one cell beside the conversation`, shown);
    /* The cell's own ... menu, as the user opens it; the command as that menu runs it, with the cell, when the menu
       does not show in this window or does not take the click. The menu takes a click on its items only a moment after
       it draws them, so the item is clicked again while it is still drawn (lib/menu-pick.js). */
    let fromMenu = false;
    await page.locator('.notebook-editor .cell-list-container .code-cell-row').first().hover().catch(() => {});
    const more = page.locator('.notebook-editor .cell-title-toolbar .action-label.codicon-toolbar-more').first();
    if (await more.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
      await more.click().catch(() => {});
      const item = page.locator('.monaco-menu .action-label', { hasText: CELL_MENU }).first();
      if (await item.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
        fromMenu = await viaUi('agentTower.chat.addCellToConversation', () => pickMenuItem(page, item, { what: CELL_MENU }));
      }
      if (!fromMenu) await page.keyboard.press('Escape');
    }
    if (!fromMenu) {
      console.log(`  note  the cell's ... menu with "${CELL_MENU}" did not show; the step runs the command with the cell, as that menu does`);
      await call(`const d = vscode.workspace.notebookDocuments.find((x) => x.uri.fsPath === vscode.Uri.file(arg).fsPath);
        return vscode.commands.executeCommand("agentTower.chat.addCellToConversation", d ? d.cellAt(0) : undefined);`, nb);
    }
    const cellName = `Cell 1 of ${NOTEBOOK}`;
    const cell = await cardNamed(cellName);
    check(!!cell && cell.agent === 'Claude Code' && /@sums\.ipynb\b/.test(cell.words) && !cell.words.includes(SOURCE),
      `Add Cell to Chat puts @${NOTEBOOK} in the Claude Code conversation's box and not the cell's source`, cell || await boxNow());
    const card = cell ? cell.cards.find((x) => x.name === cellName) : null;
    check(!!card && card.above && card.remove && card.opens, `and the cell as a card "${cellName}" above the box, with a × to remove it`, cell && cell.cards);
    await picture('claude-attach-01-cell', { features: ['claude editor cards'],
      expect: `The Claude Code chat tab on the left and ${NOTEBOOK} on the right with its one cell "${SOURCE}" and its output "${PRINTED}". Right above the chat's message box, a card with a file icon, "${cellName}" and an ×. The box holds "@${NOTEBOOK}" and nothing of the cell's source. Nothing was sent.` });
    if (card) {
      await f.locator('#attachments .att-chip.att-document', { hasText: cellName }).locator('.att-name').first().click();
      const opened = await until(() => call(`const e = vscode.window.activeTextEditor; const t = vscode.window.tabGroups.activeTabGroup.activeTab;
        return e && e.document.uri.scheme === "agent-tower-content" ? { uri: e.document.uri.toString(), label: t ? t.label : "", text: e.document.getText() } : null;`), 10000);
      /* The cell's place is its notebook's path as VS Code gives it, as Claude Code's panel writes it: on Windows with
         the drive letter in lower case. */
      const nbShown = await call('return vscode.Uri.file(arg).fsPath;', nb).catch(() => nb);
      check(!!opened && /^Attachment\b/.test(opened.label) && opened.text.startsWith(`Cell 1 of ${nbShown}`) && opened.text.includes(SOURCE) && opened.text.includes(`Output:\n${PRINTED}`),
        "a click on the card opens its text in an editor named Attachment: the cell's place, its source and what it printed", opened);
      /* By its document: the active editor can be the conversation's tab once the chat page takes the focus back. */
      if (opened) await call(CLOSE_DOC, opened.uri).catch(() => {});
    }
    await clear();
    await closeFile(nb);

    // E2. Fix with Agent Tower on a JSON error: "Fix this problem in @prices.json#L3" and the problem as a card.
    fs.writeFileSync(prices, '{\n  "tea": 3\n  "coffee": 4\n}\n');
    await call('await vscode.window.showTextDocument(vscode.Uri.file(arg), { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false }); return true;', prices);
    const diags = await until(async () => {
      const d = await call('return vscode.languages.getDiagnostics(vscode.Uri.file(arg)).map((x) => ({ line: x.range.start.line, ch: x.range.start.character, message: x.message }));', prices);
      return d && d.length ? d : null;
    }, 45000);
    check(!!diags, `VS Code's JSON service reports the comma missing in ${PRICES}`, diags);
    if (diags) {
      const ran = await viaUi('agentTower.chat.fixWithOpenCode', () => call(`const r = new vscode.Range(arg.line, arg.ch, arg.line, arg.ch + 1);
        const a = ((await vscode.commands.executeCommand("vscode.executeCodeActionProvider", vscode.Uri.file(arg.file), r)) || []).find((x) => x.title === "Fix with Agent Tower");
        if (a && a.command) await vscode.commands.executeCommand(a.command.command, ...(a.command.arguments || [])); return !!a;`, { file: prices, line: diags[0].line, ch: diags[0].ch }));
      check(ran === true, 'the quick fixes of the error include Fix with Agent Tower', ran);
      const problemName = `Problem: ${diags[0].message}`;
      const problem = await cardNamed(problemName);
      check(!!problem && /^Fix this problem in @prices\.json#L\d+\s*$/.test(problem.words),
        `Fix with Agent Tower puts "Fix this problem in @${PRICES}#L<line>" in the Claude Code conversation's box`, problem || await boxNow());
      const pc = problem ? problem.cards.find((x) => x.name === problemName) : null;
      check(!!pc && pc.above && pc.remove, `and the problem as a card "${problemName}" above the box`, problem && problem.cards);
      await picture('claude-attach-02-problem', { features: ['claude editor cards'],
        expect: `The Claude Code chat tab on the left and ${PRICES} on the right with a red squiggle where a comma is missing. Right above the chat's message box, a card with a file icon, "${problemName}" (possibly cut with "…") and an ×. The box holds "Fix this problem in @${PRICES}#L3"; in the row under it a small pill may name ${PRICES}, the file open in the editor. Nothing was sent.` });
    }
    await clear();
    await closeFile(prices);
    fs.rmSync(prices, { force: true });

    // E3. Fix with Agent Tower on a failed test: "Fix this test failure in @test_totals.py#L…" and the failure as a card.
    fs.writeFileSync(tests, 'def total(items):\n    return sum(items)\n\ndef test_totals_add_up():\n    assert total([4, 5]) == 10\n');
    const failed = await call(`const uri = vscode.Uri.file(arg);
      const c = vscode.tests.createTestController("agentTowerChatWindowTest", "Window test");
      globalThis.__agentTowerChatTestController = c;
      const item = c.createTestItem("totals", ${JSON.stringify(TEST_NAME)}, uri);
      item.range = new vscode.Range(3, 0, 4, 34);
      c.items.add(item);
      const r = c.createTestRun(new vscode.TestRunRequest([item]), "totals", false);
      const message = vscode.TestMessage.diff("assert 9 == 10", "10", "9");
      message.location = new vscode.Location(uri, new vscode.Position(4, 4));
      r.started(item);
      r.failed(item, message, 12);
      r.end();
      await vscode.commands.executeCommand("agentTower.chat.fixTestFailure", { test: item, message });
      return true;`, tests).catch((e) => String((e && e.message) || e));
    check(failed === true, 'a test controller reports the failed test, and Fix with Agent Tower runs on its message as the Test Results do', failed);
    const testName = `Failed test: ${TEST_NAME}`;
    const test = await cardNamed(testName);
    check(!!test && /^Fix this test failure in @test_totals\.py#L4(-5)?\s*$/.test(test.words),
      `Fix with Agent Tower on the failed test puts "Fix this test failure in @${TESTS}#L4-5" in the Claude Code conversation's box`, test || await boxNow());
    const tc = test ? test.cards.find((x) => x.name === testName) : null;
    check(!!tc && tc.above && tc.remove, `and the failure as a card "${testName}" above the box`, test && test.cards);
    await picture('claude-attach-03-test', { features: ['claude editor cards'],
      expect: `The Claude Code chat tab. Right above its message box, a card with a file icon, "${testName}" and an ×. The box holds "Fix this test failure in @${TESTS}#L4-5". Nothing was sent.` });
    await clear();
  } finally {
    await call('const c = globalThis.__agentTowerChatTestController; if (c) c.dispose(); globalThis.__agentTowerChatTestController = null; return true;').catch(() => {});
    for (const file of [nb, prices, tests]) { await closeFile(file); fs.rmSync(file, { force: true }); }
    await c.close();
  }
}

module.exports = { run, readBox };
