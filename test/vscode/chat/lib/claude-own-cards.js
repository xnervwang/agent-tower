// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The request cards that Claude Code's panel words in its own way, drawn as in its new look, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-own-cards.js), each answered
 * before the next:
 *   grep, glob   "Allow grep in <folder>?" and "Allow glob search in <folder>?", the folder in the editor's font in bold,
 *                and the box of the fields it searches with (Pattern, Glob, Type; Pattern), no folder line and no JSON
 *   skill        "Use skill /tidy?", what the skill may use and its description in the quiet ink at the chat's size on
 *                evenly spaced lines, a little room under each, then the box of its Arguments
 *   note         an MCP tool's call whose note is 60 lines: the box held to its room with the row under it, "N more
 *                lines" and its arrow, "End of text" just inside its right and the note's last line under them in the box's
 *                font and the text colour, inside the box; the box's foot without corners, the row with an edge in the box
 *                edge's colour, holding the button's line and the note's
 *   bare         a command whose call has no row of its own: once answered, nothing of it is left in the log
 *   plan         a plan's card: each answer keeps some room at its right end
 *   link, form   an MCP server's request to open a link or fill a form: its answers side by side, each holding its
 *                words, one height, evenly apart, evenly padded, the first in the main button's colours and the others on
 *                the control fill (the card's raised surface in a light theme) in the strong hairline in the text
 *                colour; once answered the card leaves no row
 * Read from getComputedStyle and the boxes of the parts; each colour against the variable the page resolves it from,
 * every length checked for a clean layout rather than for the panel's pixels, within half a pixel; in Dark Modern and Light Modern, the row of the note also in Default High Contrast.
 * The theme and the tab are put back.
 */
const fs = require('fs');
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const { sideBarAway } = require('./editor-room');
const SP = require('./screen-px');
const { OUTSIDE, NOTE_LINES, SKILL, DONE } = require('../helper/stand-in-turns/claude-own-cards');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const TAG = '[turn:claude-own-cards]';
const THEMES = Object.freeze({ dark: ['Default Dark Modern', 'vscode-dark'], light: ['Default Light Modern', 'vscode-light'], hc: ['Default High Contrast', 'vscode-high-contrast'] });
const SKILL_NOTE = 'Claude may use instructions, code, or files from this skill.';
const squash = (s) => String(s || '').replace(/\s+/g, '');
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* In the page: the open request card or the MCP server's card, what they show and the colours the page's variables
   resolve to; what of either is left in the log once answered. */
function readCards() {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const log = document.getElementById('log');
  const card = [...log.querySelectorAll('.permission:not(.settled):not(.cl-dialog)')].find(vis) || null;
  const dialog = [...log.querySelectorAll('.cl-dialog:not(.settled)')].find(vis) || null;
  const probe = document.createElement('span');
  (card || dialog || log).appendChild(probe);
  const resolve = (prop, v) => { probe.style[prop] = v; const out = getComputedStyle(probe)[prop]; probe.style[prop] = ''; return out; };
  const vars = { quiet: resolve('color', 'var(--cc-quiet)'), read: resolve('color', 'var(--cc-ink-read)'), fg: resolve('color', 'var(--at-fg)'),
    mono: resolve('fontFamily', 'var(--mono)'), mainFill: resolve('backgroundColor', 'var(--at-main-button-fill)'), mainText: resolve('color', 'var(--at-main-button-text)'),
    fill: resolve('backgroundColor', 'var(--at-fill-control)'), raised: resolve('backgroundColor', 'var(--at-raised)'), hairline: resolve('borderTopColor', 'var(--at-hairline-strong)'), boxBorder: resolve('borderTopColor', 'var(--at-box-border)'),
    size: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13 };
  probe.remove();
  const rect = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, b: r.bottom, r: r.right }; };
  const out = { vars, left: [...log.querySelectorAll('.permission, .cl-dialog')].filter(vis).map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 120)) };
  if (card) {
    const title = card.querySelector('.perm-title');
    const file = title && title.querySelector('.perm-file');
    const box = card.querySelector(':scope > .perm-detail');
    const row = card.querySelector(':scope > .box-row');
    const bs = vis(box) ? getComputedStyle(box) : null;
    out.card = {
      title: title ? title.innerText.replace(/\s+/g, ' ').trim() : '',
      file: vis(file) ? { text: file.textContent, font: getComputedStyle(file).fontFamily, weight: getComputedStyle(file).fontWeight, breaks: file.querySelectorAll('wbr').length } : null,
      path: vis(card.querySelector(':scope > .perm-path')),
      what: vis(card.querySelector(':scope > .perm-what')),
      skill: [...card.querySelectorAll(':scope > .cc-skill-note, :scope > .cc-skill-about')].filter(vis).map((e) => {
        const s = getComputedStyle(e);
        return { text: e.textContent, color: s.color, size: parseFloat(s.fontSize), line: parseFloat(s.lineHeight), height: e.getBoundingClientRect().height, gap: parseFloat(s.marginBottom) };
      }),
      box: bs ? { cls: box.className, rect: rect(box), font: bs.fontFamily, size: parseFloat(bs.fontSize), line: parseFloat(bs.lineHeight), footRadius: bs.borderBottomLeftRadius,
        rows: [...box.querySelectorAll('.cc-input-row, .cc-input-rows')].map((r) => [r.querySelector('dt').textContent, r.querySelector('dd').textContent]) } : null,
      row: vis(row) ? (() => {
        const more = row.querySelector('.box-more');
        const label = row.querySelector('.cmd-end-label');
        const ends = [...row.querySelectorAll('.cmd-end')].filter(vis);
        const rs = getComputedStyle(row);
        return { rect: rect(row), words: more ? more.querySelector('.box-more-words').textContent : '', said: more ? more.getAttribute('aria-label') : '', arrow: !!row.querySelector('.box-more-arrow.cc-arrow-down'),
          moreRect: more ? rect(more) : null, label: vis(label) ? { text: label.textContent, rect: rect(label) } : null,
          ends: ends.map((e) => { const s = getComputedStyle(e); return { text: e.textContent, rect: rect(e), size: parseFloat(s.fontSize), line: parseFloat(s.lineHeight), color: s.color, font: s.fontFamily }; }),
          border: rs.borderLeftColor, top: rs.borderTopColor };
      })() : null,
      answers: [...card.querySelectorAll('.perm-actions > button[data-decision]')].filter(vis).map((b) => ({ d: b.dataset.decision, text: b.innerText.replace(/\s+/g, ' ').trim(), right: parseFloat(getComputedStyle(b).paddingRight) })),
    };
  }
  if (dialog) {
    const row = dialog.querySelector(':scope > .perm-actions');
    const words = dialog.querySelector('.cl-dialog-body');
    out.dialog = {
      title: dialog.querySelector('.perm-title').textContent, rect: rect(dialog), words: words ? rect(words) : null, row: rect(row), rowDir: getComputedStyle(row).flexDirection,
      buttons: [...row.children].filter(vis).map((b) => {
        const s = getComputedStyle(b);
        return { text: b.textContent, rect: rect(b), bg: s.backgroundColor, color: s.color, border: s.borderTopColor, radius: s.borderTopLeftRadius, padding: [s.paddingTop, s.paddingRight].join(' '), minWidth: parseFloat(s.minWidth), size: parseFloat(s.fontSize),
          sides: [parseFloat(s.paddingLeft), parseFloat(s.paddingRight)], cut: b.scrollWidth > b.clientWidth + 1 };
      }),
    };
  }
  return out;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  fs.mkdirSync(require('path').join(require('path').dirname(folder), OUTSIDE), { recursive: true });
  await theme(THEMES.dark[0]);
  /* The cards as wide as the editor area makes them: an earlier step may leave the secondary side bar shown
     (cx-chrome-signin opens the chat view there); it is closed while they are read and shown again after. */
  const putSide = await sideBarAway(t);
  const c = await common.open(t, 'own-cards');
  PX = await SP.screenPx(page);
  if (!c) { await putSide().catch(() => {}); await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    const inTheme = (key) => theme(THEMES[key][0]).then(() => until(() => c.f.evaluate((x) => document.body.classList.contains(x) || null, THEMES[key][1]), 15000, 100));
    const read = () => c.f.evaluate(readCards).catch(() => null);
    /* What the page shows once `ok(x)` is true of it (readCards). */
    const when = async (ok) => (await until(async () => { const x = await read(); return x && ok(x) ? x : null; }, 20000, 200)) || read();
    const ask = async (name, ok) => { await c.send(`${TAG} ${name}`); return when(ok); };
    const answer = async (decision) => {
      await c.f.locator(`#log .permission:not(.settled) .perm-actions > button[data-decision="${decision}"]`).first().click();
      return c.ended(DONE, 20000);
    };
    const outside = require('path').join(require('path').dirname(folder), OUTSIDE);
    /* The folder as the program may name it: on Windows the drive letter of the working folder VS Code passes in can
       be in either case. */
    const outsides = process.platform === 'win32' ? [outside, outside[0].toLowerCase() + outside.slice(1), outside[0].toUpperCase() + outside.slice(1)] : [outside];

    /* ---------- searches ---------- */
    for (const key of ['dark', 'light']) {
      await inTheme(key);
      let x = await ask('grep', (y) => !!y.card && !!y.card.box);
      const card = x && x.card;
      check(!!card && !!card.file && outsides.includes(card.file.text) && squash(card.title) === squash(`Allow grep in ${card.file.text}?`), `${key}: the card for a grep outside the folder asks "Allow grep in <folder>?"`, card && { title: card.title, file: card.file });
      check(!!card && card.file.font === x.vars.mono && card.file.weight === '700' && card.file.breaks > 0, `${key}: the folder in the editor's font in bold, with places to wrap`, card && { file: card.file, mono: x.vars.mono });
      check(!!card && card.box.rows.map((r) => r.join('=')).join('|') === 'Pattern=^total|Glob=*.txt|Type=txt' && !card.path && !card.what,
        `${key}: the box with its search terms, Pattern, Glob and Type, and no folder line or JSON`, card && { rows: card.box.rows, path: card.path, what: card.what });
      if (key === 'dark') {
        await shot('claude-own-cards-01-grep-dark', { features: ['claude-own-cards'], part: common.EDITOR,
          expect: `A Claude Code chat tab in Dark Modern with the card "Allow grep in ${OUTSIDE}?"-style title, the folder in bold monospace, and under it a dark box of three rows: grey "Pattern" and "^total", grey "Glob" and "*.txt", grey "Type" and "txt". Not wanted: "Allow Grep?", a JSON line, or a grey folder line under the title.` });
      }
      check(!!(await answer('deny')), 'No ends the turn');
    }
    await inTheme('dark');
    let x = await ask('glob', (y) => !!y.card && !!y.card.box);
    check(!!x && outsides.some((o) => squash(x.card.title) === squash(`Allow glob search in ${o}?`) && x.card.box.rows.map((r) => r.join('=')).join('|') === `Pattern=${o}/*.txt`),
      'a glob of an absolute pattern reads "Allow glob search in <its folder>?" with its Pattern alone', x && x.card && { title: x.card.title, rows: x.card.box.rows });
    check(!!(await answer('deny')), 'No ends the turn');

    /* ---------- a skill ---------- */
    x = await ask('skill', (y) => !!y.card && y.card.skill.length === 2);
    let card = x && x.card;
    check(!!card && squash(card.title) === squash(`Use skill /${SKILL.name}?`) && !!card.file && card.file.text === `/${SKILL.name}` && card.file.breaks === 0, 'a skill reads "Use skill /tidy?", its name kept whole', card && { title: card.title, file: card.file });
    check(!!card && card.skill[0].text === SKILL_NOTE && card.skill[1].text === SKILL.description, "what it may use, then the skill's description", card && card.skill);
    /* Lines 1.2 to 1.8 times the chat's size; under each a gap of more than none and no more than that size; each at least
       a line high. */
    check(!!card && card.skill.every((s) => s.color === x.vars.quiet && near(s.size, x.vars.size, 0.05) && s.line >= x.vars.size * 1.2 && s.line <= x.vars.size * 1.8
      && s.gap > 0 && s.gap <= x.vars.size && s.height >= s.line - tol(0.5)),
      'both in the quiet ink at the chat\'s size on evenly spaced lines, a little room under each', card && { skill: card.skill, vars: x.vars });
    check(!!card && card.box.rows.map((r) => r.join('=')).join('|') === 'Arguments=notes first', 'then the box of its Arguments', card && card.box.rows);
    await shot('claude-own-cards-02-skill-dark', { features: ['claude-own-cards'], part: common.EDITOR,
      expect: `A Claude Code chat tab in Dark Modern with the card "Use skill /tidy?", the name in bold monospace; under it in grey "${SKILL_NOTE}", then "${SKILL.description}", then a dark box "Arguments  notes first". Not wanted: "Allow Skill?" or JSON.` });
    check(!!(await answer('deny')), 'No ends the turn');

    /* ---------- a long field's row ---------- */
    for (const key of ['dark', 'light', 'hc']) {
      await inTheme(key);
      x = await ask('note', (y) => !!y.card && !!y.card.row && !!y.card.row.label);
      card = x && x.card;
      const row = card && card.row;
      const n = row ? Number((/^(\d+) more lines$/.exec(row.words) || [])[1]) : NaN;
      check(!!row && n > 0 && n < NOTE_LINES && row.arrow && row.said === `Show ${n} more lines below`, `${key}: the box of a 60-line note has the row "N more lines" with its arrow under it`, row && { words: row.words, said: row.said });
      /* Inside the box's right edge by no more than the chat's size; on the row's first line, with the count: inside the
         row's top, the count's middle within it, and clear of the note's last line under them. */
      const labelIn = row ? card.box.rect.r - row.label.rect.r : null;
      const end = row && row.ends[row.ends.length - 1];
      const countMid = row && row.moreRect ? row.moreRect.y + row.moreRect.h / 2 : null;
      check(!!row && row.label.text === 'End of text' && labelIn >= 0 && labelIn <= x.vars.size && row.label.rect.y >= row.rect.y - tol(0.5) && !!row.moreRect
        && countMid >= row.label.rect.y && countMid <= row.label.rect.b && !!end && row.label.rect.b <= end.rect.y + tol(0.5),
        `${key}: "End of text" just inside the row's right, on its first line with the count, over the note's last line`, row && { label: row.label, box: card.box.rect, more: row.moreRect, end: end && end.rect });
      check(!!end && end.text === `line ${NOTE_LINES} of the quarterly note` && near(end.size, card.box.size, 0.05) && near(end.line, card.box.line, 0.05) && end.color === x.vars.fg && end.font === card.box.font
        && end.rect.x > card.box.rect.x && end.rect.x - card.box.rect.x <= x.vars.size, `${key}: the note's last line under them in the box's font and size and the text colour, inside the box`, end && { end, box: card.box, fg: x.vars.fg });
      check(!!row && near(row.rect.y, card.box.rect.b - 1) && card.box.footRadius === '0px' && row.border === x.vars.boxBorder,
        `${key}: the row meets the box, the box's foot without corners, the row's sides in the box edge's colour`, row && { row: row.rect, box: card.box.rect, foot: card.box.footRadius, border: row.border });
      /* Holding the button's line and the note's line, with no more than the chat's size to spare for its edges and room:
         a zoomed-out window draws each edge on whole screen pixels and may put a length one screen pixel off. */
      const held = row && row.moreRect && row.label ? Math.max(row.moreRect.h, row.label.rect.h) + card.box.line : NaN;
      check(!!row && row.rect.h >= held - SP.edge(1, PX) && row.rect.h <= held + x.vars.size + SP.edge(1, PX), `${key}: the row holds a line of the button and a line of the note`,
        row && { row: row.rect, line: card.box.line, more: row.moreRect, label: row.label && row.label.rect, ends: row.ends.map((e) => [e.rect.y, e.rect.h, e.line]), px: PX });
      if (key === 'dark') {
        await shot('claude-own-cards-03-note-row-dark', { features: ['claude-own-cards'], part: common.EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern with the card "Allow MCP tool note from ledger?" and a dark box of "title Q3" and the note\'s lines, cut off by a row under it: "N more lines" with a down arrow at its left, grey "End of text" at its right, and under them "line 60 of the quarterly note" in the box\'s monospace. Not wanted: the box scrolling with nothing under it.' });
      }
      check(!!(await answer('deny')), 'No ends the turn');
    }
    await inTheme('dark');

    /* ---------- a request whose call has no row ---------- */
    x = await ask('bare', (y) => !!y.card && y.card.title.includes('bash command'));
    check(!!x && !!x.card, 'a command whose call has no row asks on its card', x && x.card && x.card.title);
    check(!!(await answer('deny')), 'No ends the turn');
    x = await when((y) => !y.card && !y.left.length);
    check(!!x && !x.card && x.left.length === 0, 'answered, it leaves nothing in the log: no row saying how it was answered and no View diff', x && x.left);

    /* ---------- a plan ---------- */
    x = await ask('plan', (y) => !!y.card && y.card.answers.some((a) => a.d === 'acceptManual'));
    const manual = x && x.card && x.card.answers.find((a) => a.d === 'acceptManual');
    const first = x && x.card && x.card.answers[0];
    check(!!manual && manual.text.endsWith('Yes, and manually approve edits') && manual.right > 0 && !!first && x.card.answers.every((a) => a.right > 0),
      'a plan\'s "Yes, and manually approve edits" keeps some room at its right end, as every answer does', x && x.card && x.card.answers);
    check(!!(await answer('deny')), 'No, keep planning ends the turn');

    /* ---------- an MCP server's link and form ---------- */
    for (const key of ['dark', 'light']) {
      await inTheme(key);
      for (const kind of ['link', 'form']) {
        await ask(kind, (y) => !!y.dialog);
        /* Moves the pointer off the card; it may still be where the last card's answer was. */
        check(!!(await pointerAway(page, c.f, until)), `${key} ${kind}: the pointer is off the card`);
        x = await when((y) => !!y.dialog);
        const d = x && x.dialog;
        const b = d ? d.buttons : [];
        const want = kind === 'link' ? ['Open in browser', 'I’m done, continue', 'Decline'] : ['Send', 'Decline'];
        check(b.map((e) => e.text).join('|') === want.join('|'), `${key} ${kind}: its answers`, b.map((e) => e.text));
        /* Side by side on one line, one height 1.6 to 2.6 times their words' size, each holding its words and narrower
           than half the row; the gaps between them alike, more than none and no more than twice that size. */
        const gaps = b.slice(1).map((e, i) => e.rect.x - b[i].rect.r);
        check(b.length === want.length && b.every((e) => near(e.rect.y, b[0].rect.y) && near(e.rect.h, b[0].rect.h) && e.rect.h >= e.size * 1.6 && e.rect.h <= e.size * 2.6 && !e.cut && e.rect.w < d.row.w / 2)
          && gaps.every((g) => near(g, gaps[0]) && g > 0 && g <= 2 * b[0].size), `${key} ${kind}: side by side, one height, each holding its words, evenly apart`, { rects: b.map((e) => e.rect), gaps });
        /* Rounded less than half their height; as much room at each side, alike on every button. */
        check(b.length > 0 && near(b[0].rect.x, d.words ? d.words.x : b[0].rect.x) && b.every((e) => parseFloat(e.radius) > 0 && parseFloat(e.radius) < e.rect.h / 2 && e.sides[0] > 0 && near(e.sides[0], e.sides[1])
          && near(e.sides[0], b[0].sides[0])), `${key} ${kind}: from the words' left, rounded, as much room at each side alike`, b.map((e) => [e.rect.x, e.radius, e.padding, e.sides]));
        const ground = key === 'light' ? x.vars.raised : x.vars.fill;
        check(b.length > 0 && b[0].bg === x.vars.mainFill && b[0].color === x.vars.mainText && b.slice(1).every((e) => e.bg === ground && e.border === x.vars.hairline && e.color === x.vars.fg),
          `${key} ${kind}: the first in the main button's colours, the others ${key === 'light' ? "on the card's raised ground" : 'on the control fill'} in the strong hairline, in the text colour`, { buttons: b, vars: x.vars });
        if (key === 'dark' && kind === 'link') {
          await shot('claude-own-cards-04-mcp-link-dark', { features: ['claude-own-cards'], part: common.EDITOR,
            expect: 'A Claude Code chat tab in Dark Modern with the card "MCP server “ledger” asks you to open a link", the address with example.com in bold and "Sign in to the ledger to continue.", then on one line, at the words\' left, three small buttons: an "Open in browser" filled in Claude\'s deeper orange, "I’m done, continue" and "Decline". Not wanted: the buttons stacked as rows across the card.' });
        }
        if (kind === 'link') await c.f.locator('#log .cl-dialog:not(.settled) .perm-actions > button', { hasText: 'done, continue' }).first().click();
        else {
          await c.f.fill('#log .cl-dialog:not(.settled) input', 'INV-7');
          await c.f.locator('#log .cl-dialog:not(.settled) .perm-actions > button', { hasText: 'Send' }).first().click();
        }
        check(!!(await c.ended(DONE, 20000)), `${key} ${kind}: answered, the turn ends`);
        x = await when((y) => !y.dialog && !y.left.length);
        check(!!x && !x.dialog && x.left.length === 0, `${key} ${kind}: answered, the card leaves no row in the log`, x && x.left);
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
    await putSide().catch(() => {});
  }
}

module.exports = { run, readCards };
