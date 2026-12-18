// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The hover of the file a Read's, an Edit's and a Write's row names on a Claude Code page, for test/vscode/chat/run.js,
 * on the stand-in claude program (helper/stand-in-turns/claude-file-name-tip.js), as the Claude Code panel gives it
 * (chat/media/claude-file-name-link.js tipOf, chat.js paintToolFile), in Dark 2026 and Light 2026:
 *   a file in a folder of the conversation's folder, its top, and one outside it
 *                        the name a link with an empty title, so that no hover shows on it, and no hover on the
 *                        row's head either (a Read's row is a line that opens nothing, chat/media/claude-read-row.js;
 *                        an Edit's and a Write's head has none, as the panel's); the rest of the path in the grey folder
 *                        after the name, its hover that folder: relative inside the conversation's folder, from the root
 *                        outside it, none at its top; what a screen reader hears of the row has the name and the folder
 *   Claude's plan file   written and edited: the row's words "plan", a link whose hover is the plan file's whole path,
 *                        with no folder after it
 * The channel setting and the theme are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { TIPS } = require('../helper/stand-in-turns/claude-file-name-tip');
const { samePath, opensPath, heardWords } = require('./file-path-match');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-file-name-tip] Look at the notes, change them and plan the rest.';
const THEMES = Object.freeze([['dark', 'Dark 2026', 'vscode-dark'], ['light', 'Light 2026', 'vscode-light']]);
const PLAN_FILE = /[\\/]\.claude[\\/]plans[\\/]tidy-the-notes\.md$/;

/* In the page: each call row's tool, words, whether they are a link, the path a click opens, whether the words carry a
   title and what it is, the hover shown over them (the title of the nearest element from the words out that has one,
   as the browser picks it; null for none; `plain` whether the words hold no element of their own that could have
   another), the folder after them and its hover, the row's own title, and the page's theme. */
