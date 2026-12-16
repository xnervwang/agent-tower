// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the message box with lines selected in an editor beside the chat, for test/vscode/chat/run.js. With the
 * chat about 360 pixels wide, as the Claude Code panel's new look lays out a narrow box (chat/media/chat.css, @container
 * composer): the model's name and the pill for the selection on one line, the pill whole after the name, and the
 * buttons under them with the mode and the send button at their end, two lines in all. With the chat wide the model,
 * the pill and the buttons stay on one line.
 */

const fs = require('fs');
const path = require('path');

const EDITOR = '#workbench\\.parts\\.editor';
/* The chat's group about this wide, as when an editor is opened beside the chat in a window of common size. */
const NARROW_GROUP = 395;

/* t: { page, call, check, shot, until, sleep, frameWith, folder } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, folder } = t;
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, opts); };

  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  await sleep(1500);
  let chat = await frameWith(page, '#input', 30000);
  check(!!chat, 'a new chat page opens for the row under its message box');
  if (!chat) return;

  /* Three lines selected in an editor beside the chat, the editor in front, so that the selection goes with a message. */
  const file = path.join(folder, 'narrow-rules.txt');
  fs.writeFileSync(file, ['first rule', 'second rule', 'third rule', 'fourth rule', 'fifth rule', 'sixth rule'].join('\n') + '\n');
  await call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    const ed = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false, preview: false });
    ed.selection = new vscode.Selection(2, 0, 4, 10); return true;`, file);
  /* The share of the editor area that leaves the chat's group `px` wide. */
  const share = (px) => page.evaluate((w) => { const e = document.querySelector('#workbench\\.parts\\.editor'); const all = e ? e.getBoundingClientRect().width : 0;
    return all > 0 ? Math.min(0.8, Math.max(0.15, w / all)) : 0.3; }, px);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);

  /* Where the row's parts are, and on how many lines its shown parts sit. */
  const rowNow = () => chat.evaluate(() => {
    const box = (e) => { if (!e || e.hidden || !e.getClientRects().length) return null; const b = e.getBoundingClientRect();
      return b.width > 0 ? { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), mid: Math.round(b.top + b.height / 2) } : null; };
    const tools = document.getElementById('tools'), btn = document.getElementById('addSelection');
    const shown = [...tools.children].filter((e) => !e.classList.contains('spacer') && box(e));
    const mids = shown.map((e) => box(e).mid).sort((a, b) => a - b);
    let lines = 0;
    for (let i = 0; i < mids.length; i++) if (i === 0 || mids[i] - mids[i - 1] > 8) lines++;
    return { composer: document.getElementById('composer').clientWidth, lines, label: btn && !btn.hidden ? btn.textContent : '',
      whole: !!btn && btn.scrollWidth <= btn.clientWidth + 1, model: box(document.querySelector('#tools .model-pill')), pill: box(document.getElementById('ctxPill')),
      send: box(document.getElementById('send')), first: box(shown.find((e) => !e.matches('.model-pill, .ctx-pill')) || null) };
  });
  const same = (a, b) => !!a && !!b && Math.abs(a.mid - b.mid) <= 4;

  // N1. About 360 pixels wide: the model's name and the selection on one line, the buttons and the send button under them.
  await layout(await share(NARROW_GROUP));
  chat = await frameWith(page, '#input', 20000);
  const narrow = chat ? await until(async () => { const r = await rowNow(); return r.composer <= 400 && /^3 lines selected$/.test(r.label) && r.pill && r.model ? r : null; }, 15000) : null;
  const n = narrow || (chat ? await rowNow() : null);
  check(!!narrow && !!n.first && n.composer >= 300 && n.whole && same(n.pill, n.model) && n.pill.left >= n.model.right && n.pill.bottom <= n.first.top
    && same(n.send, n.first) && n.lines === 2,
  'with the chat about 360 pixels wide and 3 lines selected beside it, "3 lines selected" is whole on the model\'s line after its name, and the buttons, the mode and the send button share the line under it', n);
  if (narrow) {
    await picture('n01-narrow-selection', { features: ['narrow message box with a selection'], part: EDITOR,
      expect: 'The chat on the left, about 400 pixels wide, a little over a third of the editor area, with narrow-rules.txt on the right, lines 3 to 5 selected. Under the chat\'s message box: on one line the model\'s name and, after it, a pill "3 lines selected" with its lines icon and a ×, the words whole; on the line under it the buttons (+, /, the context ring, information, Focus view, sound) and, at the right end, the mode and the send button. No third line, and nothing cut short with an ellipsis.' });
  }

  // N2. Wide: the model, the pill and the buttons on one line.
  await layout(0.7);
  chat = await frameWith(page, '#input', 20000);
  const wide = chat ? await until(async () => { const r = await rowNow(); return r.composer > 400 && r.pill && r.lines === 1 ? r : null; }, 15000) : null;
  const w = wide || (chat ? await rowNow() : null);
  check(!!wide && !!w.first && same(w.model, w.send) && same(w.pill, w.first) && w.whole,
    'with the chat wide the model, the selection\'s pill and the buttons with the send button stay on one line', w);
  if (wide) {
    await picture('n02-wide-selection', { features: ['wide message box with a selection'], part: EDITOR,
      expect: 'The chat on the left, most of the editor area wide, with narrow-rules.txt on the right, lines 3 to 5 selected. Under the chat\'s message box one line: +, /, the context ring, the model\'s name, a pill "3 lines selected" with its lines icon and a ×, then the information, Focus view and sound buttons, the mode and the send button at the right end.' });
  }

  await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath === vscode.Uri.file(arg).fsPath);
    await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`, file).catch(() => {});
}

module.exports = { run };
