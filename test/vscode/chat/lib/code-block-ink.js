// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's code block on a Claude Code page and on an OpenCode page, as the Claude Code panel's new look draws it, for
 * test/vscode/chat/run.js: its plain text in the editor's text colour rather than the page's, and its code in the kinds
 * and colours of a change's lines (span.cc-code-<kind>, none of highlight.js's own classes), at 0.9 of the reply's
 * size. The Claude Code conversation runs on the stand-in claude program (helper/stand-in-turns/code-block-ink.js),
 * the OpenCode one on the fake backend's page-code turn (chat/test/vscode/fake-backend.js). Each is read in the Dark
 * 2026, Light 2026 and both high contrast themes; Dark 2026 gives the editor's text a colour of its own beside the
 * page's, so there the two differ. Then, in Dark 2026, on each page: the code block's copy button holds the panel's
 * copy icon, two squares in lines 1.25 wide, 16px, and takes it back after its tick; your one-line message's box has
 * 7px over and under its words inside a 1px edge and 11px after them, and its words start 12px in, past the 3px bar,
 * where the panel's 1px edge and 11px start them, so it is its line, as tall as a line with a box of the time's type on
 * its baseline (taller than the others in some fonts), and 16px tall, on the panel's fill under the blue (the colours
 * compared as the page resolves them, to the sixth decimal place); and with the page 262px wide the row under the
 * message box has no room between its lines and a 4px break before the buttons' line. The copy puts the block's text on
 * the clipboard without the line break at its end, as the panel copies a block; the clipboard is put back after. Next,
 * on each page, a reply's image at a relative path is a link that opens the file (reply-image-path.js). Then, with the
 * page 346px wide, a reply's long Python line breaks where the Claude Code panel breaks it (chat.js codeGlue): on the
 * Claude Code page "return sum(item.amount" stays on the first line and "for item in items)" goes on under the hooked
 * arrow (helper/stand-in-turns/code-block-wrap.js), and on both pages no part of a code line that the page holds
 * together is broken; on the Claude Code page a deeply indented line starts its first name on its first row, after
 * the whole indent, even when the name does not fit there, so that no row holds only the indent; and no character of
 * the block is drawn past its edge. Last, on a Codex page 346px wide, a reply's long code line breaks while the block's
 * Wrap button is pressed; with Wrap let go it is one row that the block scrolls sideways, and its text and what Copy
 * puts on the clipboard stay the same; scrolled to its right end, the block has the line's last character inside it,
 * and with Wrap pressed again the line breaks over the rows it took at first, its text unchanged. In a zoomed-out
 * window the lengths may be off by one screen pixel (screen-px.js). The theme the window had is put back at the end.
 */
const C = require('./t2-cards');
const SP = require('./screen-px');
const RIP = require('./reply-image-path');
const cx = require('./cx-timeline-rows');

/* A Codex reply's long code line, which a 346px page cannot show in one row. */
const CX_CODE = "total = sum(item.amount for item in items if item is not None and item.amount > 0)  # the order's total";
/* Reads the last reply's code block on a Codex page: whether it has a Wrap button and whether that is pressed, the
   white-space and rows of its line, its text, and whether the block scrolls sideways. */
function readCodexWrap() {
  const code = [...document.querySelectorAll('#log .msg.reply .code')].pop();
  const pre = code && code.querySelector('pre');
  const line = pre && pre.querySelector('code .code-line');
  if (!pre || !line) return null;
  const btn = code.querySelector(':scope > .wrap-code');
  const r = document.createRange();
  r.selectNodeContents(line);
  const tops = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)));
  return { button: !!btn, wrapped: code.classList.contains('wrapped'), pressed: btn ? btn.getAttribute('aria-pressed') : null,
    space: getComputedStyle(line).whiteSpace, rows: tops.size, text: pre.textContent.replace(/\n$/, ''),
    scrolls: pre.scrollWidth > pre.clientWidth + 1, widths: [pre.scrollWidth, pre.clientWidth] };
}
/* Scrolls the last reply's code block on a Codex page to its right end, then reads where its line's first and last
   characters other than spaces are drawn against the inside of the block (its box less its edges and scroll bar):
   `end`, whether the last lies wholly inside it, and `start`, whether the first has gone out of it on the left; and
   `covered`, the class of each of the block's buttons drawn over the last (Wrap and Copy float at its top right). */
function scrollCodexEnd() {
  const pre = [...document.querySelectorAll('#log .msg.reply .code pre')].pop();
  const line = pre && pre.querySelector('code .code-line');
  if (!line) return null;
  const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  const texts = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (/\S/.test(n.data)) texts.push(n);
  if (!texts.length) return null;
  pre.scrollLeft = pre.scrollWidth;
  const charBox = (n, i) => { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); return r.getBoundingClientRect(); };
  const last = texts[texts.length - 1];
  const a = charBox(texts[0], texts[0].data.search(/\S/)), z = charBox(last, last.data.search(/\S\s*$/));
  const left = pre.getBoundingClientRect().left + parseFloat(getComputedStyle(pre).borderLeftWidth), right = left + pre.clientWidth;
  const slack = 0.5 + 1 / window.devicePixelRatio;
  const covered = [...pre.parentElement.querySelectorAll(':scope > button')].filter((b) => {
    const r = b.getBoundingClientRect();
    return Number(getComputedStyle(b).opacity) > 0 && r.left < z.right && r.right > z.left && r.top < z.bottom && r.bottom > z.top;
  }).map((b) => b.className);
  return { scrollLeft: pre.scrollLeft, most: pre.scrollWidth - pre.clientWidth, inside: [left, right], first: [a.left, a.right], last: [z.left, z.right],
    char: last.data.trim().slice(-1), end: z.left >= left - slack && z.right <= right + slack, start: a.right <= left + slack, covered };
}