function readRows() {
  const rows = [...document.querySelectorAll('#log .tool[data-tool]')].map((r) => {
    const head = r.querySelector('.tool-head');
    const s = head && head.querySelector('.tool-summary');
    const d = head && head.querySelector('.tool-dir');
    if (!s) return null;
    const tipped = s.closest('[title]');
    return {
      tool: r.dataset.tool, words: s.textContent, linked: s.classList.contains('file-link'), path: s.dataset.path || '',
      titled: s.hasAttribute('title'), title: s.getAttribute('title'), plain: !s.querySelector('[title]'),
      hover: tipped ? tipped.getAttribute('title') : null,
      folder: d && !d.hidden ? { words: d.textContent, title: d.getAttribute('title'), whole: d.hasAttribute('data-whole') } : null,
      rowTitle: head.getAttribute('title') || '',
      plan: s.hasAttribute('data-plan-link') ? { role: s.getAttribute('role'), tab: s.getAttribute('tabindex'), line: getComputedStyle(s).textDecorationLine,
        style: getComputedStyle(s).textDecorationStyle, offset: getComputedStyle(s).textUnderlineOffset, size: parseFloat(getComputedStyle(s).fontSize) } : null,
    };
  }).filter(Boolean);
  return { rows, theme: document.body.className, status: document.body.dataset.status || '' };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-file-name-tip.jsonl');
  const inFolder = {
    read: path.join(folder, TIPS.read), made: path.join(folder, TIPS.made), top: path.join(folder, TIPS.top),
  };
  let id = '';
  try {
    await k.standIn('Stand-in names file tips', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-file-name-tip]'))), 'the message goes to the stand-in program', sentIn(log));
    /* The turn ended with its seven rows drawn. */
    const all = await until(async () => { const x = await f.evaluate(readRows); return x.status === 'idle' && x.rows.length >= 7 ? x : null; }, 30000, 200);
    if (!check(!!all, 'the turn reads, edits, writes and plans in seven calls, then ends', all || await f.evaluate(() => document.body.innerText.slice(-400)))) return;

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      const x = await until(async () => { const y = await f.evaluate(readRows); return y.theme.split(/\s+/).includes(kind) ? y : null; }, 15000, 200);
      if (!check(!!x, `the page takes ${idOf}`, idOf)) continue;
      const row = (tool, p) => x.rows.find((r) => r.tool === tool && samePath(r.path, p));
      const outside = x.rows.find((r) => r.tool === 'Read' && r.words === path.basename(TIPS.outside));

      // FT1. A Read, an Edit and a Write of a file in a folder: no hover on the name, the folder after it with its own.
      for (const [tool, p, label] of [['Read', inFolder.read, 'a Read'], ['Edit', inFolder.read, 'an Edit'], ['Write', inFolder.made, 'a Write']]) {
        const r = row(tool, p);
        check(!!r && r.linked && r.words === path.basename(p) && r.titled && r.title === '' && r.plain && r.hover === '',
          `(${name}) ${label} of ${path.relative(folder, p)}: ${path.basename(p)} is a link with an empty title, so no hover shows on it`, r);
        /* No hover on the row's head: a Read's row is a line that opens nothing, an Edit's and a Write's head has none, as
           the panel's. */
        check(!!r && r.rowTitle === '' && r.hover === '', `(${name}) nor any on the row's head, which has none, as the panel's`, r);
        check(!!r && !!r.folder && r.folder.words === 'tips' && r.folder.title === 'tips' && !r.folder.whole,
          `(${name}) the rest of its path, "tips", is the grey folder after the name, its hover the same`, r && r.folder);
      }
      // FT2. A file at the folder's top: no folder; one outside: its folder from the root.
      const top = row('Read', inFolder.top);
      check(!!top && top.linked && top.title === '' && top.hover === '' && !top.folder, `(${name}) a Read of ${TIPS.top} at the folder's top: no hover and no folder`, top);
      check(!!outside && outside.linked && outside.title === '' && outside.hover === '' && !!outside.folder && outside.folder.whole
        && outside.folder.words === path.dirname(outside.path) && outside.folder.title === path.dirname(outside.path) && path.isAbsolute(outside.folder.words),
      `(${name}) a Read of a file outside the folder: no hover on the name, its folder written from the root after it`, outside);

      // FT3. The plan file, written and edited: "plan", whose hover is the plan file's path, and no folder.
      for (const tool of ['Write', 'Edit']) {
        const r = x.rows.find((y) => y.tool === tool && PLAN_FILE.test(y.path));
        check(!!r && r.words === 'plan' && r.linked && r.title === r.path && r.hover === r.path && path.isAbsolute(r.path) && !r.folder,
          `(${name}) ${tool === 'Write' ? 'a Write' : 'an Edit'} of the plan file: "plan", its hover the plan file's whole path, no folder`, r);
        // FT3b. As the panel's: a link of its own in the tab order, underlined with dots at rest, the dots clear of the
        //       words by at least a pixel and at most a third of their size.
        check(!!r && !!r.plan && r.plan.role === 'link' && r.plan.tab === '0' && r.plan.line === 'underline' && r.plan.style === 'dotted'
          && parseFloat(r.plan.offset) >= 1 && parseFloat(r.plan.offset) <= r.plan.size / 3,
          `(${name}) ${tool === 'Write' ? 'a Write' : 'an Edit'} of the plan file: "plan" is a link of its own in the tab order, dotted a little under its words at rest`, r && r.plan);
      }
      // FT3c. The keys reach "plan" on its own, from the element before it that Tab reaches (its row's head is none where
      //       the row's count is its button, as the panel's), and show its tip, the plan file's path, as the panel shows a
      //       tip the keys reach; a key on it does not open or shut its row.
      if (name === 'dark') {
        const at = await f.evaluate(() => { const s = [...document.querySelectorAll('#log .tool[data-tool="Edit"] .tool-summary[data-plan-link]')].pop(); if (!s) return null;
          const before = [...document.querySelectorAll('a[href], button, input, textarea, select, summary, [tabindex]')]
            .filter((e) => e.tabIndex >= 0 && !e.disabled && e.getClientRects().length > 0 && e !== s && !s.contains(e) && (e.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING)).pop();
          if (!before) return null;
          before.focus();
          return { open: s.closest('.tool').classList.contains('open'), path: s.getAttribute('title'), from: document.activeElement === before ? before.className : null }; });
        await page.keyboard.press('Tab');
        const tip = await until(() => f.evaluate(() => { const a = document.activeElement; const b = document.querySelector('.plan-link-tip');
          const tb = b && b.getBoundingClientRect();
          return a && a.hasAttribute('data-plan-link') && b && !b.hidden && b.textContent ? { words: b.textContent, focusVisible: a.matches(':focus-visible'),
            outline: getComputedStyle(a).outlineStyle, line: getComputedStyle(a).textDecorationStyle, gap: tb.top - a.getBoundingClientRect().bottom,
            above: a.getBoundingClientRect().top - tb.bottom, size: parseFloat(getComputedStyle(a).fontSize),
            inPage: tb.left >= 0 && tb.top >= 0 && tb.right <= innerWidth && tb.bottom <= innerHeight,
            cut: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1 } : null; }), 5000, 100);
        /* The tip under or over the name, clear of it by no more than the name's size, inside the page and whole. */
        const near = (d) => d >= 0 && d <= tip.size;
        check(!!at && !!tip && tip.words === at.path && tip.focusVisible && tip.outline === 'solid' && tip.line === 'solid' && (near(tip.gap) || near(tip.above))
          && tip.inPage && !tip.cut,
          'Tab from the element before it puts the focus on "plan" alone, with the ring and a plain underline, and its tip, the plan file\'s path, shows whole just under or over it inside the page', { at, tip });
        await page.keyboard.press(' ');
        const still = await f.evaluate(() => { const s = [...document.querySelectorAll('#log .tool[data-tool="Edit"] .tool-summary[data-plan-link]')].pop(); const b = document.querySelector('.plan-link-tip');
          return { open: s.closest('.tool').classList.contains('open'), tipHidden: !b || b.hidden }; });
        check(!!at && still.open === at.open && still.tipHidden, 'a key on "plan" leaves its row as it was and puts the tip away', { at, still });
        await f.evaluate(() => document.activeElement && document.activeElement.blur());
      }

      if (name === 'dark') {
        // FT4. What a screen reader hears of a row: the name and the folder, which hold the whole path.
        const heads = f.locator('#log .tool[data-tool="Read"] .tool-head');
        if (typeof heads.ariaSnapshot !== 'function') console.log('  note  this Playwright has no ariaSnapshot; the accessibility tree is not read');
        else {
          const trees = [];
          for (let i = 0; i < await heads.count(); i++) trees.push(await heads.nth(i).ariaSnapshot({ timeout: 5000 }).catch((e) => `(${e.message})`));
          check(trees.some((s) => heardWords(s).includes(`Read ${path.basename(TIPS.read)} tips`)), `a screen reader hears "Read ${path.basename(TIPS.read)} tips" for the first Read`, trees);
          check(trees.some((s) => outside && heardWords(s).includes(`${outside.words} ${outside.folder && outside.folder.words}`)), 'and the name and the whole folder for the Read outside the folder', trees);
          check(trees.every((s) => !opensPath(s)), 'with no "Open <path>" in any of them', trees);
        }
      }
      await f.locator('#log .tool[data-tool="Read"] .tool-head .tool-summary', { hasText: path.basename(TIPS.read) }).first().hover();
      const look = { features: ['claude-file-name-tip'], part: EDITOR,
        expect: `A Claude Code chat tab in ${idOf}: the rows "Read notes.txt tips", "Edit notes.txt tips" with its change, "Write new-notes.txt tips", "Read tips-top.txt", "Read outside.txt" followed by its whole folder in grey, "Write plan" and "Edit plan"; each file name and "plan" in the colour of links, "notes.txt" on the first row underlined under the pointer. Not: a tooltip "Open ..." or "Show the input and result" by the pointer, nor a folder after "plan".` };
      if (name === 'dark') await shot('claude-file-name-tip-01-rows-dark', look);
      else await shot('claude-file-name-tip-02-rows-light', look);
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readRows };
