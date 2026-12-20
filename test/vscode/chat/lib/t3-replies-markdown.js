// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's replies on its chat page, on the stand-in claude program (lib/t3-replies-common.js), as
 * the Claude Code panel draws them. A reply with a paragraph and a wide table, a heading and a narrow table, then a
 * Mermaid block: each table is in a box with a rounded edge and a fill, no wider than the reply and as wide as its table
 * when that fits, the table scrolling sideways inside a group a screen reader calls Table while the box stays where it
 * is; the box starts 0.6em under the paragraph and 0.45em under the heading, the line above it keeping no room of its
 * own. The Mermaid block is drawn as its flowchart, with Show source, which shows the code and turns into Show diagram,
 * and Open diagram in editor, which opens a tab named Flowchart. A second, short reply: the first reply's Copy and
 * Bookmark go out of sight but come back while the pointer is on it, the last one's stay; its Copy button is named Copy
 * response (Copy response to clipboard for a screen reader), puts the reply's words on the clipboard, and shows a tick
 * for two seconds, its name kept, while a screen reader hears Copied to clipboard.
 */
const common = require('./t3-replies-common');
const { REPLY, SHORT, WIDE_ROWS } = require('../helper/stand-in-turns/t3-replies-markdown');

const LAST_LINE = 'That is the week.';

/* Each table of the page's last reply: its box, the table and what is above it, in pixels. `hair` is what a 1px solid
   line computes to on this page: Chromium draws a line of less than a device pixel as one device pixel and a wider one
   as whole device pixels, so in a window zoomed out, as on a macOS runner, a 1px border computes to more than 1px. */
function readTables() {
  const reply = [...document.querySelectorAll('#log .msg.reply')].pop();
  const md = reply ? reply.querySelector('.md') : null;
  if (!md) return null;
  const width = md.getBoundingClientRect().width;
  const probe = document.createElement('div');
  probe.style.cssText = 'position: absolute; visibility: hidden; border-top: 1px solid';
  md.appendChild(probe);
  const hair = getComputedStyle(probe).borderTopWidth;
  probe.remove();
  return [...md.querySelectorAll('.md-table')].map((box) => {
    const scroll = box.querySelector(':scope > .table-scroll');
    const table = scroll ? scroll.querySelector(':scope > table') : null;
    const above = box.previousElementSibling;
    const cs = getComputedStyle(box);
    const b = box.getBoundingClientRect();
    const t = table ? getComputedStyle(table) : null;
    return { boxed: box.classList.contains('boxed'), role: scroll ? scroll.getAttribute('role') : '', label: scroll ? scroll.getAttribute('aria-label') : '',
      radius: cs.borderTopLeftRadius, border: `${cs.borderTopWidth} ${cs.borderTopStyle}`, hair, fill: cs.backgroundColor,
      tableBorder: t ? t.borderTopStyle : '', tableFill: t ? t.backgroundColor : '',
      left: b.left, top: b.top, width: b.width, tableWidth: table ? table.getBoundingClientRect().width : 0, replyWidth: width,
      scrollWidth: scroll ? scroll.scrollWidth : 0, clientWidth: scroll ? scroll.clientWidth : 0, scrollLeft: scroll ? scroll.scrollLeft : 0,
      above: above ? above.tagName : '', gap: above ? b.top - above.getBoundingClientRect().bottom : null,
      marginTop: parseFloat(cs.marginTop), fontSize: parseFloat(cs.fontSize), aboveMargin: above ? parseFloat(getComputedStyle(above).marginBottom) : null };
  });
}

/* The Mermaid block of the page's last reply with a diagram: what it shows and its tools. */
function readDiagram() {
  const box = [...document.querySelectorAll('#log .msg.reply .code[data-diagram]')].pop();
  if (!box) return null;
  const img = box.querySelector('img.diagram-img');
  const pre = box.querySelector('pre');
  const toggle = box.querySelector('.diagram-toggle');
  const open = box.querySelector('.diagram-open');
  return { shows: box.dataset.diagram, img: img ? { alt: img.alt, loaded: img.complete && img.naturalWidth > 0, width: img.getBoundingClientRect().width } : null,
    code: pre && pre.getClientRects().length ? pre.textContent : '', toggle: toggle ? toggle.textContent : '', open: open ? open.getAttribute('aria-label') : '',
    opens: open ? open.getAttribute('aria-disabled') !== 'true' : false, copy: !!box.querySelector('.copy, .code-copy, button[title*="Copy"]'),
    note: (box.querySelector('.diagram-note:not([hidden])') || {}).textContent || '' };
}

