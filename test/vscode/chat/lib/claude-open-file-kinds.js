// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The editor in front that is not a text editor of a file on disk, on a Claude Code page with the stand-in claude
 * program (helper/claude-stand-in.js): an image in VS Code's image preview, a notebook in its notebook editor and an
 * untitled document. As in the Claude Code panel, each is the open file: the pill under the message box names it, lit,
 * and the message goes with the engine's <ide_opened_file> naming it, the untitled one by its name (Untitled-1, the path
 * of its URI), not by the first words its tab shows. Each
 * is opened beside the chat, the user moves back into the chat, and the next one opened takes its place; once they are
 * closed the pill is gone. The tab in front is checked to be of the kind it stands for, a custom editor or a notebook,
 * so a run where VS Code opened the file as text does not pass for one.
 */
const fs = require('fs');
const path = require('path');
const { kit, readMenu, sentIn, startsIn, STAND_IN } = require('./t1-menu');
const { readPill } = require('./claude-step-leftovers');

const EDITOR = '#workbench\\.parts\\.editor';
const DIR = 'open-kinds';
const IMAGE = 'october-spending.png';
const NOTEBOOK = 'k-note.ipynb';
/* A 1x1 PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const IPYNB = JSON.stringify({ cells: [{ cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: ['print(1+2)'] }],
  metadata: { language_info: { name: 'python' } }, nbformat: 4, nbformat_minor: 5 }, null, 1);
const ask = (word) => `Reply with the single word ${word}.`;
const OPENED = /^<ide_opened_file>The user opened the file ([\s\S]+?) in the IDE\.[\s\S]*<\/ide_opened_file>/;

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const log = path.join(root, 'claude-open-file-kinds.jsonl');
  const image = path.join(folder, DIR, IMAGE);
  const notebook = path.join(folder, DIR, NOTEBOOK);
  fs.mkdirSync(path.dirname(image), { recursive: true });
  fs.writeFileSync(image, PNG);
  fs.writeFileSync(notebook, IPYNB);
  /* The kind of the tab in front of the second group (custom, notebook, text or other), its label, and its URI's scheme
     and path. */
  const front = () => call(`const g = vscode.window.tabGroups.all[1]; const t = g && g.activeTab; if (!t) return null;
    const i = t.input; const kind = i instanceof vscode.TabInputCustom ? "custom" : i instanceof vscode.TabInputNotebook ? "notebook" : i instanceof vscode.TabInputText ? "text" : "other";
    return { kind, label: t.label, scheme: i && i.uri ? i.uri.scheme : "", path: i && i.uri ? i.uri.path : "" };`);
  /* Every tab of the second group closed, an untitled one reverted first so that VS Code does not ask to save it, and
     the editor area put back to one group: how many tabs there were. */
  const closeBeside = () => call(`const g = vscode.window.tabGroups.all[1]; if (!g) return 0; const n = g.tabs.length;
    for (const t of g.tabs.filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.scheme === "untitled")) {
      const d = vscode.workspace.textDocuments.find((x) => x.uri.toString() === t.input.uri.toString()); if (!d) continue;
      await vscode.window.showTextDocument(d, { viewColumn: g.viewColumn, preview: false, preserveFocus: false });
      await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor"); }
    if (vscode.window.tabGroups.all[1]) await vscode.window.tabGroups.close(vscode.window.tabGroups.all[1]);
    await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return n;`);
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in open file kinds', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    check(!!await until(() => (startsIn(log).length ? true : null), 30000), 'with the folder trusted, the stand-in program starts once the page is up', startsIn(log));
    const idle = (word) => until(async () => { const x = await f.evaluate(readMenu); return x.status === 'idle' && x.log.split(word).length > 2 ? x : null; }, 30000, 200);
    /* Back into the chat, then the pill naming `label` lit, the message asking for `word` sent with the file `named`
       before its words. */
    const goes = async (what, label, word, named) => {
      await call('await vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup"); return true;');
      await f.click('#input');
      const pill = await until(async () => { const x = await f.evaluate(readPill); return x.shown && x.on && label.test(x.label) ? x : null; }, 15000, 200);
      check(!!pill, `with ${what} beside the chat and the last editor the user was in, the pill under the box names it, lit, as the Claude Code panel's does`, pill || await f.evaluate(readPill));
      const went = await k.send(f, log, ask(word));
      const read = went && await k.readIn(log, (w) => w.endsWith(ask(word)));
      const taken = read ? read.find((w) => w.endsWith(ask(word))) : '';
      const opened = OPENED.exec(taken || '');
      check(!!opened && named(opened[1]) && taken.slice(opened[0].length) === ask(word),
        `the message goes with ${what}, the engine's <ide_opened_file> naming it before the words`, { taken, read: sentIn(log) });
      check(!!await idle(word), 'the program answers it and the turn ends', (await f.evaluate(readMenu)).log.slice(-300));
      return { pill, opened: opened && opened[1] };
    };

    // OK1. An image in VS Code's image preview, a custom editor of the file.
    await call(`await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.file(arg), "imagePreview.previewEditor", { viewColumn: vscode.ViewColumn.Beside, preview: false, preserveFocus: false }); return true;`, image);
    const img = await until(async () => { const x = await front(); return x && x.label === IMAGE ? x : null; }, 15000, 200);
    check(!!img && img.kind === 'custom' && img.scheme === 'file', `${IMAGE} is in front beside the chat in the image preview, a custom editor of the file`, img || await front());
    await goes(`the image ${IMAGE}`, new RegExp(`^${IMAGE.replace(/\./g, '\\.')}$`), 'IMAGE', (p) => path.basename(p) === IMAGE);

    // OK2. A notebook in VS Code's notebook editor, in place of the image.
    await call(`await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.file(arg), "jupyter-notebook", { viewColumn: vscode.ViewColumn.Beside, preview: false, preserveFocus: false }); return true;`, notebook);
    const nb = await until(async () => { const x = await front(); return x && x.label === NOTEBOOK ? x : null; }, 15000, 200);
    check(!!nb && nb.kind === 'notebook' && nb.scheme === 'file', `${NOTEBOOK} is in front beside the chat in the notebook editor`, nb || await front());
    await goes(`the notebook ${NOTEBOOK}`, new RegExp(`^${NOTEBOOK.replace(/\./g, '\\.')}$`), 'NOTEBOOK', (p) => path.basename(p) === NOTEBOOK);
    await shot('open-file-kinds-01-notebook', { features: ['claude-open-file-kinds'], part: EDITOR,
      expect: `The editor area in two groups: a Claude Code chat tab on the left and the notebook ${NOTEBOOK} on the right, its one cell reading "print(1+2)". In the chat, "Reply with the single word IMAGE." and "Reply with the single word NOTEBOOK.", each answered with its word. Under the message box a lit pill naming ${NOTEBOOK}. Not: an error line, a sign-in page, a pill naming ${IMAGE}, the notebook shown as JSON text.` });

    // OK3. An untitled document, named as the Claude Code panel names it.
    await call('const d = await vscode.workspace.openTextDocument({ content: "an untitled note\\n" }); await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Beside, preview: false, preserveFocus: false }); return true;');
    const un = await until(async () => { const x = await front(); return x && x.scheme === 'untitled' && /^Untitled-\d+$/.test(x.path) ? x : null; }, 15000, 200);
    check(!!un && un.kind === 'text', 'an untitled document is in front beside the chat, its URI untitled:Untitled-<n>', un || await front());
    const u = await goes('the untitled document', /^Untitled-\d+$/, 'UNTITLED', (p) => !!un && p === un.path);
    check(!!u.pill && !!un && u.pill.label === un.path && u.opened === un.path, 'the pill and the message name it Untitled-<n>, its URI\'s path, with no folder, not by the words its tab shows',
      { pill: u.pill, opened: u.opened, tab: un });

    // OK4. All closed: no pill.
    const closed = await closeBeside();
    await f.click('#input');
    const gone = await until(async () => { const x = await f.evaluate(readPill); return x.shown ? null : x; }, 15000, 200);
    check(closed > 0 && !!gone, 'with the tabs beside the chat closed, the pill under the box is gone', { closed, pill: gone || await f.evaluate(readPill) });
  } finally {
    await closeBeside().catch(() => 0);
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
