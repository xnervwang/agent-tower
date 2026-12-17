// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The column and the call rows of a Claude Code page about 393 pixels wide, for test/vscode/chat/run.js, on the stand-in
 * claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-row-look.js), as the Claude Code panel's new
 * look lays them out (chat/media/claude-row-look.css), in a dark theme and then a light one:
 *   the column        16px in from the page's left edge: your message, the thinking row, the call rows, the reply and
 *                     the message box, which keeps 16px at its right too; each row's dot 3px and its line 6px into the
 *                     row, a thinking row's and a call row's words 20px into it
 *   a call's row      4px past its words at either side, so 8px wider than the column's words
 *   the words         after a Read's and an Edit's name the file's name in weight 500 and the colour of links; after
 *                     Bash what the command does in weight 500
 *   the arrow         a Read's and a Bash's of no width and not drawn, so that the folder runs to the row's end; shown
 *                     under the pointer; after an Edit's counts the new look's caret in its place, 3px after them, drawn
 *                     (chat/media/claude-ended-fold.js)
 * and first, with the page 346 pixels wide, an Edit that waits for its answer and then the same Edit answered: its folder
 * drawn; while it waits no Open diff, not even under the pointer, and once answered Open diff taking no room and not
 * drawn until the row is pointed at.
 * The channel setting, the theme, the layout and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { ROW, ASK } = require('../helper/stand-in-turns/claude-row-look');
const SP = require('./screen-px');
const { rgba } = require('./claude-diff-sides');

/* The chat's page this wide, as in a window of common size with an editor beside the chat; and narrower, where an Edit's
   folder has least room. */
const WIDTH = 393;
const NARROW = 346;
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
/* How far two edges may be apart and still be the same edge. */
const NEAR = 0.5;
/* Two inks the same as resolved, whatever form the page gives each in: a dark theme's link ink mixed in srgb
   (claude-call-marks.css --cm-link) comes as color(srgb …), the theme's as rgb(…). Within a step of a channel. */
const sameInk = (a, b) => { const x = rgba(a), y = rgba(b); return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) <= 1 / 255 + 1e-6); };
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;

/* The page's column and its rows: where each starts and ends, its dot and its line, and for each call row its words, its
   state and its arrow. */
