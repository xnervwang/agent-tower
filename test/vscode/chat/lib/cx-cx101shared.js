// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a Codex page differs from the other agents' pages in the parts the Codex, Claude Code and OpenCode pages share,
 * for test/vscode/chat/run.js on the fake backend: a new Codex conversation in a tab on the stand-in app-server
 * (lib/cx-timeline-rows.js), with made-up turns posted to its page the way the extension posts them.
 *
 *   cx-cx101shared   the header has the new look of a Claude Code or OpenCode page: Codex's More and Settings,
 *                    then Bookmarks, and no Recent chats, Session history or New session, square buttons all of one
 *                    size in one row with even gaps, the header as far in at the left as at the right; a new
 *                    conversation's page has no heading to see or hear; of two turns only the last reply shows Copy and
 *                    the others at rest, the first's under the pointer; a review's Worked line folded has no line
 *                    running on under it; a patch of three files names each file under the folder with its lines added
 *                    and removed, the two counts on one line and apart, and a deleted file's row with no counts;
 *                    "/goo" and "/gooal" title the Goal row Gooal and "/go" Goal; and a conversation open in another
 *                    app has its notice, a box with round corners, a hairline that shows and Retry, in the message
 *                    box's place, as far in at the left as at the right, its words whole and Retry clear of them, the
 *                    message box and the Work locally row out of sight until the conversation opens here
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const cx = require('./cx-timeline-rows');
const review = require('./cx-cxreview');
const { toolCallOf } = require(path.join(ROOT, 'src', 'engines', 'codex', 'mapper.js'));

const TIMELINE = require.resolve('./cx-timeline-rows');
const GOALS = path.join(ROOT, 'test', 'fake-codex', 'goals.js');
const EDITOR = '#workbench\\.parts\\.editor';
const HELD = 'This is open in another app\nClose it there to continue here.';

