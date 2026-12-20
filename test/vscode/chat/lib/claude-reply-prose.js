// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code reply's markdown on its chat page as the Claude Code panel's new look draws it
 * (media/claude-reply-prose.css), for test/vscode/chat/run.js on the stand-in claude program (the turn of
 * helper/stand-in-turns/claude-reply-prose.js), in Dark Modern, Light Modern and Default High Contrast:
 *   the words in the panel's reading ink, the headings bold in its strong ink, each smaller than the one before, the
 *       last bigger than the words and none twice their size, on lines with room between them, bold words in the strong
 *       ink;
 *   no block over the next and no room between blocks taller than a line, as much over a table as over a code block
 *       and after it;
 *   a list's words in far enough for its marks, its items no more than a line apart;
 *   code in a line with as much room at each side, round corners, on a fill;
 *   a link with no line under it outside a high contrast theme, one in it;
 *   a code block in a thin edge, its code a little in and not cut short, its copy button inside it at its top right and
 *       not over the code, its mark in the quiet ink with the pointer off it and in the panel's text colour under the
 *       pointer, named Copy code to clipboard for a screen reader.
 * Colours are compared as the page resolves the panel's inks; lengths that should match within half a pixel. The theme
 * and the tab are put back as they were.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const { LAST_LINE } = require('../helper/stand-in-turns/claude-reply-prose');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

/* In the page: the parts of the last reply, with their computed styles and places, and the panel's inks resolved. */
function readProse() {
  const reply = [...document.querySelectorAll('#log .msg.reply')].pop();
  const md = reply ? reply.querySelector('.md') : null;
  if (!md) return null;
  const ink = (v) => { const p = document.createElement('span'); p.style.color = `var(${v})`; md.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const probe = document.createElement('div');
  probe.style.cssText = 'position: absolute; visibility: hidden; border-top: 1px solid';
  md.appendChild(probe);
  const hair = parseFloat(getComputedStyle(probe).borderTopWidth);
  probe.remove();
  const box = (e) => (e ? e.getBoundingClientRect() : null);
  const kids = [...md.children];
  const of = (sel) => md.querySelector(sel);
  const gap = (a, b) => (a && b ? box(b).top - box(a).bottom : null);
  const cs = (e) => (e ? getComputedStyle(e) : null);
  const h = ['h1', 'h2', 'h3'].map((t) => { const e = of(`:scope > ${t}`); const c = cs(e); return e ? { size: parseFloat(c.fontSize), weight: c.fontWeight, line: parseFloat(c.lineHeight), color: c.color } : null; });
  const p = kids.find((e) => e.tagName === 'P');
  const ul = of(':scope > ul');
  const ol = of(':scope > ol');
  const table = of(':scope > .md-table');
  const code = of(':scope > .code');
  const last = kids[kids.length - 1];
  const lis = ul ? [...ul.children] : [];
  const strong = of('strong');
  const inline = p ? p.querySelector('code') : null;
  const link = p ? p.querySelector('a') : null;
  const pre = code ? code.querySelector('pre') : null;
  const copy = code ? code.querySelector(':scope > .copy') : null;
  const chat = parseFloat(cs(md).fontSize);
  /* Whether the copy button lies over any of the code's words: the boxes of its text alone, not of the elements that
     hold it. */
  const overText = (() => {
    if (!copy || !pre) return false;
    const c = box(copy), walk = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT), r = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.data.trim()) continue;
      r.selectNodeContents(n);
      if ([...r.getClientRects()].some((x) => x.width > 0 && Math.min(x.right, c.right) - Math.max(x.left, c.left) > 0.5 && Math.min(x.bottom, c.bottom) - Math.max(x.top, c.top) > 0.5)) return true;
    }
    return false;
  })();
  return {
    chat, line: p ? parseFloat(cs(p).lineHeight) : null, hair, read: ink('--cc-ink-read'), primary: ink('--cc-primary'), quiet: ink('--cc-quiet'), strongInk: ink('--cc-ink-strong'), dark: document.body.classList.contains('vscode-dark'),
    hc: document.body.classList.contains('vscode-high-contrast'),
    pColor: cs(p) && cs(p).color, liColor: lis[0] ? cs(lis[0]).color : null, h,
    strong: strong ? { weight: cs(strong).fontWeight, color: cs(strong).color } : null,
    gaps: { h1h2: gap(of(':scope > h1'), of(':scope > h2')), h2h3: gap(of(':scope > h2'), of(':scope > h3')), h3p: gap(of(':scope > h3'), p), pul: gap(p, ul), ulol: gap(ul, ol),
      oltable: gap(ol, table), tablecode: gap(table, code), codelast: gap(code, last) },
    list: ul && lis[0] ? { inset: box(lis[0]).left - box(ul).left, between: lis[1] ? box(lis[1]).top - box(lis[0]).bottom : null } : null,
    inline: inline ? { padding: cs(inline).padding, pad: [cs(inline).paddingTop, cs(inline).paddingRight, cs(inline).paddingBottom, cs(inline).paddingLeft].map(parseFloat),
      radius: parseFloat(cs(inline).borderTopLeftRadius), height: box(inline).height, fill: cs(inline).backgroundColor } : null,
    link: link ? { line: cs(link).textDecorationLine } : null,
    pre: pre ? { edge: parseFloat(cs(pre).borderTopWidth), style: cs(pre).borderTopStyle, padLeft: parseFloat(cs(pre).paddingLeft), size: parseFloat(cs(pre).fontSize),
      cut: pre.scrollWidth > pre.clientWidth + 1 } : null,
    copy: copy && code ? { top: box(copy).top - box(code).top, right: box(code).right - box(copy).right, width: box(copy).width, overText, name: copy.getAttribute('aria-label'), color: getComputedStyle(copy).color,
      pointed: copy.matches(':hover') } : null,
  };
}