function readColumn() {
  const r1 = (n) => Math.round(n * 10) / 10;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: r1(b.left), right: r1(b.right), top: r1(b.top), width: r1(b.width), height: r1(b.height) }; };
  const colour = (value) => { const p = document.createElement('span'); p.style.color = value; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  /* Where the first words drawn in `e` start. */
  const wordsLeft = (e) => {
    const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      if (!n.textContent.trim() || !n.parentElement.getClientRects().length) continue;
      const rg = document.createRange();
      rg.selectNodeContents(n);
      const r = [...rg.getClientRects()].find((x) => x.width > 0);
      if (r) return r1(r.left);
    }
    return null;
  };
  /* Where the lines of words drawn in `e` start: the leftmost of them. A reply's first line starts after its time line,
     which stands at the start of that line (claude-time-line.css); its other lines start at the column's edge. */
  const linesLeft = (e) => {
    const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let n, left = null;
    while ((n = walker.nextNode())) {
      if (!n.textContent.trim() || !n.parentElement.getClientRects().length) continue;
      const rg = document.createRange();
      rg.selectNodeContents(n);
      for (const r of rg.getClientRects()) if (r.width > 0 && (left === null || r.left < left)) left = r1(r.left);
    }
    return left;
  };
  /* The left edge of `e`'s ::before or ::after, from its `left` in the box it is placed in. */
  const mark = (e, which) => { const c = getComputedStyle(e, which); return c.display === 'none' || c.content === 'none' ? null : r1(e.getBoundingClientRect().left + parseFloat(c.left)); };
  const log = document.getElementById('log');
  const ls = getComputedStyle(log);
  const lb = log.getBoundingClientRect();
  const column = { left: r1(lb.left + parseFloat(ls.paddingLeft)), right: r1(lb.left + log.clientWidth - parseFloat(ls.paddingRight)), padding: ls.paddingLeft };
  const user = document.querySelector('#log .msg.user');
  const reasoning = document.querySelector('#log details.reasoning.tl');
  const reply = [...document.querySelectorAll('#log .msg.reply.tl')].pop();
  const dock = document.getElementById('dock');
  const rows = [...document.querySelectorAll('#log .tool.tl')].map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const hs = getComputedStyle(head);
    const name = head.querySelector('.tool-name');
    const summary = head.querySelector('.tool-summary');
    const dir = head.querySelector(':scope > .tool-dir');
    const state = head.querySelector(':scope > .tool-state');
    const chev = head.querySelector(':scope > .chev');
    const cut = dir && dir.querySelector(':scope > span');
    const diff = head.querySelector(':scope > .tool-open-diff');
    const words = summary && document.createRange();
    if (words) words.selectNodeContents(summary);
    const wr = words ? [...words.getClientRects()].filter((x) => x.width > 0) : [];
    return { tool: name.textContent, row: box(row), head: box(head), content: { left: r1(head.getBoundingClientRect().left + parseFloat(hs.paddingLeft)), right: r1(head.getBoundingClientRect().right - parseFloat(hs.paddingRight)) },
      dot: mark(row, '::before'), line: mark(row, '::after'),
      summary: summary ? { text: summary.textContent, weight: getComputedStyle(summary).fontWeight, colour: getComputedStyle(summary).color, link: summary.classList.contains('file-link'),
        left: wr.length ? r1(wr[0].left) : null } : null,
      dir: dir && !dir.hidden ? box(dir) : null, cut: cut && dir && !dir.hidden ? box(cut) : null,
      diff: diff && !diff.hidden ? { box: box(diff), opacity: getComputedStyle(diff).opacity, position: getComputedStyle(diff).position } : null,
      waiting: row.classList.contains('waiting'),
      state: state ? { text: state.textContent, box: box(state) } : null,
      chev: chev ? { box: box(chev), opacity: getComputedStyle(chev, '::before').opacity, content: getComputedStyle(chev, '::before').content } : null,
      caret: state && state.querySelector(':scope > .ended-caret') ? box(state.querySelector(':scope > .ended-caret')) : null };
  });
  return { width: innerWidth, theme: document.body.className.match(/vscode-(dark|light|high-contrast)/)?.[1] || '', link: colour('var(--vscode-textLink-foreground)'),
    column, user: box(user), userBox: box(user && user.querySelector('.user-box')), dock: box(dock),
    reasoning: reasoning ? { row: box(reasoning), dot: mark(reasoning, '::before'), words: box(reasoning.querySelector(':scope > summary')) } : null,
    reply: reply ? { row: box(reply), words: linesLeft(reply.querySelector('.md') || reply) } : null, rows };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder } = t;
  for (const [rel, text] of [[ROW.file, ROW.before], [ASK.file, ASK.before]]) {
    const file = path.join(folder, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }

  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'row-look');
  if (!c) return;
  try {
    /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it. */
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    const sizeTo = async (px) => {
      let share = area > 0 ? Math.min(0.8, Math.max(0.15, px / area)) : 0.3;
      let w = 0;
      for (let i = 0; i < 4; i++) {
        await layout(share);
        await sleep(800);
        await c.again();
        w = c.f ? await c.f.evaluate(() => innerWidth) : 0;
        if (!w || Math.abs(w - px) <= 1) break;
        share = Math.min(0.8, Math.max(0.15, share * px / w));
      }
      return w;
    };
    /* The pointer onto the log's empty corner: a page left by the pointer outside its frame keeps what it last pointed
       at as pointed at. */
    const away = async () => { await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {}); await sleep(300); };
    const near = (a, b) => SP.near(a, b, PX, NEAR);

    /* 346 pixels wide: the Edit that waits, then answered, has its folder; Open diff takes no room. */
    const narrow = await sizeTo(NARROW);
    check(Math.abs(narrow - NARROW) <= 2, `the chat's page is about ${NARROW} pixels wide`, narrow);
    await c.send('[turn:claude-row-look]');
    const asking = await until(() => c.f.evaluate(() => !!document.querySelector('#log .permission:not(.settled) button[data-decision="allowOnce"]')), 60000, 300);
    check(!!asking, `the turn's second Edit waits for its answer`, asking);
    const askName = ASK.file.split('/').pop();
    const askRow = async () => { await away(); const v = await c.f.evaluate(readColumn); return v.rows.filter((r) => r.tool === 'Edit' && r.summary && r.summary.text === askName).pop() || null; };
    for (const when of ['waiting', 'answered']) {
      /* Answered, the change's tab beside the chat closes, and its group with it: the page is made narrow again. */
      if (when === 'answered') {
        const again = await sizeTo(NARROW);
        check(Math.abs(again - NARROW) <= 2, `the chat's page is about ${NARROW} pixels wide once the Edit is answered`, again);
      }
      const r = await askRow();
      check(!!r && (when === 'answered' || r.waiting) && !!r.dir && !!r.cut && r.cut.width >= 1 && near(r.cut.top, r.dir.top) && near(r.dir.right, r.content.right - (when === 'waiting' ? 4 : r.content.right - r.state.box.left + 10)),
        `${NARROW}px: the Edit ${when === 'waiting' ? 'that waits for its answer' : 'once answered'} draws its folder, to ${when === 'waiting' ? 'the row\'s end' : 'its counts'}`, r && { dir: r.dir, cut: r.cut, content: r.content, state: r.state, waiting: r.waiting });
      if (when === 'waiting') check(!!r && !r.diff, `${NARROW}px: the Edit that waits has no Open diff`, r && r.diff);
      else check(!!r && !!r.diff && r.diff.position === 'absolute' && r.diff.opacity === '0', `${NARROW}px: the Edit ${when}: Open diff takes no room and is not drawn`, r && r.diff);
      if (when === 'waiting') {
        const head = c.f.locator('#log .tool.tl > .tool-head').filter({ has: c.f.locator('.tool-summary', { hasText: askName }) }).last();
        await head.hover({ position: { x: 10, y: 8 } });
        const over = await until(() => c.f.evaluate((n) => { const h = [...document.querySelectorAll('#log .tool.tl > .tool-head')].filter((x) => x.querySelector('.tool-summary').textContent === n).pop();
          if (!h.matches(':hover')) return null;
          const d = h.querySelector('.tool-open-diff');
          const drawn = (e) => { const s = getComputedStyle(e, '::before'); return s.display !== 'none' && s.content !== 'none'; };
          return { button: getComputedStyle(d).display, chev: drawn(h.querySelector(':scope > .chev')), state: drawn(h.querySelector(':scope > .tool-state')) }; }, askName), 5000, 100);
        check(!!over && over.button === 'none' && !over.chev && !over.state, `${NARROW}px: pointed at, the waiting Edit shows neither Open diff nor an arrow, as the panel's`, over);
        await away();
        await c.f.locator('#log .permission:not(.settled) button[data-decision="allowOnce"]').first().click();
      }
      if (when === 'waiting') {
        const ended = await c.ended(ROW.done);
        check(!!ended, 'the turn of a thought, a Read, a Bash and two Edits ends once the second is allowed', ended && ended.log.slice(-400));
        common.drewCleanly(check, ended, 'the column and its rows');
      }
    }
    await shot('claude-row-look-00-narrow', { features: ['claude-row-column'], part: common.EDITOR,
      expect: `A Claude Code conversation in a dark theme, its page about ${NARROW} pixels wide on the left, an empty group on the right. Near the bottom of the log: "Edit ${askName} expenses" with ${askName} in the link colour and "expenses" in small grey words after it, then "+1 -1" and a small arrow at the right end, its change under it; then the reply "${ROW.done}". No icon button at the end of any row; no Edit row without its folder.` });

    const wide = await sizeTo(WIDTH);
    check(Math.abs(wide - WIDTH) <= 2, `the chat's page is about ${WIDTH} pixels wide again`, wide);
    for (const which of [DARK, LIGHT]) {
      await theme(which);
      await sleep(1500);
      await c.again();
      await away();
      const tag = which === DARK ? 'dark' : 'light';
      const got = await until(async () => { const v = await c.f.evaluate(readColumn); return v.rows.length >= 3 && v.theme === tag ? v : null; }, 20000, 300)
        || await c.f.evaluate(readColumn);
      const col = got.column;
      const pick = (tool) => got.rows.find((r) => r.tool === tool);
      const read = pick('Read'), bash = pick('Bash'), edit = pick('Edit');
      check(Math.abs(got.width - WIDTH) <= 2, `${tag}: the chat's page is about ${WIDTH} pixels wide`, got.width);
      /* The log's padding is 16px exactly, or within one screen pixel where the window is zoomed out. */
      check(SP.near(parseFloat(col.padding), 16, PX, 0) && near(col.left, 16) && !!got.user && near(got.user.left, col.left) && !!got.userBox && near(got.userBox.left, col.left)
        && !!got.reply && near(got.reply.row.left, col.left) && near(got.reply.words, col.left),
      `${tag}: the column starts 16px in, the panel's margin: your message's box and the reply's words at its edge`, { column: col, user: got.user, userBox: got.userBox, reply: got.reply });
      check(!!got.dock && near(got.dock.left, 16) && near(got.width - got.dock.right, 16), `${tag}: the message box keeps 16px at either side`, { dock: got.dock, width: got.width });
      const rs = got.reasoning;
      check(!!rs && near(rs.row.left, col.left) && near(rs.dot, col.left + 3) && !!rs.words && near(rs.words.left, col.left + 20),
        `${tag}: the thinking row is in the column, its dot 3px and its words 20px into it`, rs);
      for (const r of [read, bash, edit]) {
        check(!!r && near(r.row.left, col.left) && near(r.dot, col.left + 3) && near(r.line, col.left + 6) && near(r.content.left, col.left + 20)
          && near(r.head.left, r.content.left - 4) && near(r.head.width, (col.right - col.left - 20) + 8) && near(r.content.right, col.right),
        `${tag}: ${r ? r.tool : 'a call'}'s row has its dot 3px and its line 6px into the column, its words 20px in, and its box 4px past them at either side`, r && { row: r.row, head: r.head, content: r.content, dot: r.dot, line: r.line, column: col });
        check(!!r && !!r.summary && r.summary.weight === '500', `${tag}: ${r ? r.tool : 'a call'}'s words after its name are in weight 500`, r && r.summary);
      }
      check(!!read && read.summary.link && sameInk(read.summary.colour, got.link) && !!edit && edit.summary.link && sameInk(edit.summary.colour, got.link),
        `${tag}: the file's name of the Read and of the Edit is in the colour of links`, { read: read && read.summary, edit: edit && edit.summary, link: got.link });
      check(!!bash && bash.summary.text === ROW.description, `${tag}: Bash says what the command does`, bash && bash.summary);
      for (const r of [read, bash]) {
        check(!!r && !!r.chev && r.chev.box.width === 0 && r.chev.opacity === '0' && (!r.state || r.state.text === ''),
          `${tag}: ${r ? r.tool : 'a call'}'s row has no state words and its arrow has no width and is not drawn`, r && { chev: r.chev, state: r.state });
      }
      check(!!read && !!read.dir && near(read.dir.right, read.content.right - 4), `${tag}: the Read's folder runs to the row's end, 4px short of it as the panel's`, read && { dir: read.dir, content: read.content });
      check(!!edit && !!edit.caret && /^\+1 −1$/.test(edit.state.text) && near(edit.caret.width, 12) && near(edit.caret.left - edit.state.box.right, 3),
        `${tag}: the Edit's caret is drawn 3px after its counts`, edit && { state: edit.state, caret: edit.caret, chev: edit.chev });

      /* Under the pointer the Read's arrow shows; the window's picture does not follow the pointer inside the page, so this
         is read from the page. */
      const readHead = c.f.locator('#log .tool.tl > .tool-head').filter({ has: c.f.locator('.tool-name', { hasText: /^Read$/ }) }).first();
      await readHead.hover({ position: { x: 10, y: 8 } });
      await sleep(400);
      const hovered = await c.f.evaluate(() => { const h = [...document.querySelectorAll('#log .tool.tl > .tool-head')].find((x) => x.querySelector('.tool-name').textContent === 'Read'); return { over: h.matches(':hover'), opacity: getComputedStyle(h.querySelector('.chev'), '::before').opacity }; });
      check(hovered.over && hovered.opacity === '1', `${tag}: pointed at, the Read's row shows its arrow`, hovered);
      await away();

      const opts = { features: ['claude-row-column'], part: common.EDITOR,
        expect: `A Claude Code conversation in a ${tag} theme, its page about ${WIDTH} pixels wide on the left, an empty group on the right. Your message's box, the dots and line down the left, the rows and the reply all start the same small distance from the page's left edge, the message box at the bottom as far in from both edges. In the log: a thinking row "Thinking" or "Thought for …" with a small arrow after its words; "Read report.py" with report.py in the link colour and a little heavier than "Read", then "src" in small grey words; "Bash List the source folder" with "List the source folder" a little heavier than "Bash", its box under it holding "$ ls src" and "report.py"; "Edit report.py src" with "+1 -1" at the right and a small arrow just after the counts, its change under it; then the reply "${ROW.done}". No arrow at the right end of the Read's or the Bash's row.` };
      if (which === DARK) await shot('claude-row-look-01-dark', opts);
      else await shot('claude-row-look-02-light', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readColumn };
