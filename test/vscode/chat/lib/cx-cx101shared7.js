// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex request to change one file, on a Codex page, with the file's line and the change's box a Claude Code page's
 * card draws, for test/vscode/chat/run.js on the fake backend: a new Codex conversation in a tab on the stand-in
 * app-server (lib/cx-timeline-rows.js), with a made-up turn posted to its page the way the extension posts one.
 *
 *   cx-cx101shared7  the line under the question with the file's folder and its lines added and removed in the panel's
 *                    green and red, clear of the question and of the change; the change in the card's well, inside the
 *                    card and clear of the answers; the words of its lines in one column, a line added or removed with
 *                    an edge that shows and its words clear of it; the card given its view as a card without a command is
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const cx = require('./cx-timeline-rows');

const EDITOR = '#workbench\\.parts\\.editor';
const CHOICES = [
  { id: 'accept', label: 'Allow once' },
  { id: 'acceptForSession', label: 'Allow for this session' },
  { id: 'decline', label: 'Deny' },
];

/* In the page: the open request card's file line, its counts, its change's box and the box's first lines. */
function readFileCard() {
  const card = document.querySelector('#log .permission:not(.settled)');
  if (!card) return null;
  const line = card.querySelector(':scope > .cc-file-line');
  const box = card.querySelector(':scope > .perm-diff');
  const ls = line && !line.hidden ? getComputedStyle(line) : null;
  const bs = box && !box.hidden ? getComputedStyle(box) : null;
  const count = (cls) => { const n = line && line.querySelector(`.cc-file-effect .${cls}`); return n ? { text: n.textContent, color: getComputedStyle(n).color } : null; };
  /* A line of the change: its edge, and where its words start against the line's left and its edge. */
  const row = (k) => {
    const r = box && box.querySelector(`.diff-rows > .diff-row.d-${k}`);
    if (!r) return null;
    const s = getComputedStyle(r);
    const text = r.querySelector('.diff-text');
    const range = document.createRange();
    if (text) range.selectNodeContents(text);
    const g = text ? [...range.getClientRects()].filter((x) => x.width > 0) : [];
    return { edge: s.borderLeftWidth, edgeStyle: s.borderLeftStyle, edgeColor: s.borderLeftColor,
      words: g.length ? Math.min(...g.map((x) => x.left)) : null, inner: r.getBoundingClientRect().left + parseFloat(s.borderLeftWidth) };
  };
  const rect = (n) => { if (!n || n.hidden) return null; const b = n.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
  return {
    title: (card.querySelector('.perm-title') || {}).textContent || '',
    line: ls ? { folder: (line.querySelector('.cc-file-dir') || {}).textContent || '', color: ls.color, under: line.nextElementSibling === box || (!!line.nextElementSibling && line.nextElementSibling.nextElementSibling === box) } : null,
    at: { card: rect(card), title: rect(card.querySelector('.perm-title')), line: rect(line), box: rect(box), answers: rect(card.querySelector('.perm-actions')) },
    add: count('n-add'),
    del: count('n-del'),
    box: bs ? { bg: bs.backgroundColor } : null,
    page: getComputedStyle(document.body).backgroundColor,
    added: row('add'),
    removed: row('del'),
    same: row('ctx'),
    view: card.style.getPropertyValue('--view'),
  };
}

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { call, check, shot, until } = t;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-101shared7-'));
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  try {
    const opened = await cx.codexPage(t, {}, 'Shared parts stand-in, file request');
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = opened.chat;
    const post = (v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
    const folder = (await call('const f = vscode.workspace.workspaceFolders; return f && f[0] ? f[0].uri.fsPath : "";')) || dir;
    const file = path.join(folder, 'src', 'report', 'totals.js');
    const before = 'const RATE = 0.05;\nfunction monthly(total) {\n  return total / 12;\n}\nmodule.exports = { monthly };\n';
    const after = 'const RATE = 0.05;\nconst MONTHS = 12;\nfunction monthly(total) {\n  return total / MONTHS;\n}\nfunction yearly(total) { return total; }\nmodule.exports = { monthly, yearly };\n';
    const now = Date.now();
    const at = (s) => now - 60000 + s * 1000;
    await post(cx.viewOf([
      { type: 'userMessage', text: 'Split the monthly total out.', at: at(1) },
      { type: 'turnStart', turnId: 's7', at: at(1) },
      { type: 'permission', requestId: 's7-perm-1',
        request: { kind: 'edit', tool: 'apply_patch', heading: 'Edit files', title: 'Allow Codex to edit the following file?', summary: `Edit ${file}`, path: file,
          diff: { path: file, before, after }, files: [{ path: file }], choices: CHOICES } },
    ], now));

    const r = await until(async () => { const s = await chat.evaluate(readFileCard); return s && s.line && s.box && s.added ? s : null; }, 8000) || await chat.evaluate(readFileCard);
    check(!!r && /Make this edit to/.test(r.title) && /totals\.js/.test(r.title), 'the card asks in Codex\'s words, "Make this edit to totals.js?"', r && r.title);
    const place = r ? r.at : {};
    /* Fails for a folder line run into the question over it or the change under it. */
    check(!!r && !!r.line && /report/.test(r.line.folder) && r.line.under && !!place.title && !!place.line && !!place.box && place.title.bottom <= place.line.top + 0.5 && place.line.bottom <= place.box.top + 0.5,
      'the line under the question names the file\'s folder, under the title and over the change, clear of both', r && { line: r.line, place });
    check(!!r && !!r.add && !!r.del && /^\+\d+$/.test(r.add.text) && /^−\d+$/.test(r.del.text) && r.add.color !== r.del.color && r.add.color !== (r.line || {}).color,
      'at its right the lines added and removed, a minus sign before those removed, in the panel\'s green and red', r && { add: r.add, del: r.del });
    /* Fails for a well on the editor's background, one spilling past the card's sides, or one run into the answers. */
    check(!!r && !!r.box && r.box.bg !== r.page && !!place.box && !!place.card && !!place.answers && place.box.left >= place.card.left - 0.5 && place.box.right <= place.card.right + 0.5 && place.box.bottom <= place.answers.top + 0.5,
      'the change is in the card\'s well, not on the editor\'s background, inside the card and clear of the answers under it', r && { box: r.box, page: r.page, place });
    /* Fails where a line's edge pushes its words out of the column of the others, where the edge does not show, or
       where the words touch it. */
    const lines = r ? [r.added, r.removed, r.same] : [];
    check(lines.every((x) => !!x && x.words !== null) && lines.every((x) => Math.abs(x.words - r.same.words) <= 1)
      && [r.added, r.removed].every((x) => parseFloat(x.edge) > 0 && x.edgeStyle !== 'none' && x.edgeColor !== 'rgba(0, 0, 0, 0)' && x.words - x.inner >= 2),
      'the words of its lines start in one column, a line added or removed with an edge that shows and its words clear of it', r && { added: r.added, removed: r.removed, same: r.same });
    check(!!r && /^\d+(\.\d+)?px$/.test(String(r.view).trim()), 'the card is given its view, as a card without a command is (claude-box-cap.js)', r && r.view);
    console.log(`  note  Codex file request ${JSON.stringify(r)}`);
    await cx.pointerAway(chat);
    await shot('cxs7-1-file-card', { features: ['codex request file line and change box'], part: EDITOR,
      expect: 'A Codex conversation in a tab: "Split the monthly total out." and under it an open request card "Make this edit to totals.js?" with, straight under the title, a grey folder line ending in "report" and at its right a green "+4" and a red "−2"; under it the change in a dark rounded well, its added lines on green and removed on red, each starting a little in from the well\'s left; then the three answers.' });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readFileCard };
