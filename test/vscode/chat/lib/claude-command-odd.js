// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How Claude Code's command card marks the characters of a command that do not show as what they are, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-command-odd.js), its page about
 * 393 pixels wide, in Dark Modern, Light Modern and Default High Contrast. As the Claude Code panel's new look marks
 * them (media/command-odd.js, media/command-lines.js, media/command-odd.css):
 *   the marks   a zero width space, a direction mark written as an escape and a soft hyphen each in a box of its own: a
 *               1px solid hairline in the colour the theme gives the editor's highlight of such characters, set 1px
 *               into the box, its corners 2px, 2px at its sides; a Cyrillic letter that looks like a Latin one is not
 *               marked
 *   the lines   a line with such a character is not split into steps, its words with a hyphen still whole; the other
 *               lines that chain commands are
 *   the words   "The command has unusual characters." right before the box, for a screen reader alone
 *   read out    while the page is marked as read out for a screen reader, the box holds the command as it is and the
 *               words show over it as a caution: a warning sign at its start, the read ink at 12/13 of the chat's size,
 *               in the warning ground and edge of the theme with corners of 8px, 4px over the box's own margin
 * Folded to its title, and once the command is allowed, the card's words are gone. Every length within half a pixel,
 * every colour as the theme's tokens come to on the page. The channel setting, the theme, the layout and the tab are put
 * back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { ODD } = require('../helper/stand-in-turns/claude-command-odd');
const SP = require('./screen-px');
const { DRAWN, svgOf } = require('./claude-panel-icons');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-command-odd] Run the command with odd characters in it.';
const WORDS = 'The command has unusual characters.';
/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);

/* In the page: the open command card's box, its lines, the odd characters' boxes and the card's words before it. */
function readOdd() {
  const e = document.querySelector('.permission:not(.settled) .perm-what.mono');
  if (!e || !e.getClientRects().length) return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  /* A colour as the page paints it, r,g,b,a over 0..255. */
  const paint = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data]; };
  /* What a custom property comes to on this page, as a background colour. */
  const resolve = (v) => { const p = document.createElement('span'); p.style.backgroundColor = `var(${v})`; e.append(p); const out = getComputedStyle(p).backgroundColor; p.remove(); return paint(out); };
  const probe = document.createElement('span');
  probe.textContent = '0'.repeat(100);
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
  e.append(probe);
  const ch = probe.getBoundingClientRect().width / 100;
  probe.remove();
  const b = e.getBoundingClientRect();
  const lines = [...e.children].map((d, n) => ({ n, cls: d.className, text: d.textContent, words: [...d.querySelectorAll('.cmd-word')].map((w) => w.textContent),
    odd: [...d.querySelectorAll('.cmd-odd')].map((o) => {
      const c = getComputedStyle(o), r = o.getBoundingClientRect();
      return { text: o.textContent, data: o.hasAttribute('data-odd'), style: c.outlineStyle, width: parseFloat(c.outlineWidth), colour: paint(c.outlineColor),
        offset: parseFloat(c.outlineOffset), radius: parseFloat(c.borderTopLeftRadius), pad: [parseFloat(c.paddingLeft), parseFloat(c.paddingRight)], w: r.width };
    }) }));
  const w = e.previousElementSibling;
  const words = w && w.classList.contains('cmd-caution') ? (() => {
    const c = getComputedStyle(w), r = w.getBoundingClientRect(), s = getComputedStyle(w, '::before');
    return { text: w.textContent, position: c.position, clip: c.clipPath, w: r.width, h: r.height, bottom: r.bottom, left: r.left, marginBottom: parseFloat(c.marginBottom),
      pad: [parseFloat(c.paddingTop), parseFloat(c.paddingRight), parseFloat(c.paddingBottom), parseFloat(c.paddingLeft)],
      border: [parseFloat(c.borderTopWidth), c.borderTopStyle, paint(c.borderTopColor)], radius: parseFloat(c.borderTopLeftRadius), ground: paint(c.backgroundColor),
      ink: paint(c.color), size: parseFloat(c.fontSize), lh: parseFloat(c.lineHeight),
      sign: { content: s.content, position: s.position, left: parseFloat(s.left), top: parseFloat(s.top), w: parseFloat(s.width), h: parseFloat(s.height), colour: paint(s.backgroundColor),
        mask: s.maskImage || s.webkitMaskImage || '' } };
  })() : null;
  return { ch, chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13, box: { top: b.top, left: b.left, width: b.width, marginTop: parseFloat(getComputedStyle(e).marginTop) || 0 },
    children: e.children.length, text: e.textContent, lines, words,
    tokens: { edge: resolve('--vscode-editorUnicodeHighlight-border'), odd: resolve('--cc-odd-character-border'), mark: resolve('--cc-warning-mark'),
      fill: resolve('--cc-warning-fill'), border: resolve('--cc-warning-border'), ink: resolve('--cc-ink-read') } };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const sameColour = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 4 && a.every((v, i) => Math.abs(v - b[i]) <= 1);
