// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lists and fenced code of a message you typed on a Claude Code page, as the Claude Code panel's new look draws
 * them (chat/media/claude-user-marks.js, claude-user-marks.css, chat.js userWords), for test/vscode/chat/run.js on the
 * stand-in claude program (lib/t3-replies-common.js). One message with two list items and a block of Python, in a
 * dark, a light and a high contrast theme:
 *   UM1 every character of the message is kept as typed;
 *   UM2 each list item's - is drawn as a dot in the text colour, its own mark not seen;
 *   UM3 the block is as wide as the message's words, 4px above and below them, 4px and 8px inside a 6px corner, in the
 *       code font at nine tenths of the chat font on a line a pixel under one and a half of it, as high as its two
 *       lines, on the text colour a tenth (light 7%, high contrast none) of the way into nothing, which a high contrast
 *       theme edges in its border colour; no backquote of its fences takes room;
 *   UM4 py, the language its fence names, is at the block's top right inside its padding, in the quiet ink three
 *       quarters (light three fifths) of the way to the strong one, at the size of a time.
 * Colours are compared as the page resolves the theme's variables, sizes to 0.5px. The theme is put back.
 */
const common = require('./t3-replies-common');

const THEMES = [['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'hc']];
const WORDS = ['Reply with the single word MARKS', '- one', '- two', '```py', 'x = 1', 'y = 2', '```'].join('\n');

/* In the page: your message's words, its list items' marks, its block, the block's language and fences, with the
   colours and sizes the theme's variables resolve to. */
function readMarks() {
  const theme = document.body.classList.contains('vscode-high-contrast') ? 'hc' : document.body.classList.contains('vscode-light') ? 'light' : 'dark';
  const rect = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width, height: b.height }; };
  const m = [...document.querySelectorAll('#log > .msg.user')].pop();
  if (!m) return { theme, msg: null };
  const bubble = m.querySelector('.bubble');
  const probe = (css) => {
    const p = document.createElement('span');
    p.style.cssText = `position:absolute;visibility:hidden;${css}`;
    m.append(p);
    const s = getComputedStyle(p);
    const out = { bg: s.backgroundColor, color: s.color, size: parseFloat(s.fontSize), font: s.fontFamily, outline: s.outlineColor };
    p.remove();
    return out;
  };
  const ink = theme === 'hc' ? '0%' : theme === 'light' ? '7%' : '10%';
  const quiet = theme === 'light' ? '60%' : '75%';
  const bs = getComputedStyle(bubble);
  const block = bubble.querySelector('.user-code-block');
  const k = block && getComputedStyle(block);
  const lang = block && block.querySelector('.user-code-lang');
  const ls = lang && getComputedStyle(lang);
  return {
    theme,
    words: bubble.textContent,
    bubble: { rect: rect(bubble), padLeft: parseFloat(bs.paddingLeft), padRight: parseFloat(bs.paddingRight) },
    bullets: [...bubble.querySelectorAll('.user-bullet')].map((b) => ({ text: b.textContent, color: getComputedStyle(b).color,
      dot: getComputedStyle(b, '::before').content, dotColor: getComputedStyle(b, '::before').color, width: rect(b).width })),
    block: block ? { rect: rect(block), display: k.display, bg: k.backgroundColor, outline: k.outlineColor, outlineWidth: parseFloat(k.outlineWidth),
      pad: [k.paddingTop, k.paddingRight, k.paddingBottom, k.paddingLeft].map(parseFloat), margin: [parseFloat(k.marginTop), parseFloat(k.marginBottom)],
      radius: parseFloat(k.borderTopLeftRadius), size: parseFloat(k.fontSize), line: parseFloat(k.lineHeight), font: k.fontFamily,
      codes: block.querySelectorAll('code').length,
      marks: [...block.querySelectorAll('.user-code-mark')].map((x) => ({ text: x.textContent, size: parseFloat(getComputedStyle(x).fontSize), width: rect(x).width })) } : null,
    lang: lang ? { text: lang.textContent.replace(/`/g, ''), rect: rect(lang), color: ls.color, size: parseFloat(ls.fontSize), float: ls.cssFloat } : null,
    want: {
      fg: probe('color:var(--at-fg)').color,
      fill: probe(`background:color-mix(in srgb, var(--at-fg) ${ink}, transparent)`).bg,
      mono: probe('font-family:var(--mono)').font,
      code: probe('font-size:calc(var(--vscode-chat-font-size, 13px) * 0.9)').size,
      chat: probe('font-size:var(--vscode-chat-font-size, 13px)').size,
      meta: probe('font-size:calc(var(--vscode-chat-font-size, 13px) * 0.85)').size,
      quiet: probe(`color:color-mix(in oklab, var(--at-ink-quiet) ${quiet}, var(--at-ink-strong))`).color,
      edge: probe('outline:1px solid var(--vscode-contrastBorder, transparent)').outline,
    },
  };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'user-marks');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const read = () => c.f.evaluate(readMarks);
  const when = (ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.5;
  try {
    await c.send(WORDS);
    check(!!(await c.ended('MARKS')), 'the stand-in answers a message with a list and a block', await c.state().catch(() => null));
    for (const [name, tag] of THEMES) {
      await theme(name);
      const r = await when((x) => x.theme === tag && x.block && x.lang);
      if (!check(!!r, `${tag}: your message has its list items and its block`, r || await read())) continue;
      const { block: b, lang: g, want: w } = r;
      // UM1. As typed.
      check(r.words === WORDS, `${tag}: every character of the message is kept as typed`, { words: r.words });
      // UM2. Dots.
      check(r.bullets.length === 2 && r.bullets.every((x) => x.text === '-' && x.color === 'rgba(0, 0, 0, 0)' && x.dot === '"•"' && x.dotColor === w.fg && x.width > 0),
        `${tag}: each list item's - is a dot in the text colour ${w.fg}, the - itself not seen`, r.bullets);
      // UM3. The block.
      const inner = r.bubble.rect.width - r.bubble.padLeft - r.bubble.padRight;
      check(b.display === 'inline-block' && near(b.rect.width, inner), `${tag}: the block is as wide as the message's words (${b.rect.width.toFixed(1)}px of ${inner.toFixed(1)}px)`, { block: b.rect, bubble: r.bubble });
      check(b.pad.every((x, i) => near(x, [4, 8, 4, 8][i])) && b.margin.every((x) => near(x, 4)) && near(b.radius, 6),
        `${tag}: it is 4px and 8px inside a 6px corner, 4px above and below the words (${b.pad.join('/')}; ${b.margin.join('/')}; ${b.radius})`, b);
      check(b.font === w.mono && near(b.size, w.code) && near(b.line, Math.max(w.chat * 1.5 - 1, b.size * 1.3)),
        `${tag}: it is in the code font at ${w.code}px on a ${(w.chat * 1.5 - 1).toFixed(1)}px line`, { font: b.font, size: b.size, line: b.line, want: w });
      check(near(b.rect.height, 2 * b.line + 8), `${tag}: it is as high as its two lines and its padding (${b.rect.height.toFixed(1)}px)`, b);
      check(b.bg === w.fill, `${tag}: it is filled with ${w.fill}`, { bg: b.bg, want: w.fill });
      if (tag === 'hc') check(b.outline === w.edge && near(b.outlineWidth, 1), `${tag}: it is edged in the theme's border colour ${w.edge}`, { outline: b.outline, want: w.edge });
      check(b.codes === 0 && b.marks.length === 3 && b.marks.every((x) => x.size === 0 && x.width === 0), `${tag}: no backquote of its fences takes room, and nothing in it is code in backquotes`, b.marks);
      // UM4. The language.
      check(g.text === 'py' && g.float === 'right' && near(g.rect.right, b.rect.right - 8) && near(g.rect.top, b.rect.top + 4),
        `${tag}: py is at the block's top right, inside its padding`, { lang: g, block: b.rect });
      check(g.color === w.quiet && near(g.size, w.meta), `${tag}: py is in the quiet ink ${w.quiet} at ${w.meta}px`, { lang: g, want: w });
      const look = { features: ['claude-user-marks'], part: common.EDITOR,
        expect: `A Claude Code chat tab in a ${tag === 'hc' ? 'high contrast' : tag} theme: your message "Reply with the single word MARKS" in its box, then two lines "one" and "two" each after a round dot, then a block across the box with a faint fill${tag === 'hc' ? ' and a thin light edge' : ''} holding "x = 1" and "y = 2" in the code font, with a small grey "py" at its top right; the reply MARKS under it. No dash before one or two, no backquotes and no "py" line above the code.` };
      if (tag === 'dark') await shot('claude-user-marks-01-dark', look);
      else if (tag === 'light') await shot('claude-user-marks-02-light', look);
      else await shot('claude-user-marks-03-hc', look);
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readMarks, WORDS };
