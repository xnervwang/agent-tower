// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code reply is drawn beyond its markdown, as in the Claude Code panel's new look, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-reply-body.js, with its
 * profile):
 *   selected words   a reply's selected words, and the message box's, in the colours the panel works out from the
 *                    theme (media/claude-page-inks.css), in Dark Modern, Light Modern and Default High Contrast;
 *   links            in Monokai, whose editor ground is a middling dark one, a reply's link and the page's link
 *                    colour lifted once: the theme's link colour mixed half and half with the white the ground's
 *                    lightness gives, with its alpha doubled; in Dark Modern, too dark for a lift, the theme's own;
 *   time line        a reply's first word where it is in the same reply with its time line put at the start of its
 *                    first paragraph as a box of the same lines, as Claude Code Plus puts it: as far under the reply's
 *                    top with the time line on one line and wrapped, and 0.7 of the stamp's type after it on one line;
 *   a turn stopped   Copy and Bookmark under the reply of a turn stopped while it was written, shown at rest under the
 *                    last turn's, 24px high, 3px under the words and 5px over its Interrupted row; under an earlier
 *                    one's 20px high, 3px into the words' line and 3px over its Interrupted row, hidden at rest.
 * Colours are compared as the page resolves them, a channel within 1 of 255; lengths within half a pixel. The theme and
 * the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const { FIRST, LAST_LINE, STOPPED } = require('../helper/stand-in-turns/claude-reply-body');

/* In the page, with the words of the last full reply selected: the selection colours of a paragraph of it and of the
   message box with its words selected, and the same worked out from the theme's colours as the panel works them out
   (the accent from the focus colour, the page's ground, the text colour). */
function readSelection(words) {
  const paintIn = (css) => { const c = document.createElement('canvas'); c.width = 1; c.height = 1; const x = c.getContext('2d'); x.fillStyle = css; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const log = document.getElementById('log');
  const body = document.body.classList;
  const kind = body.contains('vscode-high-contrast') ? (body.contains('vscode-high-contrast-light') ? 'hcl' : 'hc') : body.contains('vscode-light') ? 'light' : 'dark';
  const p = [...log.querySelectorAll('.msg.reply .md > p')].filter((e) => e.textContent.includes(words)).pop();
  if (!p) return null;
  const range = document.createRange();
  range.selectNodeContents(p);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  const ground = getComputedStyle(document.body).backgroundColor;
  /* The theme's colours worked out in a probe, in the page so that its var() are the theme's. */
  const probe = (prop, value) => { const e = document.createElement('span'); e.style.setProperty(prop, value); log.append(e); const v = getComputedStyle(e)[prop === 'color' ? 'color' : 'backgroundColor']; e.remove(); return v; };
  const accent = kind === 'light' ? 'oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(.4, l, .56) a b / 1)'
    : kind === 'dark' ? 'oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(.64, l, .8) a b / 1)' : 'var(--vscode-focusBorder)';
  const primary = kind === 'dark' ? 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)' : kind === 'light' ? 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)' : 'var(--vscode-foreground)';
  const raised = kind === 'dark' ? `oklab(from ${ground} max(calc(l + 0.05), 0.195) a b)` : ground;
  const want = kind === 'dark' ? {
    words: [probe('background-color', `color-mix(in srgb, color-mix(in srgb, oklab(from ${accent} min(l, .66) a b) 55%, ${ground}) 85%, transparent)`), probe('color', `oklab(from ${primary} max(l, .9) a b / 1)`)],
    box: [probe('background-color', `color-mix(in srgb, ${accent} 38%, ${raised})`), probe('color', `oklab(from ${primary} max(l, min(l + .13, .95)) a b / 1)`)],
  } : kind === 'light' ? {
    words: [probe('background-color', `oklab(from ${accent} min(l, .48) a b / .9)`), 'rgb(255, 255, 255)'],
    box: [probe('background-color', `oklab(from ${accent} min(l, .48) a b / 1)`), 'rgb(255, 255, 255)'],
  } : {
    words: [probe('background-color', 'var(--vscode-editor-selectionBackground, Highlight)'), probe('color', 'var(--vscode-editor-selectionForeground, HighlightText)')],
    box: [probe('background-color', `color-mix(in srgb, ${accent} 38%, ${raised})`), probe('color', primary)],
  };
  const of = (e) => { const s = getComputedStyle(e, '::selection'); return [s.backgroundColor, s.color]; };
  const input = document.getElementById('input');
  const words2 = of(p);
  const box = of(input);
  return { kind, words: words2.map(paintIn), box: box.map(paintIn), want: { words: want.words.map(paintIn), box: want.box.map(paintIn) }, raw: { words: words2, box, want } };
}

/* In the page: the colour a reply's link is drawn in and the page's link colour (a probe in the log drawn in the
   theme's variable), and the theme's own link colour with the lift its ground's lightness gives, the colour the panel
   draws a link in. */
