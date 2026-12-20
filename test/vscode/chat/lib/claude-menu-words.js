// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words and marks of a Claude Code conversation's menus, as in the Claude Code panel's new look, in the window for
 * test/vscode/chat/run.js on the stand-in claude program (helper/claude-stand-in.js) with the profile
 * claude-menu-words, in Dark Modern and Light Modern. Lengths within half a pixel, checked for a clean layout rather
 * than for the panel's pixels: nothing cut or over something else, parts that line up lined up, like room alike, sizes
 * in a wide range of the words' size; each colour compared with the theme's variables it is worked out from, both
 * resolved in the page; the panel's own drawings (the raised hand, the check) compared as drawn.
 *
 *   "/" button   its tooltip Show command menu (/)
 *   "/reset"     the program's /clear alone, under Slash commands, written "/clear (reset)" in the program's words
 *   "/clear"     the program's /clear first, then Clear session under Session
 *   "/review"    the program's shorter words for its menu (menuDescription) beside the command
 *   "/term"      Open Claude in Terminal with a square prompt at the row's right end, at its padding
 *   the box      "/review keep it short": /review marked as a picked file is, on 13% of the link colour spread to the
 *                left and the right alike only, with rounded corners
 *   ArrowDown    the lit row's words in the quiet ink mixed toward the strong ink, as the panel lights them
 *   scrolled     the list faded at an end it can still scroll past: at its foot when it is at the top, at its top
 *                when it is at the end
 *   /help        the Slash commands dialog: /review in the program's shorter words; the filter's magnifier inside the
 *                field before its words; each line beside its name on its baseline, or under it at the name's left
 *                edge; a command's row as much room over its words as under them and some at its sides, the rows
 *                clear of one another, the name on evenly spaced lines and clear of its line
 *   Effort       the row's tooltip Set how hard the model tries, none on its label; the slider's tooltip drawn by the
 *                page under it once the pointer rests on it, gone once the pointer leaves
 *   mode menu    its head as much room over "Mode" and the keys as under them, on one baseline, "Mode" on an evenly
 *                spaced line, the keys in a type no larger than the chat font, only outlined, holding their words, with
 *                rounded corners, "to switch" at weight 400; each row as far in from the menu's sides, with rounded
 *                corners, its words after its icon, the line of the mode in use running on under its check to the
 *                row's padding, the check the drawn one of the model menu; Manual's icon the panel's raised hand, drawn
 *                on 20 units seen through 16
 *   rail         the rail at the page's right edge over the bar that holds the menus, as the panel's lists go under its
 *                navigation
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* In the page: the lit row of the open list, the colour of its words, and the colour the page works it out from. */
function readLit() {
  const menu = document.getElementById('menu');
  const row = menu && menu.querySelector('.menu-item.active');
  if (!row) return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1; canvas.height = 1;
  const cx = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0, 0, 0, 0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].join(','); };
  const probe = (value) => { const p = document.createElement('div'); p.style.color = value; row.append(p); const c = getComputedStyle(p).color; p.remove(); return rgba(c); };
  const d = row.querySelector(':scope > .menu-desc');
  return { name: (row.querySelector('.menu-name') || {}).textContent || '', words: d ? d.textContent : '', color: d ? rgba(getComputedStyle(d).color) : null,
    expect: probe('color-mix(in oklab, var(--cc-quiet) 80%, var(--cc-menu-strong))'), quiet: probe('var(--cc-menu-quiet)') };
}

/* In the page: the open list's fades at its two ends (their strength and height), and where it is scrolled to;
   `to` 'end' scrolls it to its end first, 'top' to its top. */
function readFades(to) {
  const menu = document.getElementById('menu');
  if (!menu || menu.hidden) return null;
  if (to === 'end') menu.scrollTop = menu.scrollHeight;
  if (to === 'top') menu.scrollTop = 0;
  const end = (which) => { const cs = getComputedStyle(menu, which); return { opacity: cs.opacity, height: parseFloat(cs.height), mask: cs.maskImage || cs.webkitMaskImage || '' }; };
  return { scrolls: menu.scrollHeight > menu.clientHeight + 1, top: menu.scrollTop, max: menu.scrollHeight - menu.clientHeight, before: end('::before'), after: end('::after'),
    font: parseFloat(getComputedStyle(menu).fontSize) };
}