/* The red, green, blue and alpha of a computed colour, `color(srgb r g b)` or `rgb(r, g, b)` with an alpha or not,
   from 0 to 1; null for anything else. */
function channels(c) {
  const s = String(c || '').trim();
  let m = /^color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([-\d.e]+))?\s*\)$/.exec(s);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  m = /^rgba?\(\s*([-\d.e]+)[,\s]+([-\d.e]+)[,\s]+([-\d.e]+)(?:\s*[,/]\s*([-\d.e]+))?\s*\)$/.exec(s);
  if (m) return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, m[4] === undefined ? 1 : Number(m[4])];
  return null;
}
/* Whether two computed colours are the same to the sixth decimal place of each channel: the page mixes a colour by
   way of its variables and the check by the formula written out, and the two can part in that last place. */
function sameColour(a, b) {
  const x = channels(a), y = channels(b);
  return !!x && !!y && x.every((v, i) => Number.isFinite(v) && Math.abs(v - y[i]) < 1e-5);
}

const MESSAGE = '[turn:code-block-ink] Show the total.';
const WRAP_MESSAGE = "[turn:code-block-wrap] Show the items' total.";
const THEMES = ['Dark 2026', 'Light 2026', 'Default High Contrast', 'Default High Contrast Light'];
/* The theme in which the editor's text colour is not the page's. */
const OWN_INK = 'Dark 2026';

/* What the page shows of its reply's code blocks: each one's language, the colour of its plain text, its size and the
   reply's, how many of highlight.js's classes it has, and its coloured pieces with the colour each is drawn in and the
   colour its kind's variable gives; the editor's and the page's text colours; the theme; whether the extension's
   colours for the theme are set on the page (the body holds --cc-code-declaration once its answer is taken). */