function readLinks() {
  const paintIn = (css) => { const c = document.createElement('canvas'); c.width = 1; c.height = 1; const x = c.getContext('2d'); x.fillStyle = css; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const log = document.getElementById('log');
  const link = [...log.querySelectorAll('.msg.reply .md a[href]')].filter((a) => !a.classList.contains('conv-link')).pop();
  const probe = document.createElement('span');
  probe.style.color = 'var(--vscode-textLink-foreground)';
  log.append(probe);
  const page = getComputedStyle(probe).color;
  probe.remove();
  const theme = getComputedStyle(document.documentElement).getPropertyValue('--vscode-textLink-foreground').trim();
  const ground = paintIn(getComputedStyle(document.body).backgroundColor);
  /* The ground's lightness in Oklab, and the white the panel mixes into a middling dark ground to lift it. */
  const lin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = ground.slice(0, 3).map(lin);
  const L = 0.2104542553 * Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) + 0.7936177850 * Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    - 0.0040720468 * Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lift = clamp((L - 0.245) * 8, 0, 0.3) * clamp((0.6 - L) * 20, 0, 1);
  const raw = paintIn(theme);
  const want = [...raw.slice(0, 3).map((c) => Math.round((c + 255 * lift) / (1 + lift))), 255];
  return { lightness: L, lift, theme: raw, want, link: link ? paintIn(getComputedStyle(link).color) : null, page: paintIn(page) };
}

/* In the page, with the log `width` pixels wide (0: as it is): where the first word of the reply that starts with
   FIRST sits under the reply's words' top, and where it sits in the same paragraph with a box of the time line's lines
   at its start, its baseline on the time line's last one, as Claude Code Plus puts its stamp there. */
