// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things one step of test/vscode/chat/run.js can leave to the next, on the stand-in claude program
 * (helper/claude-stand-in.js): a message the program has not read yet, and a file left open beside the chat.
 *
 * The engine gives the page a message as it writes it to the program, before the program has read it. With a stand-in
 * that takes the messages written to it late (CLAUDE_STAND_IN_TAKE_AFTER), the page shows the message and send() of
 * lib/t1-menu.js resolves while the program has read nothing; readIn() gives the message once the program has taken
 * it, which is what a check of what the program read waits for.
 *
 * A file the user was in last that is still visible beside the chat goes with the next message, as the Claude Code
 * panel sends the editor's file (<ide_opened_file>), so a step that opens one closes its tabs at its end. They are
 * found by the tab's fsPath against vscode.Uri.file(path).fsPath, not against the path as the step gives it: on Windows
 * the path has its drive letter in upper case and fsPath in lower case. Closed so, no tab of the file is left, the
 * window has one editor group and the next message goes with no file. The channel setting is put back as it was.
 */
const fs = require('fs');
const path = require('path');
const { kit, readMenu, sentIn, startsIn, STAND_IN } = require('./t1-menu');

const EDITOR = '#workbench\\.parts\\.editor';
const NOTE = path.join('leftovers', 'step-note.txt');
const ask = (word) => `Reply with the single word ${word}.`;
/* What the engine puts before a message's words for the file open in the editor. */
const OPENED = /^<ide_opened_file>The user opened the file ([\s\S]+?) in the IDE\.[\s\S]*<\/ide_opened_file>/;

/* In the page: the pill under the message box for what the editor offers, and the reply last shown. */
function readPill() {
  const pill = document.getElementById('ctxPill');
  const label = document.getElementById('addSelection');
  return { shown: !!pill && !pill.hidden && pill.getClientRects().length > 0, on: !!pill && pill.classList.contains('on'),
    label: label ? label.textContent.trim() : '', status: document.body.dataset.status || '' };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const log = path.join(root, 'claude-step-leftovers.jsonl');
  const gate = path.join(root, 'claude-step-leftovers.take');
  const note = path.join(folder, NOTE);
  fs.mkdirSync(path.dirname(note), { recursive: true });
  fs.writeFileSync(note, 'A file a step opened beside the conversation.\n');
  /* The note's tabs found as the steps find a file's tabs, and closed with the editor area put back to one group:
     how many were found. */
  const closeNote = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath === vscode.Uri.file(arg).fsPath);
    await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return tabs.length;`, note);
  /* The editor area: its groups, the text tabs in it and the text editors shown. */
  const area = () => call(`return { groups: vscode.window.tabGroups.all.length,
    text: vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText).map((x) => x.input.uri.path.split("/").pop()),
    shown: vscode.window.visibleTextEditors.map((e) => e.document.uri.path.split("/").pop()) };`);
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in leftovers', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_TAKE_AFTER: gate } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The message goes once the program has started, as a message typed while it starts may come back to the box. */
    check(!!await until(() => (startsIn(log).length ? true : null), 30000), 'with the folder trusted, the stand-in program starts once the page is up', startsIn(log));
    /* The turn of the message asking for `word` ended: the page idle, the word in its log twice, in the message and as
       the reply. */
    const idle = (word) => until(async () => { const x = await f.evaluate(readMenu); return x.status === 'idle' && x.log.split(word).length > 2 ? x : null; }, 30000, 200);

    // SL1. A message the program has not read yet is on the page already; readIn() waits for the read.
    const went = await k.send(f, log, ask('EARLY'));
    const before = sentIn(log);
    check(went && before.length === 0, 'the page shows the message while the program, which takes it late, has read nothing yet', { went, read: before });
    fs.writeFileSync(gate, '');
    const read = await k.readIn(log, (w) => w === ask('EARLY'));
    check(!!read && read.length === 1, 'once the program takes it, readIn() gives the message it read', read || sentIn(log));
    check(!!await idle('EARLY'), 'the program answers it and the turn ends', (await f.evaluate(readMenu)).log.slice(-300));

    // SL2. A file the user was in last, beside the chat, goes with the next message.
    await call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
      await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: false, preserveFocus: false }); return true;`, note);
    await call('await vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup"); return true;');
    await f.click('#input');
    const pill = await until(async () => { const x = await f.evaluate(readPill); return x.shown && x.on && x.label === 'step-note.txt' ? x : null; }, 15000, 200);
    check(!!pill, 'with step-note.txt open beside the chat and the last file the user was in, the pill under the box names it, lit', pill || await f.evaluate(readPill));
    const besideWent = await k.send(f, log, ask('BESIDE'));
    const withFile = besideWent && await k.readIn(log, (w) => w.endsWith(ask('BESIDE')));
    const taken = withFile ? withFile.find((w) => w.endsWith(ask('BESIDE'))) : '';
    const opened = OPENED.exec(taken || '');
    check(!!opened && path.basename(opened[1]) === 'step-note.txt' && taken.slice(opened[0].length) === ask('BESIDE'),
      "the message goes with the file, the engine's <ide_opened_file> naming step-note.txt before its words", { taken, read: sentIn(log) });
    check(!!await idle('BESIDE'), 'the program answers it and the turn ends', (await f.evaluate(readMenu)).log.slice(-300));
    await shot('step-leftovers-01-beside', { features: ['claude-step-leftovers'], part: EDITOR,
      expect: 'The editor area in two groups: a Claude Code chat tab on the left and the tab step-note.txt on the right, showing "A file a step opened beside the conversation.". In the chat, "Reply with the single word EARLY." with the reply "EARLY", then "Reply with the single word BESIDE." in a bubble with a small step-note.txt chip over its words, and the reply "BESIDE". Under the message box a lit pill naming step-note.txt. Not: an error line, a sign-in page, a message shown twice.' });

    // SL3. Its tabs found by the path as the steps give it and closed: none left, one group, and the next message goes alone.
    const found = await closeNote();
    const after = await until(async () => { const x = await area(); return x.groups === 1 && !x.text.length && !x.shown.length ? x : null; }, 15000, 200);
    check(found > 0 && !!after, 'the step finds the tab of step-note.txt by the path it gave and closes it: no text tab and no text editor left, one editor group',
      { found, area: after || await area() });
    await f.click('#input');
    const gone = await until(async () => { const x = await f.evaluate(readPill); return x.shown ? null : x; }, 15000, 200);
    check(!!gone, 'and the pill under the box is gone', gone || await f.evaluate(readPill));
    const aloneWent = await k.send(f, log, ask('ALONE'));
    const alone = aloneWent && await k.readIn(log, (w) => w.endsWith(ask('ALONE')));
    check(!!alone && alone.includes(ask('ALONE')), 'the next message goes with no file, its words alone', { read: sentIn(log) });
    check(!!await idle('ALONE'), 'the program answers it and the turn ends', (await f.evaluate(readMenu)).log.slice(-300));
    await shot('step-leftovers-02-alone', { features: ['claude-step-leftovers'], part: EDITOR,
      expect: 'The Claude Code chat tab alone in the editor area: one group, no tab step-note.txt. The chat ends with "Reply with the single word ALONE.", its bubble with no file chip, and the reply "ALONE". Not: step-note.txt in any tab, a second editor group, a pill naming step-note.txt under the message box.' });
  } finally {
    await closeNote().catch(() => 0);
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readPill };