function readInk() {
  const probe = (v) => { const s = document.createElement('span'); s.style.color = v; document.body.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const blocks = [...document.querySelectorAll('#log .msg.reply pre code')].map((b) => {
    const md = b.closest('.md');
    return {
      lang: (/(?:^|\s)language-(\S+)/.exec(b.className) || [])[1] || '', text: b.textContent, plain: getComputedStyle(b).color,
      size: parseFloat(getComputedStyle(b).fontSize), replySize: md ? parseFloat(getComputedStyle(md).fontSize) : 0,
      hljs: b.querySelectorAll('[class*="hljs-"]').length,
      kinds: [...b.querySelectorAll('[class^="cc-code-"]')].map((s) => {
        const kind = s.className.replace(/^cc-code-/, '');
        return { kind, text: s.textContent, color: getComputedStyle(s).color, want: probe(`var(--cc-code-${kind})`) };
      }),
    };
  });
  return { blocks, editor: probe('var(--vscode-editor-foreground)'), page: probe('var(--vscode-foreground)'), agent: document.body.dataset.agent || '',
    theme: document.body.dataset.vscodeThemeId || '', given: !!document.body.style.getPropertyValue('--cc-code-declaration').trim(), status: document.body.dataset.status || '' };
}

/* The parts of a page the Claude Code panel's new look gives shapes of their own: the copy button of the reply's first
   code block (the panel's icon of two squares, or a codicon), your last one-line message's box (its padding, height,
   line and fill, beside the fill the panel's rule gives it as the page resolves it), and the row under the message
   box (the room between its lines, its break before the buttons' line and the tops of its lines). */
function readShapes() {
  const btn = document.querySelector('#log .msg.reply .code > .copy');
  const svg = btn && btn.querySelector('svg.copy-squares');
  const rect = svg && svg.querySelector('rect'), shape = svg && svg.querySelector('path');
  const sb = svg && svg.getBoundingClientRect();
  const box = [...document.querySelectorAll('#log .msg.user:not(.peer):not(.supervisor) .user-box')].pop();
  const cs = box && getComputedStyle(box);
  const words = box && (box.querySelector('.bubble') || box);
  const probe = (v) => { const d = document.createElement('div'); d.style.background = v; (box ? box.parentElement : document.body).append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; };
  const tools = document.getElementById('tools');
  const tc = getComputedStyle(tools), bc = getComputedStyle(tools, '::before');
  const tb = tools.getBoundingClientRect();
  const tops = [...tools.children].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height > 0).map((e) => Math.round(e.getBoundingClientRect().top - tb.top));
  return {
    copy: btn ? { squares: !!svg, codicon: !!btn.querySelector('.codicon'), check: !!btn.querySelector('.codicon-check'), w: sb ? Math.round(sb.width) : 0, h: sb ? Math.round(sb.height) : 0,
      stroke: svg ? svg.getAttribute('stroke-width') : '', caps: svg ? `${svg.getAttribute('stroke-linecap')} ${svg.getAttribute('stroke-linejoin')}` : '',
      rect: rect ? ['x', 'y', 'width', 'height', 'rx'].map((k) => rect.getAttribute(k)).join(' ') : '', path: shape ? shape.getAttribute('d') : '', title: btn.title } : null,
    box: box ? { pad: cs.padding, h: Math.round(box.getBoundingClientRect().height * 2) / 2, line: parseFloat(getComputedStyle(words).lineHeight), bg: cs.backgroundColor,
      pads: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(parseFloat),
      edge: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map(parseFloat),
      first: Math.round(((box.querySelector('.meta') || box).getBoundingClientRect().height) * 2) / 2,
      /* How tall a line of the words is with a box of the time's type on its baseline, as Claude Code Plus draws the time,
         in this window's fonts: a line of the words with such a box, laid out out of sight beside them. */
      stamped: (() => {
        if (!words) return 0;
        const d = document.createElement('div');
        d.style.cssText = `position: absolute; visibility: hidden; left: 0; top: 0; white-space: nowrap; line-height: ${getComputedStyle(words).lineHeight};`;
        const s = document.createElement('span');
        s.style.cssText = 'display: inline-block; font-family: var(--mono); font-size: var(--at-stamp-size); line-height: 1.5; vertical-align: baseline;';
        s.textContent = '00:00:00';
        d.append(s, document.createTextNode(' Hg'));
        words.parentElement.append(d);
        const h = d.getBoundingClientRect().height;
        d.remove();
        return Math.round(h * 2) / 2;
      })(),
      want: probe('color-mix(in srgb, var(--own) 18%, color-mix(in srgb, oklab(from var(--vscode-foreground) max(l, clamp(0, (l - 0.45) * 1000, 0.79)) a b) 10%, var(--page-bg)))'),
      was: probe('color-mix(in srgb, var(--own) 18%, var(--vscode-input-background, var(--page-bg)))') } : null,
    tools: { width: Math.round(tb.width), rowGap: tc.rowGap, pad: [parseFloat(tc.paddingTop), parseFloat(tc.paddingBottom)], brk: bc.content !== 'none' ? bc.height : '', pull: bc.marginBottom,
      lines: [...new Set(tops)].sort((a, b) => a - b), h: Math.round(tb.height * 2) / 2 },
    theme: document.body.dataset.vscodeThemeId || '',
    /* One screen pixel in the page's pixels (screen-px.js), read here as the page runs this function. */
    px: 1 / window.devicePixelRatio,
  };
}
/* How the page draws its replies' code lines. For each line: its text; `rows`, the text of each screen row it takes;
   `long`, whether it is a long line (span.code-long); `held`, how many parts the page keeps unbroken in it
   (span.code-glue, span.code-unbroken); `split`, how many of those are drawn across two rows; and `cut`, how many of
   its non-space characters are drawn past the left or right edge of its block. */
function readWrap() {
  return [...document.querySelectorAll('#log .msg.reply pre code .code-line')].map((line) => {
    const rows = [];
    const parts = new Map();
    const edge = line.closest('pre').getBoundingClientRect();
    let cut = 0;
    let top = null;
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const held = n.parentElement.closest('.code-glue, .code-unbroken');
      for (let i = 0; i < n.nodeValue.length; i++) {
        const ch = n.nodeValue[i];
        if (ch === '\n') continue;
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 1);
        const box = [...r.getClientRects()].pop() || r.getBoundingClientRect();
        if (top === null || box.top > top + 2) { rows.push(''); top = box.top; }
        rows[rows.length - 1] += ch;
        if (ch.trim() && (box.left < edge.left - 0.5 || box.right > edge.right + 0.5)) cut++;
        if (held && line.contains(held)) { if (!parts.has(held)) parts.set(held, new Set()); parts.get(held).add(rows.length - 1); }
      }
    }
    return { text: line.textContent.replace(/\n$/, ''), rows, long: line.classList.contains('code-long'), held: parts.size,
      split: [...parts.values()].filter((s) => s.size > 1).length, cut };
  });
}
/* The rows that the code line containing `marker` would take if the page did not keep its indent together. A copy of
   the line, its span.code-indent unwrapped, is put beside it, read the way readWrap reads a line, and removed; null
   when there is no such line. */
function unheldRows(marker) {
  const line = [...document.querySelectorAll('#log .msg.reply pre code .code-line')].find((l) => l.textContent.includes(marker));
  if (!line) return null;
  const copy = line.cloneNode(true);
  for (const s of copy.querySelectorAll('.code-indent')) s.replaceWith(...s.childNodes);
  line.after(copy);
  const rows = [];
  let top = null;
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    for (let i = 0; i < n.nodeValue.length; i++) {
      if (n.nodeValue[i] === '\n') continue;
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + 1);
      const box = [...r.getClientRects()].pop() || r.getBoundingClientRect();
      if (top === null || box.top > top + 2) { rows.push(''); top = box.top; }
      rows[rows.length - 1] += n.nodeValue[i];
    }
  }
  copy.remove();
  return rows;
}
/* Narrows page `f` to 346px, the width at which the Claude Code panel's code blocks were measured, and waits until the
   code line containing `marker` takes two rows or more; returns what readWrap() reads. */