/* In the page: the box's mark on the command at the start of its text, and the colour it is worked out from. */
function readCommandMark() {
  const m = document.querySelector('.input-marks .mention.command-mark');
  if (!m) return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1; canvas.height = 1;
  const cx = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0, 0, 0, 0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].join(','); };
  const p = document.createElement('span');
  p.style.backgroundColor = 'color-mix(in srgb, var(--vscode-textLink-foreground, var(--vscode-focusBorder)) 13%, transparent)';
  m.parentNode.append(p);
  const want = rgba(getComputedStyle(p).backgroundColor);
  p.remove();
  const cs = getComputedStyle(m);
  return { text: m.textContent, bg: rgba(cs.backgroundColor), want, radius: cs.borderTopLeftRadius, shadow: cs.boxShadow, h: m.getBoundingClientRect().height };
}

/* In the page: the terminal row's prompt and where it sits in its row. */
function readPrompt() {
  const row = [...document.querySelectorAll('#menu .menu-item.panel')].find((r) => /Open Claude in Terminal/.test(r.textContent));
  const svg = row && row.querySelector(':scope > svg.menu-prompt-icon');
  if (!svg) return { row: !!row, svg: false };
  const r = row.getBoundingClientRect(), s = svg.getBoundingClientRect();
  return { row: true, svg: true, width: s.width, height: s.height, right: r.right - s.right, padRight: parseFloat(getComputedStyle(row).paddingRight), font: parseFloat(getComputedStyle(row).fontSize),
    stroke: getComputedStyle(svg).strokeWidth, path: (svg.querySelector('path') || {}).getAttribute ? svg.querySelector('path').getAttribute('d') : '' };
}

/* In the page: the Slash commands dialog's list width in its own em, and the /review row's name and line. */
function readDialog() {
  const box = document.querySelector('.cl-slash-box');
  const content = box && box.querySelector('.cl-dialog-content');
  if (!content) return null;
  const row = [...content.querySelectorAll('.cl-skill-words')].find((w) => (w.querySelector('.cl-skill-name') || {}).textContent === '/review');
  if (!row) return { open: true, row: false };
  const field = box.querySelector(':scope > .cl-search-field');
  const filter = field && field.querySelector(':scope > .cl-search');
  const sign = field && getComputedStyle(field, '::before');
  const glass = field && filter ? { width: parseFloat(sign.width), height: parseFloat(sign.height), mask: (sign.maskImage || sign.webkitMaskImage || '') !== 'none',
    left: parseFloat(sign.left), pad: getComputedStyle(filter).paddingLeft } : null;
  const n = row.querySelector('.cl-skill-name').getBoundingClientRect(), d = row.querySelector('.cl-skill-desc'), db = d.getBoundingClientRect(), wb = row.getBoundingClientRect();
  if (glass) glass.font = parseFloat(getComputedStyle(filter).fontSize);
  return { open: true, row: true, glass, words: d.textContent, wide: content.clientWidth / parseFloat(getComputedStyle(content).fontSize),
    em: parseFloat(getComputedStyle(row).fontSize), gap: parseFloat(getComputedStyle(row).columnGap), pad: parseFloat(getComputedStyle(row).paddingLeft),
    from: db.left - wb.left, under: db.top >= n.bottom - 0.5, level: Math.abs(n.top - db.top),
    rowH: wb.height, padY: [getComputedStyle(row).paddingTop, getComputedStyle(row).paddingBottom], padX: getComputedStyle(row).paddingRight,
    listGap: getComputedStyle(row.closest('.cl-skill-list')).rowGap, nameLine: getComputedStyle(row.querySelector('.cl-skill-name')).lineHeight,
    nameEnd: getComputedStyle(row.querySelector('.cl-skill-name')).paddingRight, descLines: Math.round(db.height / parseFloat(getComputedStyle(d).lineHeight)),
    /* The height of the first command's row whose words fit on one line, with no source under them; the panel's rows of
       that kind have this height. */
    plainH: (() => {
      const plain = [...content.querySelectorAll('.cl-skill-words.cl-option')].find((w) => {
        const x = w.querySelector('.cl-skill-desc');
        return x && !w.querySelector('.cl-skill-source') && x.textContent && Math.round(x.getBoundingClientRect().height / parseFloat(getComputedStyle(x).lineHeight)) === 1;
      });
      return plain ? plain.getBoundingClientRect().height : null;
    })(),
    rowParts: (() => {
      const plain = [...content.querySelectorAll('.cl-skill-words.cl-option')].find((w) => !w.querySelector('.cl-skill-source'));
      if (!plain) return null;
      const b = plain.getBoundingClientRect(), c = getComputedStyle(plain);
      return { name: (plain.querySelector('.cl-skill-name') || {}).textContent, rows: c.gridTemplateRows, border: [c.borderTopWidth, c.borderBottomWidth], minH: c.minHeight, lh: c.lineHeight,
        parts: [...plain.children].map((x) => { const r = x.getBoundingClientRect(), xc = getComputedStyle(x); return { cls: x.className, top: r.top - b.top, h: r.height, display: xc.display, lh: xc.lineHeight, font: xc.fontSize }; }) };
    })() };
}