const r2 = (n) => Math.round(n * 100) / 100;
const cps = (t) => [...String(t)].map((x) => x.codePointAt(0).toString(16)).join(' ');

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-command-odd.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in command odd', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it. */
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 3; i++) {
      await layout(share);
      const w = await until(async () => { const x = await f.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await f.evaluate(() => innerWidth);
      if (Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }

    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-command-odd]'))), 'the message goes to the stand-in program', sentIn(log));
    const first = await until(async () => { const x = await f.evaluate(readOdd); return x && x.lines.length === ODD.chains.length ? x : null; }, 30000, 300);
    if (!check(!!first, 'the turn asks to run a five-line command, shown as five lines in the card\'s command box', first || await f.evaluate(() => document.body.innerText.slice(-400)))) return;

    /* Read out for a screen reader, as VS Code marks a webview's body (its `vscode-using-screen-reader` class) while its
       screen reader support is on. The class is set on the page itself, as changing the setting asks for a restart of
       the window. */
    const reader = (on) => f.evaluate((v) => { document.body.classList.toggle('vscode-using-screen-reader', v); return true; }, on);
    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      await sleep(400);
      const x = await f.evaluate(readOdd);
      check(JSON.stringify(x.lines.map((l) => l.cls === 'cmd-line cmd-chain')) === JSON.stringify(ODD.chains) && x.lines.map((l) => l.text).join('\n') === ODD.command,
        `the command box (${name}): the lines with an odd character in them are not split into steps, the other chains are, and the lines hold the command as it is`,
        { lines: x.lines.map((l) => l.cls), same: x.lines.map((l) => l.text).join('\n') === ODD.command });
      check(JSON.stringify(x.lines[0].words) === JSON.stringify(ODD.firstWords),
        `the command box (${name}): the first line's words with a hyphen in them are whole, and no && or | goes with the word after it`, x.lines[0].words);
      const marks = x.lines.flatMap((l) => l.odd.map((o) => ({ ...o, line: l.n })));
      check(JSON.stringify(marks.map((o) => [o.line, cps(o.text)])) === JSON.stringify(ODD.odd.map(([l, s]) => [l, cps(s)])) && marks.every((o) => o.data),
        `the command box (${name}): the zero width space, the escaped direction mark and the soft hyphen are each in a box of its own, and the Cyrillic letter is not`,
        marks.map((o) => [o.line, cps(o.text)]));
      check(sameColour(x.tokens.odd, x.tokens.edge), `the odd characters' colour (${name}) is the theme's for the editor's highlight of such characters (${x.tokens.edge.join(',')})`, x.tokens);
      for (const o of marks) {
        const room = o.text.length === 1 ? 4 : 6 * x.ch + 4;
        check(o.style === 'solid' && near(o.width, 1) && sameColour(o.colour, x.tokens.edge) && near(o.offset, -1) && near(o.radius, 2) && near(o.pad[0], 2) && near(o.pad[1], 2) && near(o.w, room),
          `the command box (${name}): the mark of ${cps(o.text)} is a 1px solid hairline in that colour, 1px in, its corners 2px, 2px at its sides, ${r2(room)}px wide`,
          { style: o.style, width: o.width, colour: o.colour, offset: o.offset, radius: o.radius, pad: o.pad, w: r2(o.w) });
      }
      const wd = x.words;
      check(!!wd && wd.text === WORDS && wd.position === 'absolute' && wd.clip === 'inset(50%)' && wd.w <= 1 && wd.h <= 1,
        `the card (${name}): "${WORDS}" right before the command's box, for a screen reader alone`, wd);
      const look = { features: ['claude-command-odd'], part: EDITOR,
        expect: `A Claude Code chat tab about ${WIDTH} pixels wide in ${name === 'dark' ? 'Dark Modern' : 'Default High Contrast'} with the card "Allow this bash command?" over the message box. Its command box holds five lines. In the first, between "al" and "pha", a narrow empty box about 4 pixels wide with a thin yellow edge; in the third, "\\u202E" inside a box with the same thin yellow edge; in the fourth, a narrow empty box with that edge between "pass" and "word". "echo cat" in the fourth line and "echo" with two Chinese characters and an emoji of a family in the fifth have no yellow edge (the emoji may show as three small empty squares where the window has no colour emoji font). No other character has a yellow edge, no line starts at the box's left edge, and there is no warning over the box.` };
      if (name === 'dark') await shot('claude-command-odd-01-dark', look);
      else if (name === 'high contrast') await shot('claude-command-odd-03-high-contrast', look);

      /* Read out: the command as it is, and the words over the box as a caution. */
      try {
        await reader(true);
        const r = await until(async () => { const y = await f.evaluate(readOdd); return y && y.children === 0 && y.words && y.words.position === 'relative' ? y : null; }, 10000, 200);
        if (check(!!r && r.text === ODD.command, `read out (${name}): the box holds the command as it is, one run of text`, r && { children: r.children, same: r.text === ODD.command })) {
          const q = r.words;
          const icon = Math.min(20, Math.max(16, Math.floor((r.chat + 3) / 2) * 2));
          check(near(q.w, r.box.width) && near(q.left, r.box.left) && near(q.marginBottom, 4) && near(r.box.top - q.bottom, q.marginBottom + r.box.marginTop) && near(q.pad[0], 4) && near(q.pad[1], 8) && near(q.pad[2], 4) && near(q.pad[3], icon + 12),
            `read out (${name}): the words show over the box, as wide as it and 4px over the box's own margin, 4px over and under them, 8px at their right and the sign's ${icon}px and 12px at their left`,
            { w: r2(q.w), box: r2(r.box.width), gap: r2(r.box.top - q.bottom), margins: [q.marginBottom, r.box.marginTop], pad: q.pad });
          check(near(q.border[0], 1) && q.border[1] === 'solid' && sameColour(q.border[2], r.tokens.border) && near(q.radius, 8) && sameColour(q.ground, r.tokens.fill)
            && sameColour(q.ink, r.tokens.ink) && near(q.size, r.chat * 12 / 13),
            `read out (${name}): in a 1px edge of the theme's warning colour, corners of 8px, the warning ground, the read ink at 12/13 of the chat's size`,
            { border: q.border, edge: r.tokens.border, radius: q.radius, ground: q.ground, fill: r.tokens.fill, ink: q.ink, read: r.tokens.ink, size: q.size });
          check(q.sign.content === '""' && q.sign.position === 'absolute' && near(q.sign.left, 7) && near(q.sign.top, 4) && near(q.sign.w, icon) && near(q.sign.h, q.lh)
            && sameColour(q.sign.colour, r.tokens.mark) && svgOf(q.sign.mask) === DRAWN.warning,
            `read out (${name}): the panel's own warning sign ${icon}px wide and a line high at the words' start, 7px in, in the theme's warning mark colour`, { ...q.sign, mask: svgOf(q.sign.mask) });
          if (name === 'dark') {
            await shot('claude-command-odd-02-read-out', { features: ['claude-command-odd'], part: EDITOR,
              expect: `The same Claude Code chat tab in Dark Modern, the page read out for a screen reader. Over the command box, as wide as it, a box with rounded corners, a faint amber edge and ground, a small amber warning triangle at its left and the words "${WORDS}". The command box under it holds the five lines as plain text with no edges around any character and no hooked arrows: "cd notes && grep --line-number alpha file-one.txt | sort --reverse" and the four lines after it.` });
          }
        }
      } finally {
        await reader(false).catch(() => {});
      }
      const back = await until(async () => { const y = await f.evaluate(readOdd); return y && y.children === ODD.chains.length && y.words && y.words.position === 'absolute' ? y : null; }, 10000, 200);
      check(!!back, `and (${name}) in its lines again once the screen reader is off, the words for a screen reader alone again`, back && { children: back.children, words: back.words && back.words.position });
    }

    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    /* Folded to its title, the card shows no words on the odd characters, read out or not; unfolded, they are back. */
    const fold = () => f.locator('.permission:not(.settled) .perm-fold').first().click();
    const wordsShow = () => f.evaluate(() => {
      const p = document.querySelector('.permission:not(.settled)');
      const w = p && p.querySelector(':scope > .cmd-caution');
      return p && w ? { folded: p.classList.contains('folded'), display: getComputedStyle(w).display, position: getComputedStyle(w).position } : null;
    });
    try {
      await reader(true);
      await until(async () => { const y = await wordsShow(); return y && y.position === 'relative' ? y : null; }, 10000, 200);
      await fold();
      const shut = await until(async () => { const y = await wordsShow(); return y && y.folded && y.display === 'none' ? y : null; }, 10000, 200);
      await reader(false);
      const still = await until(async () => { const y = await wordsShow(); return y && y.folded && y.display === 'none' ? y : null; }, 10000, 200);
      check(!!shut && !!still, 'folded to its title, the card shows no words on the odd characters, read out or not', { shut, still });
      await fold();
      const open = await until(async () => { const y = await wordsShow(); return y && !y.folded && y.display === 'block' && y.position === 'absolute' ? y : null; }, 10000, 200);
      check(!!open, 'unfolded, the words are back, for a screen reader alone', open || await wordsShow());
    } finally {
      await reader(false).catch(() => {});
    }
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once the command is allowed', await f.evaluate(() => document.body.innerText.slice(-300)));
    const gone = await f.evaluate(() => [...document.querySelectorAll('.cmd-caution')].map((w) => getComputedStyle(w).display));
    check(gone.length >= 1 && gone.every((d) => d === 'none'), 'once allowed, the card\'s words on the odd characters are gone', gone);
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readOdd };