async function narrowWrap(t, f, marker) {
  await f.evaluate(() => { document.documentElement.style.width = '346px'; document.body.style.width = '346px'; });
  await t.until(async () => { const y = await f.evaluate(readWrap); const l = y.find((z) => z.text.includes(marker)); return l && l.rows.length >= 2 ? y : null; }, 8000, 200);
  await t.sleep(300);
  return f.evaluate(readWrap);
}

/* The tops of the row's lines `lines` step by a button's 26px between lines of a part and by 30px, the 4px break with
   it, once, across the break before the buttons' line, the row as tall as its lines, the break and its padding. */
const footerLines = (x) => x.lines.length >= 2 && x.lines.slice(1).map((v, i) => v - x.lines[i]).every((d) => d === 26 || d === 30)
  && x.lines.slice(1).filter((v, i) => v - x.lines[i] === 30).length === 1 && Math.abs(x.h - (x.lines.length * 26 + 4 + x.pad[0] + x.pad[1])) <= 0.5;

/* Whether your one-line message's box `b` (readShapes().box) is drawn as the panel draws one, one screen pixel being
   `px` page pixels: 7px over and under its words inside a 1px edge and 11px after them, the 3px bar down its left and
   the words 12px in, where the panel's 1px edge and 11px start them; its line as tall as a line with the time's box on
   its baseline, and the box that line, the 14px and its two edges high. */
const boxShape = (b, px = 1) => !!b && SP.near(b.pads[0], 7, px, 0) && SP.near(b.pads[1], 11, px, 0) && SP.near(b.pads[2], 7, px, 0)
  && SP.isEdge(b.edge[0], 1, px) && SP.isEdge(b.edge[2], 1, px) && SP.isEdge(b.edge[3], 3, px) && SP.near(b.edge[3] + b.pads[3], 12, px, 0)
  && b.first >= b.line && SP.near(b.first, b.stamped, px) && SP.near(b.h, b.first + 14 + b.edge[0] + b.edge[2], px);
/* Whether the box `b` lies on the panel's fill under the blue, as the page resolves both colours. */
const boxFill = (b) => !!b && sameColour(b.bg, b.want);
/* Whether the row under the message box breaks `brk` (its ::before's height) before the buttons' line: 4px, or within
   one screen pixel of it in a zoomed-out window. */
const footerBreak = (brk, px = 1) => SP.near(parseFloat(brk), 4, px, 0);

/* The checks of readShapes() on page `f` (`who` names it), in Dark 2026, its theme picked already. `pics` takes its three
   pictures, each named in full where it is called so that chat/ui-features.json's check finds the name. */