function readTimeLine([first, width]) {
  const log = document.getElementById('log');
  const was = log.style.maxWidth;
  if (width) log.style.maxWidth = `${width}px`;
  const reply = [...log.querySelectorAll(':scope > .msg.reply.tl')].filter((r) => r.textContent.includes(first)).pop();
  const meta = reply && reply.querySelector(':scope > .meta');
  const stamp = meta && meta.querySelector('.stamp');
  const p = reply && reply.querySelector(':scope > .md > p');
  if (!reply || !stamp || !p) { log.style.maxWidth = was; return null; }
  const text = [...p.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
  const wordAt = (node) => { const r = document.createRange(); r.setStart(node, 0); r.setEnd(node, 1); return r.getBoundingClientRect(); };
  const mark = document.createElement('span');
  mark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  stamp.append(mark);
  const sb = stamp.getBoundingClientRect();
  const base = mark.getBoundingClientRect().top;
  mark.remove();
  const ps = getComputedStyle(p);
  const lineOf = parseFloat(getComputedStyle(stamp).lineHeight);
  const out = { width: log.clientWidth, stampHeight: sb.height, stampLine: lineOf, wrapped: sb.height > lineOf * 1.5, actual: wordAt(text).top - p.getBoundingClientRect().top, actualX: wordAt(text).left - p.getBoundingClientRect().left };
  /* The reference: a paragraph as wide as p in its type and line, starting with an inline box as high as the stamp, its
     baseline where the stamp's last line has it, as wide as the stamp with the room after it. */
  const ref = document.createElement('p');
  ref.style.cssText = `position:absolute;visibility:hidden;margin:0;padding:0;width:${p.clientWidth}px;font:${ps.font};line-height:${ps.lineHeight};letter-spacing:${ps.letterSpacing}`;
  const box = document.createElement('span');
  box.style.cssText = `display:inline-block;vertical-align:baseline;width:${sb.width}px;margin-right:${getComputedStyle(stamp).marginInlineEnd};font-size:0;line-height:0;padding-bottom:${sb.bottom - base}px`;
  const above = document.createElement('span');
  above.style.cssText = `display:block;height:${base - sb.top}px`;
  const foot = document.createElement('span');
  foot.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  box.append(above, foot);
  const word = document.createTextNode(text.textContent.trim());
  ref.append(box, word);
  reply.querySelector(':scope > .md').append(ref);
  out.reference = wordAt(word).top - ref.getBoundingClientRect().top;
  out.referenceX = wordAt(word).left - ref.getBoundingClientRect().left;
  ref.remove();
  log.style.maxWidth = was;
  return out;
}

/* In the page: the last two replies of stopped turns: for each, its Copy and Bookmark row, the room the page gives the
   row, whether its buttons show, the row's height and margins, and where the next row starts under the reply's
   words. */
function readStopped(words) {
  const log = document.getElementById('log');
  return [...log.querySelectorAll(':scope > .msg.reply')].filter((r) => r.textContent.includes(words)).slice(-2).map((r) => {
    const acts = r.querySelector(':scope > .reply-acts');
    const md = r.querySelector(':scope > .md');
    const next = r.nextElementSibling;
    const s = acts ? getComputedStyle(acts) : null;
    const buttons = acts ? [...acts.querySelectorAll(':scope > .reply-act')] : [];
    return {
      room: r.dataset.actsRoom || '', last: r.classList.contains('last-reply'), acts: !!acts, buttons: buttons.length,
      shown: buttons.map((b) => getComputedStyle(b).opacity), height: acts ? acts.getBoundingClientRect().height : null,
      marginTop: s && s.marginTop, top: s && s.top, marginBottom: s && s.marginBottom,
      next: next ? next.className : '', nextUnder: next && md ? next.getBoundingClientRect().top - md.getBoundingClientRect().bottom : null,
    };
  });
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const kindOf = (name) => (/High Contrast/.test(name) ? 'vscode-high-contrast' : /Light/.test(name) ? 'vscode-light' : 'vscode-dark');
  const c = await common.open(t, 'reply-body', { CLAUDE_STAND_IN_PROFILE: 'claude-reply-body' });
  if (!c) return;
  const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
  const same = (x, y) => Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) <= 1);
  const wear = async (name) => {
    await theme(name);
    return !!(await until(async () => (await c.f.evaluate((k) => document.body.classList.contains(k), kindOf(name))) || null, 15000, 200));
  };
  try {
    await wear('Default Dark Modern');
    await c.send('[turn:claude-reply-body]');
    const ended = await c.ended(LAST_LINE);
    if (!check(!!ended, "the message plays the stand-in's turn, and its reply is drawn once the turn ends", await c.state().catch(() => null))) return;
    common.drewCleanly(check, ended, 'the reply');

    // RB1. Selected words, in the reply and in the message box.
    for (const name of ['Default Dark Modern', 'Default Light Modern', 'Default High Contrast']) {
      check(await wear(name), `${name}: the page wears the theme`);
      await c.f.fill('#input', 'Selected words in the box');
      await c.f.focus('#input');
      await c.f.evaluate(() => { const i = document.getElementById('input'); i.setSelectionRange(0, i.value.length); });
      const s = await c.f.evaluate(readSelection, 'Words to select');
      if (!check(!!s, `${name}: the reply's paragraph is on the page`, s)) continue;
      check(same(s.words[0], s.want.words[0]) && same(s.words[1], s.want.words[1]), `${name}: a reply's selected words are in the colours the panel works out from the theme`, s);
      check(same(s.box[0], s.want.box[0]) && same(s.box[1], s.want.box[1]), `${name}: the message box's selected words are in the colours the panel gives them`, s);
      const last = await c.f.evaluate(() => { const r = [...document.querySelectorAll('#log .msg.reply')].pop(); if (r) r.scrollIntoView({ block: 'center' }); return !!r; });
      check(last, `${name}: the reply is in view`);
      await c.f.evaluate((w) => { const p = [...document.querySelectorAll('#log .msg.reply .md > p')].filter((e) => e.textContent.includes(w)).pop(); const r = document.createRange(); r.selectNodeContents(p); const x = getSelection(); x.removeAllRanges(); x.addRange(r); }, 'Words to select');
      if (name === 'Default Dark Modern') {
        await shot('claude-reply-body-01-select-dark', { features: ['claude-reply-body'], part: common.EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern: the reply "BODY-FIRST", then the paragraph "Words to select, with a link and the address https://example.org/page in them." selected on a muted dark blue fill, its words near white, then "BODY-LAST closes the reply.". Not: a bright blue selection fill, the selected words in the link blue on the fill.' });
      } else if (name === 'Default Light Modern') {
        await shot('claude-reply-body-02-select-light', { features: ['claude-reply-body'], part: common.EDITOR,
          expect: 'The same reply in Light Modern: the paragraph "Words to select, ..." selected on a solid mid blue fill, its words white. Not: a pale blue fill with dark words.' });
      } else {
        await shot('claude-reply-body-03-select-hc', { features: ['claude-reply-body'], part: common.EDITOR,
          expect: 'The same reply in Default High Contrast: the paragraph "Words to select, ..." selected in the theme\'s editor selection colours, a white fill with black words. Not: a blue fill.' });
      }
      await c.f.evaluate(() => getSelection().removeAllRanges());
      await c.f.fill('#input', '');
    }

    // RB2. Links: lifted once on a middling dark ground, and in the theme's own colour on a darker one.
    for (const name of ['Monokai', 'Default Dark Modern']) {
      check(await wear(name), `${name}: the page wears the theme`);
      const l = await c.f.evaluate(readLinks);
      if (name === 'Monokai') check(l.lift > 0.05, 'Monokai: its editor ground is middling dark, so the panel lifts its links on it', l);
      else check(l.lift === 0, 'Dark Modern: its editor ground is too dark for a lift', l);
      check(!!l.link && same(l.link, l.want), `${name}: a reply's link is in the theme's link colour lifted once by the ground's white`, l);
      check(same(l.page, l.want), `${name}: the page's link colour, which its other links are drawn in, is the same`, l);
      if (name === 'Monokai') {
        await c.f.evaluate(() => { const r = [...document.querySelectorAll('#log .msg.reply')].pop(); if (r) r.scrollIntoView({ block: 'center' }); });
        await pointerAway(page, c.f, until);
        await shot('claude-reply-body-04-links-monokai', { features: ['claude-reply-body'], part: common.EDITOR,
          expect: 'The reply in Monokai: "a link" and "https://example.org/page" in a blue a little lighter than the theme\'s link blue, with no underline. Not: the two in different blues.' });
      }
    }

    // RB3. The time line: one line on the wide page, wrapped on a narrow one.
    await wear('Default Dark Modern');
    let wrapped = null;
    for (const width of [0, 280, 230, 190]) {
      const x = await c.f.evaluate(readTimeLine, [FIRST, width]);
      if (!check(!!x, `the reply ${FIRST} has its time line and first paragraph`, x)) break;
      if (width === 0) check(!x.wrapped && near(x.actual, x.reference) && near(x.actualX, x.referenceX), "on the wide page the time line takes one line and the reply's first word sits as it does after the stamp at the start of its paragraph, 0.7 of the stamp's type after it", x);
      else if (x.wrapped && !wrapped) {
        wrapped = x;
        check(near(x.actual, x.reference), `with the log ${x.width}px wide the time line wraps and the reply's first word sits as it does after the stamp at the start of its paragraph`, x);
      }
    }
    check(!!wrapped, 'the time line wraps on a narrow log', wrapped);

    // RB4. Twice, a turn is stopped while its reply is being written.
    for (const round of [1, 2]) {
      const before = await c.f.evaluate(() => document.querySelectorAll('#log .interrupted-row').length);
      await c.send('[turn:claude-reply-body] stop');
      const writing = await until(async () => (await c.f.evaluate((w) => [...document.querySelectorAll('#log .msg.reply')].filter((r) => r.textContent.includes(w)).length, STOPPED)) >= round || null, 30000, 200);
      if (!check(!!writing, `stop ${round}: the reply is drawn while the turn runs`)) break;
      await c.f.click('#stop');
      const done = await until(async () => {
        const v = await c.f.evaluate(() => ({ n: document.querySelectorAll('#log .interrupted-row').length, status: document.body.dataset.status || '' }));
        return v.n > before && v.status === 'idle' ? v : null;
      }, 30000, 200);
      if (!check(!!done, `stop ${round}: Stop ends the turn with an Interrupted row`)) break;
    }
    await pointerAway(page, c.f, until);
    const rows = await c.f.evaluate(readStopped, STOPPED);
    const [early, late] = rows.length === 2 ? rows : [null, rows[0] || null];
    check(!!late && late.acts && late.buttons === 2, 'the last stopped turn\'s reply has Copy and Bookmark under it', late);
    check(!!late && late.room === 'last-later' && late.last && late.shown.every((o) => o === '1'), 'they show at rest under it, as under the resting turn\'s last reply that a row follows', late);
    check(!!late && near(late.height, 24) && late.marginTop === '3px' && late.marginBottom === '5px' && /interrupted-row/.test(late.next) && near(late.nextUnder, 32),
      'their row is 24px high, 3px under the words, and its Interrupted row 5px under it', late);
    check(!!early && early.acts && early.room === 'in-turn' && !early.last && early.shown.every((o) => o === '0'), 'an earlier stopped turn\'s reply has them too, hidden at rest', early);
    check(!!early && near(early.height, 20) && early.top === '-3px' && /interrupted-row/.test(early.next) && near(early.nextUnder, 20),
      'there their row is 20px high, 3px into the words\' line, and its Interrupted row 3px under it', early);
    await c.f.evaluate(() => { const r = [...document.querySelectorAll('#log .interrupted-row')].pop(); if (r) r.scrollIntoView({ block: 'end' }); });
    await pointerAway(page, c.f, until);
    await shot('claude-reply-body-05-stopped', { features: ['claude-reply-body'], part: common.EDITOR,
      expect: 'Two turns, each the message "[turn:claude-reply-body] stop", the reply "STOPPED-WORDS the reply had got this far when the turn was stopped." and a row "Interrupted" with a hollow dot. Under the last reply Copy (two squares) and Bookmark show with the pointer away; under the earlier one they do not show. Not: the last reply without its two buttons, a time and figures line under either reply.' });
    common.drewCleanly(check, await c.state().catch(() => null), 'the stopped turns');
  } finally {
    await c.close();
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readSelection, readLinks, readTimeLine, readStopped };