/* In the page: the last reply's code block's copy button, whether the pointer is on it, its colour, and the panel's
   quiet ink and text colour resolved. */
function readCopy() {
  const md = [...document.querySelectorAll('#log .msg.reply .md')].pop();
  const btn = md ? md.querySelector(':scope > .code > .copy') : null;
  if (!btn) return null;
  const ink = (v) => { const p = document.createElement('span'); p.style.color = `var(${v})`; md.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  return { pointed: btn.matches(':hover'), copied: btn.classList.contains('copied'), color: getComputedStyle(btn).color, quiet: ink('--cc-quiet'), primary: ink('--cc-primary') };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call, check, shot } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (tid) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', tid);
  const c = await common.open(t, 'prose');
  if (!c) return;
  const near = (a, b) => SP.near(a, b, PX);
  /* The look's picture, its name written out for each theme. */
  const take = (key, opts) => (key === 'dark' ? shot('claude-reply-prose-dark', opts)
    : key === 'light' ? shot('claude-reply-prose-light', opts) : shot('claude-reply-prose-hc', opts));
  try {
    await theme('Default Dark Modern');
    await c.send('[turn:claude-reply-prose]');
    const ended = await c.ended(LAST_LINE.slice(0, 15));
    if (!check(!!ended, "the message plays the stand-in's turn, and its reply is drawn once the turn ends", await c.state().catch(() => null))) return;
    const looks = [['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'hc']];
    for (const [name, key] of looks) {
      await theme(name);
      const want = key === 'hc' ? 'vscode-high-contrast' : key === 'light' ? 'vscode-light' : 'vscode-dark';
      await t.until(async () => (await c.f.evaluate((k) => document.body.classList.contains(k), want)) || null, 15000, 200);
      await pointerAway(t.page, c.f, t.until);
      const r = await c.f.evaluate(readProse);
      if (!check(!!r, `${name}: the reply's markdown is on the page`, r)) continue;
      const E = r.chat;
      check(r.pColor === r.read && r.liColor === r.read, `${name}: a paragraph and a list item are in the panel's reading ink`, r);
      const [h1, h2, h3] = r.h;
      check(r.h.every((x) => x && Number(x.weight) >= 600 && x.color === r.strongInk && x.line >= x.size * 1.15 && x.line <= x.size * 1.7)
        && h1.size > h2.size + 0.5 && h2.size > h3.size + 0.5 && h3.size > E + 0.5 && h1.size < 2 * E,
        `${name}: headings bold in the strong ink, each smaller than the one before, the last bigger than the words, none twice their size, on lines with room between them`, r.h);
      check(!!r.strong && Number(r.strong.weight) >= 600 && r.strong.color === r.strongInk, `${name}: bold words in the strong ink`, r.strong);
      const g = r.gaps;
      const L = r.line;
      check(L > 0 && Object.values(g).every((v) => typeof v === 'number' && v >= -tol(0.5) && v <= L) && Math.abs(g.oltable - g.tablecode) <= tol(1) && Math.abs(g.tablecode - g.codelast) <= tol(1),
        `${name}: no block over the next and no room between blocks taller than a line, as much over a table as over a code block and after it`, { gaps: g, line: L });
      check(!!r.list && r.list.inset >= E && r.list.inset <= 3 * E && r.list.between >= 0 && r.list.between <= L, `${name}: a list's words in far enough for its marks, its items no more than a line apart`, r.list);
      const ip = r.inline ? r.inline.pad : [];
      check(!!r.inline && near(ip[1], ip[3]) && ip[1] > 0 && ip[1] <= E * 0.6 && near(ip[0], ip[2]) && r.inline.radius > 0 && r.inline.radius <= r.inline.height / 2 && r.inline.fill !== 'rgba(0, 0, 0, 0)',
        `${name}: code in a line with as much room at each side, round corners, on a fill`, r.inline);
      check(!!r.link && r.link.line === (key === 'hc' ? 'underline' : 'none'), `${name}: a link ${key === 'hc' ? 'has' : 'has no'} line under it at rest`, r.link);
      check(!!r.pre && r.pre.edge >= r.hair - 0.02 && r.pre.edge <= 2 && r.pre.style === 'solid' && r.pre.padLeft >= r.pre.size * 0.4 && r.pre.padLeft <= r.pre.size * 1.5 && !r.pre.cut,
        `${name}: a code block has a thin edge and its code a little in, not cut short`, r.pre);
      check(!!r.copy && r.copy.top >= -tol(0.5) && r.copy.right >= -tol(0.5) && r.copy.top <= E && r.copy.right <= E && !r.copy.overText && r.copy.name === 'Copy code to clipboard' && !r.copy.pointed && r.copy.color === r.quiet,
        `${name}: the copy button inside the block at its top right, not over the code, with the pointer off it in the quiet ink, named Copy code to clipboard`, { copy: r.copy, quiet: r.quiet });
      await c.f.evaluate(() => { const x = [...document.querySelectorAll('#log .msg.reply')].pop(); if (x) x.scrollIntoView({ block: 'start' }); });
      await take(key, { features: ['claude-reply-prose'], part: common.EDITOR,
        expect: `A Claude Code chat tab in ${name} with one reply: three headings, "Prose heading one" largest, "Prose heading two" smaller, "Prose heading three" a little larger than the text, all semi-bold and a touch brighter (darker in a light theme) than the text, close together; a paragraph with "strong words" in semi-bold, "inline code" in a small rounded fill and "a link" in the link colour${key === 'hc' ? ' underlined' : ' with no underline'}, followed by an arrow-out-of-a-box mark; a bulleted list a little under it with a nested item, a numbered list, a small table in a rounded box, a code block in a rounded box with a thin edge${key === 'light' ? '' : key === 'hc' ? ' in the contrast colour' : ' that may be hard to see'} holding the one line "print("PROSE-CODE")", with no language name over it as a block of one line has none, and a copy mark of two squares at its right in a grey fainter than the words, the front one at the top left, then the line "${LAST_LINE}". No heading as large as twice the text, no gap between blocks taller than a line, no red error card.` });
      await c.f.locator('#log .msg.reply .md > .code > .copy').last().hover();
      const lit = await t.until(async () => { const x = await c.f.evaluate(readCopy); return x && x.pointed ? x : null; }, 5000, 200);
      check(!!lit && !lit.copied && lit.color === lit.primary, `${name}: under the pointer the copy button's mark is in the panel's text colour`, lit || await c.f.evaluate(readCopy));
      await pointerAway(t.page, c.f, t.until);
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readProse };