async function checkShapes(t, f, who, pics) {
  const { check, until, sleep, call } = t;
  await f.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply pre')][0]; if (b) b.scrollIntoView({ block: 'center' }); });
  let x = await f.evaluate(readShapes);
  check(!!x.copy && x.copy.squares && !x.copy.codicon && x.copy.w === 16 && x.copy.h === 16 && x.copy.stroke === '1.25' && x.copy.caps === 'round round'
    && x.copy.rect === '2.625 2.625 7.75 7.75 1.6' && /^M10\.375 5\.625h1\.4/.test(x.copy.path) && x.copy.title === 'Copy code',
  `${who}: a code block's copy button holds the panel's icon, two squares in lines 1.25 wide with round ends, 16px`, x.copy);
  const pre = await f.evaluate(() => { const b = document.querySelector('#log .msg.reply .code'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 8 }; });
  if (pre) {
    await f.hover('#log .msg.reply .code').catch(() => {});
    await pics.copy({ features: ['code-block-ink'], part: '#workbench\\.parts\\.editor',
      expect: `The Dark 2026 theme, a ${who} reply's code block with the pointer on it: at its top right a small square button whose icon is two squares with round corners drawn in thin lines, the front one over the top left of the one behind, in a grey a little lighter than the code; not a single sheet of paper with a folded corner.` });
  }
  const NOTHING = 'code-block-ink: nothing copied yet';
  const clipWas = await call('return await vscode.env.clipboard.readText();').catch(() => '');
  await call('await vscode.env.clipboard.writeText(arg); return true;', NOTHING).catch(() => {});
  await f.evaluate(() => { const b = document.querySelector('#log .msg.reply .code > .copy'); if (b) b.click(); });
  const ticked = await f.evaluate(readShapes);
  const block = await f.evaluate(() => { const p = document.querySelector('#log .msg.reply .code > pre'); return p ? p.textContent : null; });
  const clip = await until(async () => { const v = await call('return await vscode.env.clipboard.readText();').catch(() => NOTHING); return v !== NOTHING ? v : null; }, 6000, 100);
  check(typeof block === 'string' && !!clip && clip === block.trimEnd() && !/\s$/.test(clip),
    `${who}: the copy puts the block's text on the clipboard without the line break at its end, as the panel copies a block`, { clip, block });
  await call('await vscode.env.clipboard.writeText(arg); return true;', clipWas || '').catch(() => {});
  check(!!ticked.copy && ticked.copy.check && !ticked.copy.squares, `${who}: pressed, it shows its tick`, ticked.copy);
  const back = await until(async () => { const y = await f.evaluate(readShapes); return y.copy && y.copy.squares && !y.copy.check ? y : null; }, 6000, 200);
  check(!!back, `${who}: and after a moment the two squares again`, back ? back.copy : (await f.evaluate(readShapes)).copy);
  x = await f.evaluate(readShapes);
  const b = x.box;
  check(boxShape(b, x.px),
    `${who}: your one-line message's box has 7px over and under its words inside a 1px edge, 11px after them and its words 12px in past its 3px bar, its line as tall as a line with the time's box on its baseline and 16px more`, b);
  check(boxFill(b), `${who}: and lies on the panel's fill, the text colour a tenth of the way into the page, under the blue at 18%, to the sixth decimal place`, b && { bg: b.bg, want: b.want, was: b.was });
  await f.evaluate(() => { const m = [...document.querySelectorAll('#log .msg.user .user-box')].pop(); if (m) m.scrollIntoView({ block: 'center' }); });
  await pics.box({ features: ['code-block-ink'], part: '#workbench\\.parts\\.editor',
    expect: `The Dark 2026 theme, a ${who} conversation: your one-line message in a box with large round corners, a blue bar down its left edge and a dark slate blue fill a shade lighter than a plain blue-grey, its time and words on one line with a little more room over and under them than a tight fit, the time starting clear of the bar by about the room over the words. Not: the time touching the bar, the box no taller than its words, or a fill so pale or so dark that the box hardly shows on the page.` });
  /* The page 262px wide, as in a narrow side bar: its message box is then under 400px, the narrow box's lines. */
  await f.evaluate(() => { document.documentElement.style.width = '262px'; document.body.style.width = '262px'; });
  const narrow = await until(async () => { const y = await f.evaluate(readShapes); return y.tools.width <= 262 && y.tools.lines.length >= 2 ? y : null; }, 8000, 200);
  await sleep(300);
  const n = narrow ? await f.evaluate(readShapes) : await f.evaluate(readShapes);
  check(n.tools.width <= 262 && n.tools.rowGap === '0px' && footerBreak(n.tools.brk, n.px) && n.tools.pull === '0px' && footerLines(n.tools),
    `${who}: in a 262px page the row under the message box has no room between its lines and a 4px break before the buttons' line`, n.tools);
  await pics.footer({ features: ['code-block-ink'], part: '#workbench\\.parts\\.editor',
    expect: `The Dark 2026 theme, a ${who} page squeezed to a narrow column: under the message box its buttons on two or three lines, the lowest holding the + button and the mode with the send button at the right; the lines above it touch each other with no gap between them, and a thin gap of a few pixels separates them from the lowest line.` });
  await f.evaluate(() => { document.documentElement.style.width = ''; document.body.style.width = ''; });
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const { CODE, PLAIN } = C.turnOf('code-block-ink');
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  /* Picks theme `id` and resolves what page `f` shows once the page is drawn in it and has taken the extension's colours
     for it. */
  const inTheme = async (f, id) => {
    await setTheme(id);
    return until(async () => { const x = await f.evaluate(readInk); return x.theme === id && x.given ? x : null; }, 20000, 200) || f.evaluate(readInk);
  };
  /* The checks of page `f` (`who` names it) in theme `id`. */
  const checkTheme = (who, id, x) => {
    const js = x.blocks.find((b) => b.lang === 'js');
    const bare = x.blocks.find((b) => !b.lang);
    check(!!js && !!bare && x.theme === id && x.given, `${who}, ${id}: the reply's two code blocks are drawn in the theme, with its colours of code`, { theme: x.theme, given: x.given, blocks: x.blocks.map((b) => b.lang) });
    if (!js || !bare) return;
    check(js.plain === x.editor && bare.plain === x.editor, `${who}, ${id}: a code block's plain text is the editor's text colour`, { js: js.plain, bare: bare.plain, editor: x.editor, page: x.page });
    if (id === OWN_INK) check(x.editor !== x.page && js.plain !== x.page, `${who}, ${id}: which here is not the page's text colour`, { editor: x.editor, page: x.page });
    const kind = (k, text) => js.kinds.find((p) => p.kind === k && p.text === text);
    check(js.hljs === 0 && !!kind('declaration', 'function') && !!kind('declaration', 'const') && !!kind('control', 'return') && js.kinds.some((p) => p.kind === 'comment')
      && js.kinds.some((p) => p.kind === 'string') && js.kinds.some((p) => p.kind === 'number'),
    `${who}, ${id}: the JavaScript block's code is in the kinds of a change's lines, none of highlight.js's classes`, { hljs: js.hljs, kinds: js.kinds.map((p) => `${p.kind}:${p.text}`) });
    check(js.kinds.length > 0 && js.kinds.every((p) => p.color === p.want), `${who}, ${id}: each piece in its kind's colour`, js.kinds.filter((p) => p.color !== p.want));
    check(bare.kinds.length === 0 && bare.hljs === 0, `${who}, ${id}: the block without a language is plain`, bare);
    check(Math.abs(js.size - js.replySize * 0.9) <= 0.5 && Math.abs(bare.size - bare.replySize * 0.9) <= 0.5, `${who}, ${id}: a code block's text is 0.9 of the reply's size`,
      { js: [js.size, js.replySize], bare: [bare.size, bare.replySize] });
  };
  let changedTheme = false;
  try {
    // CB1. A Claude Code reply's code blocks, in each theme.
    const conv = await C.open(t, { channel: 'Stand-in code block' });
    if (conv) {
      const { f } = conv;
      try {
        await C.send(f, MESSAGE);
        const done = await until(async () => { const x = await f.evaluate(readInk); return x.status === 'idle' && x.blocks.length >= 2 && x.blocks.some((b) => b.kinds.length) ? x : null; }, 30000, 300);
        check(!!done && done.blocks.some((b) => b.lang === 'js' && b.text.trim() === CODE) && done.blocks.some((b) => !b.lang && b.text.trim() === PLAIN),
          'the Claude Code reply holds the JavaScript block and the block without a language', done || await f.evaluate(readInk));
        await f.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply pre')][0]; if (b) b.scrollIntoView({ block: 'center' }); });
        for (const id of THEMES) {
          changedTheme = true;
          const x = await inTheme(f, id);
          checkTheme('Claude Code', id, x);
          const look = { features: ['code-block-ink'], part: C.EDITOR };
          if (id === 'Dark 2026') {
            await shot('code-ink-01-claude-dark', { ...look,
              expect: 'The Dark 2026 theme. A Claude Code reply "The total, and what it prints:" with a JavaScript code block under it: the comment grey, function and const salmon red, return purple, the strings light blue, the numbers pale green, the function names lavender, and the rest of the code (items, sum, the brackets) a light grey a touch cooler than the reply\'s words; then "Its output:" and a block "total 0" in that same light grey. Not: comments in italics, the plain code the colour of the reply\'s words, or a block without a language in colour.' });
          }
          if (id === 'Light 2026') {
            await shot('code-ink-02-claude-light', { ...look,
              expect: 'The Light 2026 theme. The same reply: in the JavaScript block the comment grey, function and const red, return magenta, the strings dark navy, the numbers dark green, the function names purple, the rest near black; "total 0" near black too, all readable on the block\'s light grey. Not: the dark theme\'s pale colours on the light page.' });
          }
          if (id === 'Default High Contrast') {
            await shot('code-ink-03-claude-hc', { ...look,
              expect: 'The dark high contrast theme. The same reply on black: in the JavaScript block the plain code white, the comment green, function and const blue, return pink-purple, the strings orange, the numbers pale green, the function names pale yellow; "total 0" white. Not: grey plain code.' });
          }
        }
        // CB3. The copy button, your message's box and the narrow row under the message box, in Dark 2026.
        await inTheme(f, 'Dark 2026');
        await checkShapes(t, f, 'Claude Code', { copy: (o) => t.shot('code-ink-06-claude-copy-squares', o), box: (o) => t.shot('code-ink-06-claude-user-box', o),
          footer: (o) => t.shot('code-ink-06-claude-narrow-footer', o) });
        // CB5. A reply's image at a relative path on the Claude Code page.
        await RIP.check(t, f, 'Claude Code', t.folder);
        // CB7. In a 346px page, a long Python line breaks at the same place as in the Claude Code panel.
        await C.send(f, WRAP_MESSAGE);
        const { CODE: wrapCode, DEEP_INDENT, DEEP_WORD } = C.turnOf('code-block-wrap');
        const got = await until(async () => { const x = await f.evaluate(readInk); return x.status === 'idle' && x.blocks.some((b) => b.lang === 'python') ? x : null; }, 30000, 300);
        check(!!got && got.blocks.some((b) => b.lang === 'python' && b.text.trim() === wrapCode), 'the Claude Code reply holds the Python block', got || await f.evaluate(readInk));
        const y = await narrowWrap(t, f, 'return sum(');
        const ret = y.find((z) => z.text.includes('return sum('));
        check(!!ret && ret.long && ret.rows.map((r) => r.trim()).join(' | ') === 'return sum(item.amount | for item in items)',
          'Claude Code: in a 346px page the line "return sum(item.amount for item in items)" breaks after "return sum(item.amount" and goes on with "for item in items)", as in the Claude Code panel', ret);
        check(y.length > 0 && y.every((z) => z.split === 0), 'Claude Code: and no part that the page keeps whole is split across rows', y.filter((z) => z.split));
        // CB9. A deeply indented line whose first name does not fit after the indent keeps that name on the
        // indent's row.
        const deep = y.find((z) => z.text.includes(DEEP_WORD));
        check(!!deep && deep.rows.length >= 2 && deep.rows[0].startsWith(DEEP_INDENT) && deep.rows[0].length > DEEP_INDENT.length && deep.rows.every((r) => r.trim() !== ''),
          `Claude Code: in a 346px page the deep line "${DEEP_WORD}[row.key] = row.amount" starts its name on the first row, right after the whole indent, and no row of it is blank`, deep);
        check(y.every((z) => z.cut === 0), 'Claude Code: no character of the block is drawn past its edge', y.filter((z) => z.cut));
        const loose = await f.evaluate(unheldRows, DEEP_WORD);
        console.log(`  note  code-block-ink: with its indent free to break, the deep line would take the rows ${JSON.stringify(loose)}`);
        await f.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply pre')].pop(); if (b) b.scrollIntoView({ block: 'center' }); });
        await shot('code-ink-08-claude-narrow-wrap', { features: ['code-block-ink'], part: C.EDITOR,
          expect: 'The Dark 2026 theme, a Claude Code page squeezed to a narrow column: a Python code block whose first line is "def total(items):" and whose second line reads "return sum(item.amount" and continues on the next line, under a small hooked arrow, with "for item in items)". After two blank lines, "class Report:", "def build(self, rows):" and "for row in rows:" each indented further, and a last line indented further still whose name "totals_by_customer_and_region_after_tax" starts on the same row as its indent, runs to the block\'s right edge, the rest of the line on the next row under the arrow. Not: "for item" left on the first line with only "in items)" under the arrow, a row holding only the indent with the name starting on the row under it, or any line running past the block\'s right edge.' });
        await f.evaluate(() => { document.documentElement.style.width = ''; document.body.style.width = ''; });
      } finally {
        await conv.close();
      }
    }

    // CB2. An OpenCode reply's code blocks, on the fake backend, in each theme.
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const o = await frameWith(page, '#input', 30000);
    const agent = o ? await o.evaluate(() => document.body.dataset.agent || '') : '';
    if (check(!!o && agent === 'OpenCode', 'New Conversation opens an OpenCode chat page for the code blocks', { agent })) {
      await o.fill('#input', 'Demo: page-code');
      await o.press('#input', 'Enter');
      const done = await until(async () => { const x = await o.evaluate(readInk); return x.status === 'idle' && x.blocks.length >= 3 && x.blocks.some((b) => b.kinds.length) ? x : null; }, 30000, 300);
      check(!!done && done.blocks.filter((b) => b.lang).length === 2 && done.blocks.some((b) => !b.lang), 'the OpenCode reply holds its JavaScript and Python blocks and one without a language', done || await o.evaluate(readInk));
      await o.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply pre')][0]; if (b) b.scrollIntoView({ block: 'start' }); });
      for (const id of THEMES) {
        changedTheme = true;
        const x = await inTheme(o, id);
        checkTheme('OpenCode', id, x);
        const py = x.blocks.find((b) => b.lang === 'python');
        check(!!py && py.hljs === 0 && py.kinds.some((p) => p.kind === 'declaration' && p.text === 'def') && py.kinds.every((p) => p.color === p.want) && py.plain === x.editor,
          `OpenCode, ${id}: the Python block too`, py && { kinds: py.kinds.map((p) => `${p.kind}:${p.text}`), plain: py.plain, editor: x.editor });
        const look = { features: ['code-block-ink'], part: C.EDITOR };
        if (id === 'Dark 2026') {
          await shot('code-ink-04-opencode-dark', { ...look,
            expect: 'The Dark 2026 theme, an OpenCode conversation: "Here is the helper in JavaScript and in Python:" and a JavaScript block in the same colours as a Claude Code reply\'s: the comment grey, function and const salmon red, return purple, the strings light blue, the numbers pale green, the function names lavender, the rest a cool light grey; the Python block under it with def salmon red, return purple and the docstring light blue. Not: comments in italics, or the plain code the colour of the reply\'s words.' });
        }
        if (id === 'Light 2026') {
          await shot('code-ink-05-opencode-light', { ...look,
            expect: 'The Light 2026 theme, the same OpenCode reply: function, const and def red, return magenta, strings dark navy, numbers dark green, the rest near black. Not: the dark theme\'s pale colours.' });
        }
      }
      // CB4. The same on the OpenCode page.
      await inTheme(o, 'Dark 2026');
      await checkShapes(t, o, 'OpenCode', { copy: (x) => t.shot('code-ink-07-opencode-copy-squares', x), box: (x) => t.shot('code-ink-07-opencode-user-box', x),
        footer: (x) => t.shot('code-ink-07-opencode-narrow-footer', x) });
      // CB8. In a 346px page, the OpenCode reply's long Python line breaks without splitting a part the page keeps
      // whole.
      const z = await narrowWrap(t, o, "return sum(r['amount']");
      const sum = z.find((w) => w.text.includes("return sum(r['amount']"));
      check(!!sum && sum.long && sum.rows.length >= 2 && sum.held > 0 && z.every((w) => w.split === 0),
        'OpenCode: in a 346px page its long Python line breaks over two rows or more, and no part that the page keeps whole is split across rows', { sum, split: z.filter((w) => w.split) });
      await o.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply pre')].find((p) => /return sum/.test(p.textContent)); if (b) b.scrollIntoView({ block: 'center' }); });
      await shot('code-ink-09-opencode-narrow-wrap', { features: ['code-block-ink'], part: C.EDITOR,
        expect: 'The Dark 2026 theme, an OpenCode page squeezed to a narrow column: its Python block\'s line "return sum(r[\'amount\'] for r in rows if r is not None)" broken over two or three lines, each line after the first starting with a whole word under a small hooked arrow, "return sum(r[\'amount\']" whole on the first. Not: a line running past the block\'s right edge, or a word cut in two.' });
      await o.evaluate(() => { document.documentElement.style.width = ''; document.body.style.width = ''; });
      // CB6. The same image on the OpenCode page.
      await RIP.check(t, o, 'OpenCode', t.folder);
    }

    // CB10. A Codex reply's long code line, first with the block's Wrap button pressed, then with it let go.
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    try {
      const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
      const opened = await cx.codexPage(t);
      const id = opened ? await until(async () => (await activeId()) || null, 30000) : null;
      const chat = id ? await frameWith(page, 'body[data-agent="Codex"] #input', 30000, id) : null;
      if (check(!!chat, 'a Codex conversation on the stand-in app-server opens in a tab for its code block')) {
        const now = Date.now();
        const v = cx.viewOf([
          { type: 'userMessage', text: 'Show me the total.', at: now - 50000 },
          { type: 'turnStart', turnId: 'cb9', at: now - 50000 },
          { type: 'text', delta: `The total:\n\n\`\`\`python\n${CX_CODE}\n\`\`\`\n`, at: now - 49000 },
          { type: 'turnEnd', turnId: 'cb9', reason: 'endTurn', at: now - 48000 },
        ], now);
        await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
        await chat.evaluate(() => { document.documentElement.style.width = '346px'; document.body.style.width = '346px'; });
        const on = await until(async () => { const x = await chat.evaluate(readCodexWrap); return x && x.button && x.rows >= 2 ? x : null; }, 15000, 200)
          || await chat.evaluate(readCodexWrap);
        check(!!on && on.button && on.wrapped && on.pressed === 'true' && on.rows >= 2 && on.text === CX_CODE,
          'Codex: in a 346px page the reply\'s long code line breaks over two rows or more, with its block\'s Wrap button pressed', on);
        await chat.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply .code > .wrap-code')].pop(); if (b) b.click(); });
        const off = await until(async () => { const x = await chat.evaluate(readCodexWrap); return x && !x.wrapped && x.rows === 1 ? x : null; }, 5000, 100)
          || await chat.evaluate(readCodexWrap);
        check(!!off && off.pressed === 'false' && off.space === 'pre' && off.rows === 1 && off.scrolls && off.text === CX_CODE,
          'Codex: with Wrap let go the line is a single row that the block scrolls sideways, its text unchanged', off);
        const end = await chat.evaluate(scrollCodexEnd);
        check(!!end && end.scrollLeft > 0 && end.end, 'Codex: scrolled to its right end, the block has the line\'s last character inside it', end);
        console.log(`  note  code-block-ink: scrolled to its right end, the Codex line's last character lies under ${end && end.covered.length ? end.covered.join(' and ') : 'none of the block\'s buttons'}`);
        const NOTHING = 'code-block-ink: nothing copied yet';
        const clipWas = await call('return await vscode.env.clipboard.readText();').catch(() => '');
        await call('await vscode.env.clipboard.writeText(arg); return true;', NOTHING).catch(() => {});
        await chat.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply .code > .copy')].pop(); if (b) b.click(); });
        const clip = await until(async () => { const x = await call('return await vscode.env.clipboard.readText();').catch(() => NOTHING); return x !== NOTHING ? x : null; }, 6000, 100);
        check(clip === CX_CODE, 'Codex: and Copy takes the line as it is, whether the block wraps or not', { clip });
        await call('await vscode.env.clipboard.writeText(arg); return true;', clipWas || '').catch(() => {});
        await chat.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply .code > .wrap-code')].pop(); if (b && !b.parentElement.classList.contains('wrapped')) b.click(); });
        const back = await until(async () => { const x = await chat.evaluate(readCodexWrap); return x && x.wrapped && x.rows >= 2 ? x : null; }, 5000, 100)
          || await chat.evaluate(readCodexWrap);
        check(!!back && !!on && back.pressed === 'true' && back.rows === on.rows && !back.scrolls,
          'Codex: with Wrap pressed again the line breaks over as many rows as at first, and the block does not scroll sideways', { on, back });
        check(!!back && back.text === CX_CODE, 'Codex: and its words are as they were', back);
        await chat.evaluate(() => { document.documentElement.style.width = ''; document.body.style.width = ''; });
      }
    } finally {
      await cx.dropStandIn(call).catch(() => {});
    }
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  }
}

module.exports = { run, readInk, readShapes, readWrap, unheldRows, footerLines, THEMES, channels, sameColour, boxShape, boxFill, footerBreak };