/* The Copy and Bookmark buttons of each reply: how visible they are and the Copy button's names and icon. */
function readCopies() {
  return [...document.querySelectorAll('#log .msg.reply')].filter((r) => r.querySelector(':scope > .reply-acts')).map((r) => {
    const copy = r.querySelector(':scope > .reply-acts > .reply-copy');
    const mark = r.querySelector(':scope > .reply-acts > .reply-mark');
    return { text: (r.querySelector('.md') || r).textContent.trim().slice(0, 80), copyShown: copy ? Number(getComputedStyle(copy).opacity) : -1,
      markShown: mark ? Number(getComputedStyle(mark).opacity) : -1, title: copy ? copy.getAttribute('data-tip') ?? copy.title : '', name: copy ? copy.getAttribute('aria-label') : '',
      icon: copy && copy.querySelector('.codicon') ? [...copy.querySelector('.codicon').classList].find((c) => c.startsWith('codicon-') && c !== 'codicon') : '',
      copied: !!copy && copy.classList.contains('copied') };
  });
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep } = t;
  const c = await common.open(t, 'markdown');
  if (!c) return;
  try {
    // M1. A reply with two tables and a Mermaid block.
    await c.send('[turn:t3-replies-markdown] tables');
    const ended = await c.ended(LAST_LINE);
    if (!check(!!ended, "the message plays the stand-in's turn, and its reply is drawn once the turn ends", await c.state().catch(() => null))) return;

    // M2. Each table in its box, sized and spaced as on the Claude Code panel.
    const tables = await c.f.evaluate(readTables);
    const [wide, narrow] = tables || [];
    check(!!tables && tables.length === 2 && tables.every((x) => x.boxed && x.role === 'group' && x.label === 'Table'),
      'each table of the reply is in a box, the table in a group a screen reader calls Table', tables);
    check(!!wide && tables.every((x) => x.radius === '8px' && x.border === `${x.hair} solid` && x.fill !== 'rgba(0, 0, 0, 0)' && x.tableBorder !== 'solid'),
      'the box has the rounded edge, the line and the fill, and the table inside it none of its own', tables);
    check(!!wide && wide.scrollWidth > wide.clientWidth + 20 && wide.width <= wide.replyWidth + 0.5,
      'a table wider than the reply scrolls inside its box, and the box is no wider than the reply', wide);
    check(!!narrow && Math.abs(narrow.width - narrow.tableWidth - 2) <= 1 && narrow.width < narrow.replyWidth - 50,
      'a narrow table\'s box is as wide as the table, not as the reply', narrow);
    const near = (a, b) => typeof a === 'number' && Math.abs(a - b) <= 1;
    check(!!wide && wide.above === 'P' && near(wide.marginTop, 0.6 * wide.fontSize) && wide.aboveMargin === 0 && near(wide.gap, 0.6 * wide.fontSize),
      'a table box starts 0.6em under the paragraph before it, the paragraph keeping no room under it', wide);
    check(!!narrow && narrow.above === 'H2' && near(narrow.marginTop, 0.45 * narrow.fontSize) && narrow.aboveMargin === 0 && near(narrow.gap, 0.45 * narrow.fontSize),
      'and 0.45em under a heading, the heading keeping none', narrow);

    // M3. The Mermaid block drawn as its diagram.
    const drawn = await until(async () => { const d = await c.f.evaluate(readDiagram); return d && d.shows === 'picture' && d.img && d.img.loaded ? d : null; }, 30000);
    const diagram = drawn || await c.f.evaluate(readDiagram);
    check(!!drawn && drawn.img.alt === 'Flowchart' && drawn.toggle === 'Show source' && drawn.open === 'Open diagram in editor' && drawn.opens && !drawn.note,
      'the Mermaid block is drawn as its flowchart, with Show source and Open diagram in editor', diagram);
    await c.f.evaluate(() => { const r = [...document.querySelectorAll('#log .msg.reply')].pop(); if (r) r.scrollIntoView({ block: 'start' }); });
    await shot('t3-tables-diagram', { features: ['claude-reply-tables', 'claude-reply-mermaid'], part: common.EDITOR,
      expect: `A Claude Code chat tab with one reply. Under its first line "${REPLY.split('\n')[0]}" a table whose header row starts "Runner | Suite | Build", too wide for the reply: it sits in a box with rounded corners, a thin line round it and a slightly lighter or darker fill than the page, and its right part is cut off at the box's right edge, fading out there, a thin scroll bar along the box's foot. Under the heading "Totals by runner", a small two-column table (Runner, Builds; fast 24, slow 12) in a box of the same kind that is only as wide as the table. The gap between the first line and the first box, and between the heading and the second box, is small, under a line's height. Under it a flowchart picture of two boxes, "T3-START" above "T3-END" joined by an arrow, with "Show source" and an expand icon at its top right; then the line "${LAST_LINE}". No red error card.` });

    // M4. The wide table scrolls inside its box, which stays where it is.
    await c.f.evaluate(() => { const s = document.querySelector('#log .msg.reply .md-table.boxed > .table-scroll'); if (s) s.scrollLeft = 300; });
    const scrolled = await until(async () => { const x = await c.f.evaluate(readTables); return x && x[0] && x[0].scrollLeft > 0 ? x[0] : null; }, 5000);
    check(!!scrolled && !!wide && Math.abs(scrolled.left - wide.left) < 0.5 && Math.abs(scrolled.width - wide.width) < 0.5,
      'the wide table scrolls sideways inside its box, and the box does not move', { before: wide, after: scrolled });
    await c.f.evaluate(() => { const s = document.querySelector('#log .msg.reply .md-table.boxed > .table-scroll'); if (s) s.scrollLeft = 0; });

    // M5. Show source and Show diagram.
    await c.f.click('#log .msg.reply .code[data-diagram] .diagram-toggle');
    const source = await until(async () => { const d = await c.f.evaluate(readDiagram); return d && d.shows === 'source' && d.code.includes('T3-START') ? d : null; }, 5000);
    check(!!source && source.toggle === 'Show diagram', 'Show source shows the Mermaid code in place of the picture, and the button says Show diagram', source || await c.f.evaluate(readDiagram));
    await c.f.click('#log .msg.reply .code[data-diagram] .diagram-toggle');
    const back = await until(async () => { const d = await c.f.evaluate(readDiagram); return d && d.shows === 'picture' && d.img ? d : null; }, 5000);
    check(!!back && back.toggle === 'Show source', 'Show diagram brings the picture back', back || await c.f.evaluate(readDiagram));

    // M6. Open diagram in editor opens a tab named Flowchart.
    const labels = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);');
    const before = (await labels()) || [];
    await c.f.click('#log .msg.reply .code[data-diagram] .diagram-open');
    const opened = await until(async () => { const now = (await labels()) || []; return now.filter((l) => l === 'Flowchart').length > before.filter((l) => l === 'Flowchart').length ? now : null; }, 15000);
    check(!!opened, 'Open diagram in editor opens the diagram in a tab named Flowchart', { before, after: await labels() });
    if (opened) {
      await call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.label === "Flowchart"); await vscode.window.tabGroups.close(t); return true;').catch(() => false);
      await c.again();
    }

    // M7. A second reply; the first one's buttons go out of sight but for the pointer, the last one's stay.
    await c.send('[turn:t3-replies-markdown] short');
    const second = await c.ended(SHORT.slice(0, 30));
    if (!check(!!second, 'a second message gets its short reply', await c.state().catch(() => null))) return;
    await c.f.hover('#log .msg.user >> nth=-1').catch(() => {});
    const resting = await until(async () => { const x = await c.f.evaluate(readCopies); return x && x.length === 2 && x[0].copyShown === 0 && x[1].copyShown === 1 ? x : null; }, 5000);
    check(!!resting && resting[0].markShown === 0 && resting[1].markShown === 1,
      'under the earlier reply Copy and Bookmark are out of sight, under the last one they show', resting || await c.f.evaluate(readCopies));
    await c.f.hover('#log .msg.reply >> nth=0');
    const pointed = await until(async () => { const x = await c.f.evaluate(readCopies); return x && x[0] && x[0].copyShown === 1 ? x : null; }, 5000);
    check(!!pointed && pointed[0].markShown === 1, "with the pointer on the earlier reply its buttons show", pointed || await c.f.evaluate(readCopies));

    // M8. Copy response: its names, the clipboard, the tick for two seconds.
    const copies = await c.f.evaluate(readCopies);
    const last = copies && copies[1];
    check(!!last && last.title === 'Copy response' && last.name === 'Copy response to clipboard' && last.icon === 'codicon-copy',
      'the Copy button under a reply is named Copy response, Copy response to clipboard for a screen reader, with the copy icon', last);
    await call('await vscode.env.clipboard.writeText("t3-replies: nothing copied yet"); return true;');
    await c.f.evaluate(() => {
      const b = [...document.querySelectorAll('#log .msg.reply > .reply-acts > .reply-copy')].pop();
      const seen = { clicked: 0, back: 0 };
      window.__t3Copy = seen;
      b.addEventListener('click', () => { seen.clicked = performance.now(); }, { capture: true, once: true });
      new MutationObserver((_, mo) => { if (seen.clicked && !b.classList.contains('copied')) { seen.back = performance.now(); mo.disconnect(); } })
        .observe(b, { attributes: true, attributeFilter: ['class'] });
    });
    await c.f.click('#log .msg.reply >> nth=-1 >> .reply-acts > .reply-copy');
    const ticked = await c.f.evaluate(readCopies);
    const now = ticked && ticked[1];
    check(!!now && now.copied && now.icon === 'codicon-check' && now.title === 'Copy response' && now.name === 'Copy response to clipboard',
      'a click shows a tick in its place, the button keeping its names', now);
    await shot('t3-copy-copied', { features: ['claude-reply-copy'], part: common.EDITOR, settle: 50,
      expect: `The same chat tab after a second message: the long reply with its tables and diagram, the message "[turn:t3-replies-markdown] short", and the reply "${SHORT}". Under that last reply two small grey buttons, the first a tick (it was just clicked to copy) and the second a bookmark. Under the earlier, long reply no such buttons show. No red error card.` });
    /* The page clears its live region and puts the words in 50ms later (sayToReader in chat/media/chat.js). */
    const sayNow = () => c.f.evaluate(() => { const s = document.querySelector('.live-say'); return s ? s.textContent : ''; });
    const said = await until(async () => ((await sayNow()) === 'Copied to clipboard' ? 'Copied to clipboard' : null), 5000, 25) || await sayNow();
    check(said === 'Copied to clipboard', 'a screen reader hears Copied to clipboard', said);
    const clip = await until(async () => { const x = await call('return vscode.env.clipboard.readText();'); return x === SHORT ? x : null; }, 5000);
    check(clip === SHORT, "the clipboard holds the reply's words", await call('return vscode.env.clipboard.readText();').catch((e) => String(e)));
    const timed = await until(() => c.f.evaluate(() => (window.__t3Copy && window.__t3Copy.back ? window.__t3Copy.back - window.__t3Copy.clicked : null)), 6000, 100);
    const after = await c.f.evaluate(readCopies);
    check(typeof timed === 'number' && timed >= 1900 && timed <= 2600 && !!after && after[1].icon === 'codicon-copy' && !after[1].copied,
      'after two seconds the tick turns back into the copy icon', { ms: timed, after: after && after[1] });

    common.drewCleanly(check, await c.state(), 'the replies with tables, a diagram and the copy buttons');
    void sleep; void page; void WIDE_ROWS;
  } finally {
    await c.close();
    await sleep(300);
  }
}

module.exports = { run, readTables, readDiagram, readCopies };