/* In the page: the Effort row's tooltips, the slider's box and the page's tip for it. */
function readEffort() {
  const box = document.querySelector('#modelMenu > .model-effort-box');
  const slider = box && box.querySelector('[role="slider"]');
  const label = box && box.querySelector('.model-effort-label');
  /* The page's tip of anything with a title (claude-page-tip.js). */
  const tip = document.querySelector('.cc-page-tip:not([hidden])');
  const b = slider ? slider.getBoundingClientRect() : null;
  const t = tip ? tip.getBoundingClientRect() : null;
  return { open: !!box && !document.getElementById('modelMenu').hidden, rowTitle: box ? box.title : '', labelTitle: label ? label.title : null,
    vw: innerWidth, font: box ? parseFloat(getComputedStyle(box).fontSize) : 13,
    sliderTitle: slider ? slider.title : null, sliderTip: slider ? slider.dataset.tip || '' : '',
    slider: b && { left: b.left, right: b.right, top: b.top, bottom: b.bottom }, view: innerHeight, tip: t && { text: tip.textContent, left: t.left, right: t.right, top: t.top, width: t.width, height: t.height,
      radius: getComputedStyle(tip).borderTopLeftRadius, border: getComputedStyle(tip).borderTopWidth } };
}

/* In the page: the open mode menu's head and rows, and the stacking of the rail and the bar that holds the menus. */
function readMode() {
  const md = document.querySelector('.mode-menu');
  if (!md || md.hidden) return null;
  const cs = (e) => getComputedStyle(e);
  const head = md.querySelector('.mode-menu-head'), title = md.querySelector('.mode-menu-title'), keys = md.querySelector('.mode-menu-keys');
  const kbd = md.querySelector('.mode-menu-keys kbd');
  const row = md.querySelector('.mode-row.current');
  if (!head || !title || !kbd || !row) return null;
  const m = md.getBoundingClientRect(), r = row.getBoundingClientRect(), k = kbd.getBoundingClientRect();
  const words = row.querySelector('.mode-row-words'), desc = row.querySelector('.menu-desc'), check = row.lastElementChild;
  const inner = m.left + parseFloat(cs(md).borderLeftWidth);
  return {
    chat: parseFloat(cs(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    headPad: [cs(head).paddingTop, cs(head).paddingBottom], align: cs(head).alignItems, titleLine: cs(title).lineHeight,
    kbd: { size: parseFloat(cs(kbd).fontSize), height: k.height, radius: cs(kbd).borderTopLeftRadius, bg: cs(kbd).backgroundColor, shadow: cs(kbd).boxShadow },
    switchWeight: cs(keys).fontWeight, keysText: keys.textContent,
    row: { left: r.left - inner, right: (m.right - parseFloat(cs(md).borderRightWidth)) - r.right, radius: cs(row).borderTopLeftRadius,
      words: words ? words.getBoundingClientRect().left - r.left : null, descRight: desc ? r.right - desc.getBoundingClientRect().right : null,
      padRight: parseFloat(cs(row).paddingRight), check: check ? check.getAttribute('class') : '', h: r.height,
      iconRight: row.firstElementChild ? row.firstElementChild.getBoundingClientRect().right - r.left : null,
      checkPath: check && check.querySelector('path') ? check.querySelector('path').getAttribute('d') : '', checkStroke: check ? check.getAttribute('stroke-width') : '' },
    menuHeight: m.height, menuWidth: m.width,
  };
}

/* In the page: whether the rail's first button is drawn over whatever opens in the bar under the log, tried with a
   layer laid over the whole page from inside the bar; the rail is shown for the measurement, then put back as it
   was. */
function readStack() {
  const rail = document.getElementById('rail'), bottom = document.getElementById('bottom');
  const btn = rail && rail.querySelector('.rail-btn');
  if (!bottom || !btn) return null;
  const was = rail.hidden;
  rail.hidden = false;
  const layer = document.createElement('div');
  layer.style.cssText = 'position: fixed; inset: 0; z-index: 2147483647; pointer-events: auto;';
  bottom.append(layer);
  const r = btn.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  layer.remove();
  rail.hidden = was;
  return { over: !!hit && rail.contains(hit), hit: hit ? `${hit.tagName.toLowerCase()}#${hit.id}` : '', z: getComputedStyle(rail).zIndex };
}

async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  PX = await SP.screenPx(page);
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-menu-words.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in menu words', 'claude-menu-words', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    // MW1. The "/" button's tooltip.
    check(await f.evaluate(() => document.getElementById('slashBtn').title) === 'Show command menu (/)', 'the "/" button\'s tooltip is the panel\'s, Show command menu (/)');

    // MW2. The program's /clear, found by its other names.
    const rowsOf = (m) => m.sections.flatMap((s) => s.rows.map((r) => `${s.title}: ${r.name}`));
    const reset = await k.menuFor(f, '/reset', (m) => m.open && rowsOf(m).some((r) => r.startsWith('Slash commands: /clear')));
    check(!!reset && rowsOf(reset)[0] === 'Slash commands: /clear (reset)' && !rowsOf(reset).some((r) => /Clear session/.test(r)),
      '"/reset" lists the program\'s /clear alone, under Slash commands, written /clear (reset)', reset && rowsOf(reset));
    const resetRow = reset && reset.sections[0] && reset.sections[0].rows[0];
    check(!!resetRow && resetRow.note === 'Start a new session with empty context; loops carry over, and the old one stays in /resume', 'in the program\'s words', resetRow);
    await shot('menu-words-01-reset', { features: ['claude-menu-words'], part: EDITOR,
      expect: 'The command menu over the message box with "/reset" typed: one section named Slash commands with one lit row, "/clear (reset)", and beside or under it "Start a new session with empty context; loops carry over, and the old one stays in /resume". No Session section and no Clear session row.' });
    const clear = await k.menuFor(f, '/clear', (m) => m.open && rowsOf(m).some((r) => /Clear session/.test(r)));
    const cr = clear ? rowsOf(clear) : [];
    check(cr[0] === 'Slash commands: /clear' && cr.indexOf('Session: Clear session') > 0, '"/clear" lists the program\'s /clear first, then Clear session under Session', cr);

    // MW3. The shorter description the program gives a command for the menu.
    const review = await k.menuFor(f, '/review', (m) => m.open && rowsOf(m).some((r) => r.endsWith('/review')));
    const rv = review && review.sections.flatMap((s) => s.rows).find((r) => r.name === '/review');
    check(!!rv && rv.note === 'Review a pull request', 'the command menu shows the program\'s shorter words for /review', rv);

    // MW4. Open Claude in Terminal's prompt.
    const term = await k.menuFor(f, '/term', (m) => m.open && rowsOf(m).some((r) => /Open Claude in Terminal/.test(r)));
    if (check(!!term, '"/term" lists Open Claude in Terminal', term)) {
      const p = await f.evaluate(readPrompt);
      /* Square, 0.9 to 1.6 times the row's words' size, at the row's padding, drawn in lines a thirteenth to a sixth
         of that size thick. */
      check(p.svg && near(p.width, p.height) && p.width >= p.font * 0.9 && p.width <= p.font * 1.6 && near(p.right, p.padRight)
        && parseFloat(p.stroke) >= p.font / 13 - 0.05 && parseFloat(p.stroke) <= p.font / 6,
        'the row ends with a square prompt at its right, at its padding, drawn in thin strokes', p);
    }

    // MW4b. The command at the start of the box's text, marked.
    await f.fill('#input', '/review keep it short');
    const mark = await until(() => f.evaluate(readCommandMark), 10000, 200);
    /* Two shadows of the fill with no blur, one to the left and one to the right by the same amount, none up or down. */
    const sides = mark ? [...mark.shadow.matchAll(/(-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px/g)].map((x) => x.slice(1, 4).map(Number)) : [];
    const sideways = sides.length === 2 && sides.every(([x, y, b]) => y === 0 && b === 0 && x !== 0) && sides[0][0] === -sides[1][0];
    check(!!mark && mark.text === '/review' && mark.bg === mark.want && parseFloat(mark.radius) > 0 && parseFloat(mark.radius) < mark.h / 2 && sideways,
      'the box marks /review as a picked file is marked: 13% of the link colour, spread to the left and the right alike only, with rounded corners', { mark, sides });
    await shot('menu-words-06-command-mark', { features: ['claude-menu-words'], part: EDITOR,
      expect: 'The message box holding "/review keep it short": "/review" on a faint blue rounded patch a little wider than the word at either side but not above or below it; "keep it short" plain. No menu open, or the command menu for those words.' });
    await f.fill('#input', '');

    const litShot = { dark: (o) => shot('menu-words-02-lit-dark', o), light: (o) => shot('menu-words-03-lit-light', o) };
    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      // MW5. The lit row's words.
      const listed = await k.menuFor(f, '/', (m) => m.open && m.sections.length > 2);
      if (!check(!!listed, `(${name}) "/" opens the command menu`, listed)) continue;
      let lit = null;
      for (let i = 0; i < 12; i++) {
        await f.press('#input', 'ArrowDown');
        lit = await until(async () => f.evaluate(readLit), 5000, 100);
        if (lit && lit.words.trim()) break;
      }
      check(!!lit && !!lit.words.trim() && lit.color === lit.expect && lit.expect !== lit.quiet,
        `(${name}) the lit row's words are a little stronger than the others', as the panel lights them`, lit);
      // MW5b. The list's fades at the ends it can scroll past.
      const atTop = await until(async () => { const x = await f.evaluate(readFades, 'top'); return x && x.top === 0 && x.after.opacity === '1' ? x : null; }, 5000, 100);
      const atEnd = await until(async () => { const x = await f.evaluate(readFades, 'end'); return x && x.top >= x.max - 1 && x.before.opacity === '1' ? x : null; }, 5000, 100);
      /* A fade more than none and no taller than three lines of the menu's words. */
      const fade = (h, x) => h > 0 && h <= 3 * x.font;
      check(!!atTop && atTop.scrolls && atTop.before.opacity === '0' && fade(atTop.after.height, atTop) && !!atEnd && atEnd.after.opacity === '0' && fade(atEnd.before.height, atEnd),
        `(${name}) the list fades at its foot while it can scroll down and at its top once scrolled, as the panel's`, { atTop, atEnd: atEnd || await f.evaluate(readFades, '') });
      await f.evaluate(readFades, 'top');
      await litShot[name]({ features: ['claude-menu-words'], part: EDITOR,
        expect: `The command menu in ${idOf}, one row lit on a light fill; the words beside that row's name a little ${name === 'dark' ? 'brighter' : 'darker'} than the words of the other rows. Nothing cut off mid-word in the rows' words.` });
    }
    await f.fill('#input', '');
    await f.press('#input', 'Escape');

    // MW5c. The Slash commands dialog.
    const help = await k.menuFor(f, '/help', (m) => m.open && m.sections.some((x) => x.rows.some((r) => r.name === '/help')));
    if (check(!!help, '"/help" lists /help', help)) {
      await f.press('#input', 'Enter');
      const dlg = await until(async () => { const x = await f.evaluate(readDialog); return x && x.row ? x : null; }, 15000, 200);
      if (check(!!dlg, 'Enter opens the Slash commands dialog with /review in it', dlg || await f.evaluate(readDialog))) {
        check(dlg.words === 'Review a pull request', 'the dialog shows the program\'s shorter words for /review', dlg);
        const g = dlg.glass;
        /* A square magnifier 0.9 to 1.6 times the field's words' size, inside the field, the words starting after it
           within that size. */
        const gp = g ? parseFloat(g.pad) : 0;
        check(!!g && g.mask && near(g.width, g.height) && g.width >= g.font * 0.9 && g.width <= g.font * 1.6 && g.left > 0 && gp >= g.left + g.width && gp - (g.left + g.width) <= g.font,
          'the filter has a magnifier inside it before its words, clear of them', g);
        check((!dlg.under && dlg.level < 4 && dlg.from > dlg.pad) || (dlg.under && near(dlg.from, dlg.pad)),
          `the list is ${dlg.wide.toFixed(1)}em wide: ${dlg.under ? 'each line under its name, at its left edge' : 'each line beside its name on its baseline'}`, dlg);
        /* As much room over the words as under them, some at the sides; the rows clear of one another; the name on lines
           1.2 to 1.8 times its size and clear of its line; a plain row holding its line with no more than the words' size
           to spare. */
        const line = parseFloat(dlg.nameLine);
        check(dlg.padY[0] === dlg.padY[1] && parseFloat(dlg.padX) > 0 && parseFloat(dlg.listGap) >= 0 && line >= 1.2 * dlg.em && line <= 1.8 * dlg.em && parseFloat(dlg.nameEnd) > 0
          && (dlg.under || (dlg.plainH !== null && dlg.plainH >= line - tol(0.5) && dlg.plainH <= line + 2 * parseFloat(dlg.padY[0]) + dlg.em)),
        `a command's row whose words fit on one line, with no source under them, is ${dlg.plainH === null ? '(none)' : `${dlg.plainH.toFixed(1)}px`} high where the list is wide: as much room over its words as under them, some at its sides, the rows clear of one another, the name on evenly spaced lines and clear of its line`, dlg);
        await shot('menu-words-05-slash-dialog', { features: ['claude-menu-words'], part: EDITOR,
          expect: 'The Slash commands dialog over the conversation: a filter field at the top, then the commands, each name with its words beside it in one column where the dialog is wide (under it where narrow); /review says "Review a pull request". No word squeezed one per line.' });
        await f.press('.cl-slash-box .cl-search', 'Escape');
        await until(async () => ((await f.evaluate(readDialog)) ? null : true), 10000, 200);
      }
    }

    // MW6. The Effort row's tooltips and the slider's tip drawn by the page.
    await page.mouse.move(5, 5); await f.click('#model');
    const opened = await until(async () => { const x = await f.evaluate(readEffort); return x.open && x.slider ? x : null; }, 15000, 300);
    if (check(!!opened, 'the model button opens the popup with Effort\'s slider', opened || await f.evaluate(readEffort))) {
      check(opened.rowTitle === 'Set how hard the model tries' && !opened.labelTitle && opened.sliderTitle === 'Click or drag to set effort level',
        'the Effort row says Set how hard the model tries, its label nothing of its own, and the slider Click or drag to set effort level, which the page draws as its tip', opened);
      await f.hover('#modelMenu > .model-effort-box [role="slider"]');
      const tipped = await until(async () => { const x = await f.evaluate(readEffort); return x.tip ? x : null; }, 10000, 200);
      if (check(!!tipped, 'resting on the slider brings up the page\'s tip', tipped || await f.evaluate(readEffort))) {
        const tp = tipped.tip, sl = tipped.slider;
        /* Under the slider or over it, clear of it by no more than the words' size: claude-page-tip.js spot puts a tip
           over its element where the page has no room under the element or that room is taken (freeAt). The edge is
           one screen pixel where that is more than a page pixel (screen-px.js). */
        const clear = (d) => d >= -tol(0.5) && d <= tipped.font;
        check(tp.text === 'Click or drag to set effort level' && (clear(tp.top - sl.bottom) || clear(sl.top - (tp.top + tp.height))) && parseFloat(tp.radius) > 0 && parseFloat(tp.radius) < tp.height / 2
          && SP.isEdge(tp.border, 1, PX) && tp.left >= -tol(0.5) && tp.right <= tipped.vw + tol(0.5)
          && (near((tp.left + tp.right) / 2, (sl.left + sl.right) / 2) || tp.left >= -tol(0.5)),
        'the tip says Click or drag to set effort level, just under the slider or over it, its middle at the slider\'s or kept inside the page, with a hairline edge and rounded corners', tipped);
        await shot('menu-words-04-effort-tip', { features: ['claude-menu-words'], part: EDITOR,
          expect: 'The model popup open, the pointer on the Effort slider, and a small rounded box with a thin edge just under the slider saying "Click or drag to set effort level". No second, square system tooltip.' });
      }
      await pointerAway(page, f, until);
      const gone = await until(async () => { const x = await f.evaluate(readEffort); return x.tip ? null : x; }, 10000, 200);
      check(!!gone, 'the tip goes once the pointer leaves the slider', gone);
    }
    await page.keyboard.press('Escape').catch(() => {});

    // MW7. The mode menu's head and rows.
    await f.click('.mode-pick:has(#mode)');
    const md = await until(() => f.evaluate(readMode), 15000, 200);
    if (check(!!md, 'the mode button opens the mode menu with the mode in use checked', md)) {
      check(md.headPad[0] === md.headPad[1] && parseFloat(md.headPad[0]) <= md.chat && md.align === 'baseline'
        && parseFloat(md.titleLine) >= md.chat * 1.1 && parseFloat(md.titleLine) <= md.chat * 1.8,
        'the head has as much room over "Mode" and the keys as under them, the two on one baseline, "Mode" on an evenly spaced line', md);
      /* The keys in a type no larger than the chat's, each box holding its words with no more than as much again to
         spare, rounded less than half its height. */
      check(md.kbd.size <= md.chat && md.kbd.size >= md.chat * 0.75 && md.kbd.height >= md.kbd.size * 1.1 && md.kbd.height <= md.kbd.size * 2
        && parseFloat(md.kbd.radius) > 0 && parseFloat(md.kbd.radius) < md.kbd.height / 2 && md.kbd.bg === 'rgba(0, 0, 0, 0)' && md.kbd.shadow === 'none'
        && md.switchWeight === '400' && md.keysText === 'Shift Tab to switch',
      'the keys in a smaller type, only outlined, holding their words, with rounded corners, a space between them, and "to switch" at weight 400', md);
      check(md.row.left > 0 && near(md.row.left, md.row.right) && parseFloat(md.row.radius) > 0 && parseFloat(md.row.radius) < md.row.h / 2
        && md.row.iconRight !== null && md.row.words >= md.row.iconRight - tol(0.5) && md.row.words - md.row.iconRight <= md.chat,
        'each row as far in from the menu\'s two sides, with rounded corners, its words just after its icon', md.row);
      /* Manual's row whatever mode the conversation is in: the program may start it in another. */
      const hand = await f.evaluate(() => {
        const svg = document.querySelector('.mode-menu .mode-row[data-mode="default"] svg.mode-icon');
        const p = svg && svg.querySelector('path');
        return p ? { view: svg.getAttribute('viewBox'), stroke: svg.getAttribute('stroke-width'), d: p.getAttribute('d').slice(0, 24), size: svg.getBoundingClientRect().width } : null;
      });
      check(!!hand && hand.view === '2 2 16 16' && hand.stroke === '1.25' && hand.d.startsWith('M16.375 10.35'),
        'Manual\'s icon in the mode menu is the panel\'s raised hand, on 20 units seen through 16, in 1.25px strokes', hand);
      check(/\bmodel-check\b/.test(md.row.check) && md.row.checkPath === 'M2.625 8L6.75 12.375L13.375 3.625' && md.row.checkStroke === '1.25'
        && near(md.row.descRight, md.row.padRight) && md.row.padRight > 0 && md.row.padRight <= md.chat,
        'the mode in use has the model menu\'s drawn check, the panel\'s, and its line runs on under it to the row\'s padding', md.row);
      await shot('menu-words-07-mode-menu', { features: ['claude-menu-words'], part: EDITOR,
        expect: 'The mode menu over the message box at its right end: "Mode" at the top left and "Shift Tab to switch" at the top right, Shift and Tab each in a thin outlined box with no grey fill; under it the modes, the one in use with a thin check at the right, its line able to run on under the check. Rows with small rounded corners.' });
    }
    await page.keyboard.press('Escape').catch(() => {});
    // MW8. The rail over what opens in the bar under the log.
    const stack = await f.evaluate(readStack);
    check(!!stack && stack.over, 'the rail at the right edge is drawn over what opens in the bar under the log, as the panel\'s lists go under its navigation', stack);
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    await k.close(id);
    await theme(themeWas).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readLit, readFades, readCommandMark, readPrompt, readDialog, readEffort, readMode, readStack };