/* In the page: the header, its buttons and the headings a reader of the page finds. */
function readHead() {
  const h = document.getElementById('pageHead');
  const seen = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const buttons = h ? [...h.querySelectorAll('.page-acts > button')].filter(seen).map((b) => {
    const r = b.getBoundingClientRect();
    const n = (v) => Math.round(v * 10) / 10;
    return { id: b.id || b.className, title: b.title, label: b.getAttribute('aria-label') || '', w: n(r.width), h: n(r.height), left: n(r.left), right: n(r.right), mid: n(r.top + r.height / 2),
      mark: b.querySelector('svg.head-mark') ? 'drawn' : b.querySelector('.codicon') ? 'codicon' : '' };
  }) : [];
  const cs = h ? getComputedStyle(h) : null;
  return { cls: h ? h.className : null, buttons, padLeft: cs ? parseFloat(cs.paddingLeft) : 0, padRight: cs ? parseFloat(cs.paddingRight) : 0, px: 1 / window.devicePixelRatio,
    width: h ? h.getBoundingClientRect().width : 0,
    headings: [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(seen).length };
}

/* In the page: each reply's id, whether it is marked the last, and the opacity of its Copy. */
function readActs() {
  return [...document.querySelectorAll('#log > .msg.reply')].map((r) => {
    const copy = r.querySelector(':scope > .reply-acts > .reply-copy');
    return { words: (r.querySelector('.bubble, .text') || r).textContent.trim().slice(0, 40), last: r.classList.contains('last-reply'),
      copy: copy ? getComputedStyle(copy).opacity : null };
  });
}

/* In the page: the review's Worked line, where the turn's line goes after it, and the rows it folds away. */
function readWorked() {
  const w = document.querySelector('#log > .cx-review-worked');
  if (!w) return null;
  const out = [...document.querySelectorAll('#log > .cx-review-work-out')];
  return { next: w.dataset.next || '', line: w.dataset.line || '', open: w.getAttribute('aria-expanded'), out: out.length,
    outShown: out.filter((n) => getComputedStyle(n).display !== 'none').length };
}

/* In the page: each file's row in the open change box, with its words, its counts and where each count is. */
function readFiles() {
  return [...document.querySelectorAll('#log .diff-row.d-file')].filter((r) => r.getClientRects().length > 0).map((r) => {
    const c = r.querySelector('.d-file-count');
    const add = c && c.querySelector('.n-add'), del = c && c.querySelector('.n-del');
    const name = r.firstChild && r.firstChild.nodeType === 3 ? r.firstChild.textContent : r.textContent;
    const at = (n) => { if (!n) return null; const q = n.getBoundingClientRect(); return { left: q.left, right: q.right, mid: q.top + q.height / 2 }; };
    return { name, text: r.textContent, title: r.title, add: add ? add.textContent : null, del: del ? del.textContent : null,
      addColor: add ? getComputedStyle(add).color : null, gap: c ? getComputedStyle(c).columnGap : null, addAt: at(add), delAt: at(del) };
  });
}

/* In the page: the name of each row of the / menu. */
function readMenu() {
  const m = document.getElementById('menu');
  if (!m || m.hidden) return null;
  return [...m.querySelectorAll('.menu-item')].map((r) => (r.querySelector('.menu-name') || r).textContent.replace(/\s+/g, ' ').trim());
}

/* In the page: the notice of a conversation open elsewhere, where it is in the dock, its corners and edge, whether its
   words are cut, where its words and Retry are, and what is out of sight meanwhile. `px` is a screen pixel in page
   pixels. */
function readLock() {
  const b = document.getElementById('heldBar');
  const shown = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const form = document.getElementById('composer');
  const where = document.querySelector('#dock > .cx-where');
  if (!b) return { bar: false, composer: shown(form), where: shown(where) };
  const cs = getComputedStyle(b);
  const r = b.getBoundingClientRect();
  const fr = form ? form.getBoundingClientRect() : null;
  const retry = b.querySelector('.held-retry');
  const words = b.querySelector('.held-text');
  const dock = b.closest('#dock');
  const dr = dock ? dock.getBoundingClientRect() : null;
  const at = (n) => { if (!n || !shown(n)) return null; const q = n.getBoundingClientRect(); return { left: q.left, right: q.right, top: q.top, bottom: q.bottom }; };
  const inner = words ? [...words.querySelectorAll('*')].concat(words) : [];
  const alpha = (c) => {
    if (!c || c === 'transparent') return 0;
    const m = /\/\s*([\d.]+)(%?)\s*\)$/.exec(c) || /^rgba\([^)]*,\s*([\d.]+)(%?)\s*\)$/.exec(c);
    return m ? Number(m[1]) / (m[2] ? 100 : 1) : 1;
  };
  return { bar: shown(b), inDock: !!dock, beforeForm: b.nextElementSibling === form, overLog: b.nextElementSibling === document.getElementById('middle'),
    sides: dr ? [Math.round((r.left - dr.left) * 10) / 10, Math.round((dr.right - r.right) * 10) / 10] : null,
    wordsCut: inner.some((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).textOverflow !== 'ellipsis'), wordsAt: at(words), retryAt: at(retry),
    radius: cs.borderTopLeftRadius, edges: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map(parseFloat),
    edgeStyle: cs.borderTopStyle, edgeColor: cs.borderTopColor, edgeAlpha: alpha(cs.borderTopColor), px: 1 / window.devicePixelRatio, left: Math.round(r.left), width: Math.round(r.width), formLeft: fr ? Math.round(fr.left) : null,
    bottomGap: Math.round(window.innerHeight - r.bottom), text: (b.querySelector('.held-text') || {}).textContent || '',
    retry: shown(retry) ? retry.textContent.trim() : '', composer: shown(form), where: shown(where) };
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep } = t;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-101shared-'));
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  try {
    const opened = await cx.codexPage(t, { FAKE_CODEX_EXTRA: [TIMELINE, GOALS].join(path.delimiter), FAKE_CODEX_GOALS: path.join(dir, 'goals.json') }, 'Shared parts stand-in');
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = opened.chat;

    /* The header, and no heading on the new conversation's page. */
    const head = await until(async () => { const h = await chat.evaluate(readHead); return h.buttons.length >= 3 ? h : null; }, 15000) || await chat.evaluate(readHead);
    check(/\bcc-head\b/.test(head.cls || ''), "the header has the new look, as on a Claude Code or OpenCode page", head.cls);
    check(JSON.stringify(head.buttons.map((b) => b.title || b.label)) === JSON.stringify(['Chat actions', 'Settings', 'Bookmarks']),
      "Codex's More and Settings, then Bookmarks: no Session history or New session, the conversation list and the tab's title bar have those", head.buttons);
    const d = Math.max(1, head.px || 1);
    const gaps = head.buttons.slice(1).map((b, i) => Math.round((b.left - head.buttons[i].right) * 10) / 10);
    check(head.buttons.length > 1 && head.buttons.every((b) => Math.abs(b.w - b.h) <= d && Math.abs(b.w - head.buttons[0].w) <= d && Math.abs(b.mid - head.buttons[0].mid) <= d)
      && gaps.every((g) => g >= 0 && Math.abs(g - gaps[0]) <= d),
      'the header\'s buttons are squares of one size in one row, evenly spaced', { buttons: head.buttons.map((b) => [b.w, b.h, b.mid]), gaps });
    check(head.buttons.slice(2).every((b) => b.mark === 'drawn'), 'the shared buttons\' marks drawn in lines', head.buttons.map((b) => b.mark));
    check(head.padLeft > 0 && head.padRight > 0 && Math.abs(head.padLeft - head.padRight) <= d,
      'the header is as far in from the page\'s left side as from its right, neither side pressed against the edge', { padLeft: head.padLeft, padRight: head.padRight });
    check(head.headings === 0, 'a new conversation\'s page has no heading, empty or over the log, as Codex\'s', head.headings);
    await cx.pointerAway(chat);
    await shot('cxs1-head', { features: ['codex page header'], part: EDITOR,
      expect: 'A new Codex conversation in an editor tab. Along the top a header with no title and, at its right, three square buttons of one size in one row and nothing after them: three dots, a gear and a bookmark drawn in thin lines. Under it Codex\'s empty page and the message box "Ask Codex anything. @ to use plugins or mention files" (cut with an ellipsis where the box is narrow).' });

    /* Two turns: at rest, Copy and the other buttons show under the last reply only. */
    const now = Date.now();
    const at = (s) => now - 120000 + s * 1000;
    const two = cx.viewOf([
      { type: 'userMessage', text: 'Sum the October rows.', at: at(1) }, { type: 'turnStart', turnId: 's0', at: at(1) },
      { type: 'text', delta: 'October comes to 412.', at: at(2) }, { type: 'turnEnd', turnId: 's0', reason: 'endTurn', at: at(3) },
      { type: 'userMessage', text: 'And November?', at: at(4) }, { type: 'turnStart', turnId: 's1', at: at(4) },
      { type: 'text', delta: 'November comes to 388.', at: at(5) }, { type: 'turnEnd', turnId: 's1', reason: 'endTurn', at: at(6) },
    ], now);
    await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), two);
    await cx.pointerAway(chat);
    const acts = await until(async () => { const a = await chat.evaluate(readActs); return a.length === 2 && a.every((x) => x.copy !== null) ? a : null; }, 10000) || await chat.evaluate(readActs);
    check(acts.length === 2 && !acts[0].last && acts[1].last && acts[0].copy === '0' && acts[1].copy === '1',
      'at rest Copy shows under the last reply alone, as on the other pages and under Codex\'s latest turn', acts);
    await chat.hover('#log > .msg.reply >> nth=0', { timeout: 5000 }).catch(() => {});
    const hovered = await until(async () => { const a = await chat.evaluate(readActs); return a[0] && a[0].copy === '1' ? a : null; }, 3000);
    check(!!hovered, "under the pointer the first reply's Copy shows", hovered || await chat.evaluate(readActs));
    await shot('cxs2-reply-acts', { features: ['codex reply actions'], part: EDITOR,
      expect: 'A Codex conversation of two turns, "Sum the October rows." answered "October comes to 412." and "And November?" answered "November comes to 388.". The pointer is on the first reply, under which a row of small grey buttons shows (copy, bookmark, three dots); the same row shows under the last reply. Nothing else is open.' });
    await cx.pointerAway(chat);
    await sleep(300);
    const rest = await chat.evaluate(readActs);
    check(rest[0] && rest[0].copy === '0', "with the pointer away the first reply's Copy is out of sight again, keeping its place", rest);

    /* A review: folded, its Worked line has no line running on under it to the rows it folds away. */
    await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), review.viewOf(Date.now()));
    const worked = await until(async () => { const w = await chat.evaluate(readWorked); return w && w.out > 0 ? w : null; }, 10000);
    check(!!worked && worked.outShown === 0 && worked.next !== 'row', "folded, the line from the Worked row goes on to the reply, not to the rows it folds away", worked || await chat.evaluate(readWorked));
    await cx.pointerAway(chat);
    await shot('cxs3-review-folded', { features: ['codex review worked line'], part: EDITOR,
      expect: 'A Codex conversation: "Draft a dry-run for the importer." answered "Here is the plan.", then a review prompt drawn as a message of yours, under it one line "Worked" with a chevron, then the reply "The check is right for categories that have a limit.". At the left of the rows no bit of vertical line hangs under "Worked" into the gap before the reply.' });

    /* A patch of three files: each file's row with its counts, a deleted file's with none. */
    const folder = (await call('const f = vscode.workspace.workspaceFolders; return f && f[0] ? f[0].uri.fsPath : "";')) || '';
    const call3 = toolCallOf({ type: 'fileChange', id: 'sp1', status: 'completed', changes: [
      { path: path.join(folder, 'NOTES.md'), kind: { type: 'update' }, diff: '@@ -5,2 +5,3 @@\n-Keep one statement per file.\n+Keep one statement per file, named by month.\n+Name it by month.\n context\n' },
      { path: path.join(folder, 'tests', 'test_notes.py'), kind: { type: 'add' }, diff: 'def test_notes():\n    assert True\n' },
      { path: path.join(folder, 'old.md'), kind: { type: 'delete' }, diff: 'gone\n' },
    ] });
    const patch = cx.viewOf([
      { type: 'userMessage', text: 'Tidy the notes.', at: at(1) }, { type: 'turnStart', turnId: 's2', at: at(1) },
      { type: 'toolCall', id: call3.id, name: call3.name, input: call3.input, at: at(2) }, { type: 'toolResult', id: call3.id, content: 'Success.', isError: false, at: at(3) },
      { type: 'text', delta: 'The notes are tidy.', at: at(4) }, { type: 'turnEnd', turnId: 's2', reason: 'endTurn', at: at(5) },
    ], Date.now());
    await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), patch);
    let files = await until(async () => { const f = await chat.evaluate(readFiles); return f.length ? f : null; }, 3000);
    if (!files) {
      await chat.click('#log .tool .tool-head >> nth=0', { timeout: 5000 }).catch(() => {});
      files = await until(async () => { const f = await chat.evaluate(readFiles); return f.length ? f : null; }, 8000);
    }
    /* The added file's path relative to the folder as the system writes it, with a backslash on Windows. */
    const added = path.join('tests', 'test_notes.py');
    const want = [['Update NOTES.md', '+2', '-1'], [`Add ${added}`, '+2', '-0'], ['Delete old.md', null, null]];
    const got = (files || []).map((f) => [f.name, f.add, f.del]);
    check(!!files && JSON.stringify(got) === JSON.stringify(want), "each file's row names it under the folder, then its lines added and removed; a deleted file's none, as Codex's page", files);
    /* The row names each file the patch changes, the one it deletes too, and no one file's folder (view-model.js
       patchFiles): it named the first alone. */
    const patchHead = await chat.evaluate(() => {
      const row = [...document.querySelectorAll('#log .tool')].find((r) => (r.querySelector('.tool-name') || {}).textContent === 'Edit');
      const dir = row && row.querySelector('.tool-dir');
      return row ? { summary: (row.querySelector('.tool-summary') || {}).textContent || '', dir: dir && !dir.hidden ? dir.textContent : '' } : null;
    });
    check(!!patchHead && patchHead.summary === 'NOTES.md, test_notes.py, old.md' && !patchHead.dir, "the change's row names the three files it changes, the deleted one too, and no folder after them", patchHead);
    const counts = files && files[0];
    check(!!counts && !!counts.addAt && !!counts.delAt && counts.delAt.left >= counts.addAt.right + 0.5 && Math.abs(counts.addAt.mid - counts.delAt.mid) <= 1,
      'the two counts are on one line, the removed count after the added one', counts);
    await cx.pointerAway(chat);
    await shot('cxs4-patch-files', { features: ['codex patch file rows'], part: EDITOR,
      expect: `A Codex conversation: "Tidy the notes." and a row "Edit NOTES.md, test_notes.py, old.md" for a change to three files, open to show its lines. Inside it a row "Update NOTES.md" ending with a green "+2" and a red "-1", later "Add ${added}" ending with "+2" and "-0", and "Delete old.md" with no numbers after it. No row shows a whole path from the root of the disk.` });

    /* The / menu's Goal row as Codex's composer titles it. */
    const rowsFor = async (text) => {
      await chat.fill('#input', '');
      await chat.click('#input');
      await chat.type('#input', text);
      return until(async () => { const r = await chat.evaluate(readMenu); return r && r.length ? r : null; }, 8000);
    };
    const goo = await rowsFor('/goo');
    check(!!goo && goo.includes('Gooal') && !goo.includes('Goal'), 'with "/goo" the Goal row is titled Gooal', goo);
    await shot('cxs5-goal-row', { features: ['codex slash goal title'], part: EDITOR,
      expect: 'A Codex conversation with "/goo" in the message box and the slash menu open over it; its row for the goal command is titled "Gooal", its letters typed in bold, with its description after it. No row reads "Goal".' });
    const gooal = await rowsFor('/gooal');
    check(!!gooal && gooal.includes('Gooal'), 'with "/gooal" too', gooal);
    const go = await rowsFor('/go');
    check(!!go && go.includes('Goal') && !go.includes('Gooal'), 'and with "/go" it is Goal', go);
    await page.keyboard.press('Escape');
    await chat.fill('#input', '');

    /* Open in another app: the notice in the message box's place. */
    await chat.evaluate((text) => window.postMessage({ type: 'readOnly', text, retry: true, busy: false }, '*'), HELD);
    const lock = await until(async () => { const l = await chat.evaluate(readLock); return l.bar ? l : null; }, 5000) || await chat.evaluate(readLock);
    check(lock.bar && lock.inDock && lock.beforeForm && !lock.overLog, "the notice is in the message box's place, not over the log", lock);
    check(!lock.composer && !lock.where, 'the message box and Work locally are out of sight meanwhile', lock);
    check(lock.text === HELD && lock.retry === 'Retry' && !!lock.sides && lock.sides.every((x) => x >= 0) && Math.abs(lock.sides[0] - lock.sides[1]) <= 1
      && !lock.wordsCut && !!lock.wordsAt && !!lock.retryAt && lock.retryAt.left >= lock.wordsAt.right - 0.5,
      'a box as far in at the left as at the right, its title and its second line whole, and Retry clear of them at their right', lock);
    /* Chromium draws an edge a whole number of screen pixels wide, at least one, and reads it back in page pixels: a 1px
       edge reads 1.44px in a window that maps 1.44 page pixels to a screen pixel. So the edge is judged by whether it
       shows and stays a single screen pixel, not by its width in page pixels. */
    const hairline = (lock.px || 1) + 0.25;
    check(parseFloat(lock.radius) > 0 && !!lock.edges && lock.edges.every((w) => w > 0 && w <= hairline)
      && lock.edgeStyle !== 'none' && lock.edgeStyle !== 'hidden' && lock.edgeAlpha > 0,
      'a box with round corners and a hairline that shows on every side, no wider than a screen pixel', lock);
    await cx.pointerAway(chat);
    await shot('cxs6-lock', { features: ['codex open elsewhere'], part: EDITOR,
      expect: 'A Codex conversation tab: the log of "Tidy the notes." above, and at the bottom, where the message box would be, a box with round corners and a thin grey edge holding a lock, "This is open in another app" in bold over "Close it there to continue here." in a quieter grey, and at its right, after a short vertical line, a plain "Retry". There is no message box, no Work locally row, and nothing over the log.' });
    await chat.evaluate(() => window.postMessage({ type: 'readOnly', clear: true }, '*'));
    const back = await until(async () => { const l = await chat.evaluate(readLock); return !l.bar && l.composer ? l : null; }, 5000);
    check(!!back, 'once it opens here the notice goes and the message box is back', back || await chat.evaluate(readLock));
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readHead, readActs, readWorked, readFiles, readLock };
