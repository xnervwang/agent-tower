// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex request to change one file, on a Codex page, whose change's lines a Claude Code page's card draws, for
 * test/vscode/chat/run.js on the fake backend: a new Codex conversation in a tab on the stand-in app-server
 * (lib/cx-timeline-rows.js), with a made-up turn posted to its page the way the extension posts one.
 *
 *   cx-cx101shared8  a line added and a line removed on the card filled as the other pages fill them (the theme's
 *                    inserted and removed text, worked out as the page's root has it), not with the fills the rest of
 *                    the Codex page keeps; a line of the card's change longer than the panel keeps cut, with its words
 *                    in the quiet ink at the meta size, the card's only cut line. The extension gives a Codex page
 *                    each line already cut short (src/ui/view-model.js clipRow), so the long line is put into the view
 *                    the page is posted; that a Codex page's call rows do not cut theirs is
 *                    chat/test/ui/codex-panel-cx101shared8.test.js's.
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
/* The characters of the long line the card is given, and those the panel keeps of a line. */
const LONG = 900;
const KEPT = 500;

/* In the page: the open request card's lines added and removed, filled; what the same fills give a row outside the
   card and what the root's give one; and the card's cut words. */
function readLines() {
  const card = document.querySelector('#log .permission:not(.settled)');
  const box = card && card.querySelector(':scope > .perm-diff');
  if (!box || box.hidden) return null;
  const bg = (n) => (n ? getComputedStyle(n).backgroundColor : null);
  const add = box.querySelector('.diff-rows > .diff-row.d-add');
  const del = box.querySelector('.diff-rows > .diff-row.d-del');
  /* A row outside the card, as a call's row of the page is filled, and one filled with the root's formulas, which the
     other pages' rows take; each taken out again. */
  const probe = (cls, style) => {
    const n = document.createElement('div');
    n.className = cls;
    if (style) n.setAttribute('style', style);
    document.getElementById('log').appendChild(n);
    const v = getComputedStyle(n).backgroundColor;
    n.remove();
    return v;
  };
  const root = getComputedStyle(document.documentElement);
  const cut = box.querySelector('.diff-cut-end');
  const cs = cut ? getComputedStyle(cut) : null;
  const long = [...box.querySelectorAll('.diff-rows > .diff-row.d-add .diff-text')].find((t) => t.querySelector('.diff-cut-end'));
  return {
    add: bg(add),
    del: bg(del),
    rowAdd: probe('diff-row d-add'),
    rowDel: probe('diff-row d-del'),
    rootAdd: probe('', `background-color: ${root.getPropertyValue('--at-diff-add-bg')}`),
    rootDel: probe('', `background-color: ${root.getPropertyValue('--at-diff-del-bg')}`),
    cut: cs ? { text: cut.textContent, color: cs.color, ink: long ? getComputedStyle(long).color : '', size: cs.fontSize, white: cs.whiteSpace, display: cs.display,
      kept: long ? long.firstChild.textContent.length : -1, count: box.querySelectorAll('.diff-cut').length } : null,
    page: getComputedStyle(card).fontSize,
  };
}

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { call, check, shot, until } = t;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-101shared8-'));
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  try {
    const opened = await cx.codexPage(t, {}, 'Shared parts stand-in, file request lines');
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = opened.chat;
    const post = (v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
    const folder = (await call('const f = vscode.workspace.workspaceFolders; return f && f[0] ? f[0].uri.fsPath : "";')) || dir;
    const file = path.join(folder, 'src', 'report', 'rates.js');
    const before = 'const RATE = 0.05;\nmodule.exports = { RATE };\n';
    const after = 'const RATE = 0.05;\nconst NOTE = "short";\nmodule.exports = { RATE, NOTE };\n';
    const now = Date.now();
    const at = (s) => now - 60000 + s * 1000;
    const view = cx.viewOf([
      { type: 'userMessage', text: 'Add a note to the rates.', at: at(1) },
      { type: 'turnStart', turnId: 's8', at: at(1) },
      { type: 'permission', requestId: 's8-perm-1',
        request: { kind: 'edit', tool: 'apply_patch', heading: 'Edit files', title: 'Allow Codex to edit the following file?', summary: `Edit ${file}`, path: file,
          diff: { path: file, before, after }, files: [{ path: file }], choices: CHOICES } },
    ], now);
    /* The line added in place of the short note, LONG characters long, as a page given it whole would have it. */
    const long = `const NOTE = "${'y'.repeat(LONG - 16)}";`;
    const ask = view.items.find((it) => it.kind === 'permission');
    if (!check(!!ask && !!ask.change && ask.change.rows.some((r) => r.k === '+' && /NOTE = "short"/.test(r.t)), 'the view has the request with its change', ask && ask.change)) return;
    ask.change = { ...ask.change, rows: ask.change.rows.map((r) => (r.k === '+' && /NOTE = "short"/.test(r.t) ? { ...r, t: long } : r)) };
    await post(view);

    const r = await until(async () => { const s = await chat.evaluate(readLines); return s && s.add && s.del && s.cut ? s : null; }, 8000) || await chat.evaluate(readLines);
    check(!!r && !!r.add && r.add === r.rootAdd && r.add !== r.rowAdd,
      'a line added on the card is filled as the other pages fill one, not with the fill the rest of the Codex page keeps', r && { add: r.add, root: r.rootAdd, row: r.rowAdd });
    check(!!r && !!r.del && r.del === r.rootDel && r.del !== r.rowDel,
      'a line removed so too', r && { del: r.del, root: r.rootDel, row: r.rowDel });
    const left = r && r.cut ? /^… ([\d,]+) more characters(, with changes)?$/.exec(r.cut.text) : null;
    check(!!left && r.cut.kept > KEPT - 20 && r.cut.kept <= KEPT && r.cut.kept + Number(left[1].replace(/,/g, '')) === LONG && r.cut.count === 1,
      `the card's long line, alone, is cut to at most its first ${KEPT} characters, the rest counted after it`, r && r.cut);
    check(!!r && !!r.cut && r.cut.white === 'normal' && r.cut.display === 'inline-block' && parseFloat(r.cut.size) < parseFloat(r.page || '13') && r.cut.color !== r.cut.ink,
      'its words in the quiet ink at the meta size, on a row of their own when they do not fit', r && { cut: r.cut, page: r.page });
    console.log(`  note  Codex file request lines ${JSON.stringify(r)}`);
    await cx.pointerAway(chat);
    await shot('cxs8-1-card-lines', { features: ['codex request change lines'], part: EDITOR,
      expect: 'A Codex conversation in a tab: "Add a note to the rates." and under it an open request card "Make this edit to rates.js?" with the change in a dark rounded well: the removed line on a faint red and the added lines on a faint green, the long added line ending in a smaller grey "… N more characters"; then the three answers.' });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readLines };
