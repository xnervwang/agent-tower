// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how media/claude-reply-body.css draws a reply's words, tables and the buttons under it on Claude Code and
 * OpenCode pages, as the Claude Code panel's new look does:
 *   link mark     the panel's arrow out of a box, as a mask the size of its small icon, 2px after the word and 1px
 *                 before what follows, kept on the word's line
 *   inline code   keeps its spaces, so its fill runs under a space where it breaks; in a high contrast theme it takes
 *                 the theme's preformatted colours, or a 15% grey where the theme has none
 *   code block    its words in the panel's text colour
 *   table         an 8px scroll bar with a 2px clear border and round ends, 6px in from each side, and a 36px fade
 *   first paragraph  20px narrower than the reply on a Claude Code page
 *   Copy, Bookmark  the panel's hover fill, and a dashed frame 1px in in a high contrast theme; on a page no wider
 *                 than 380px they are 20px wide and their row starts 3px left of the words
 * Copy's icon is the code block's (media/claude-reply-tail.css). A Codex page keeps the look chat.css gives it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const BODY = fs.readFileSync(path.join(MEDIA, 'claude-reply-body.css'), 'utf8');
const TAIL = fs.readFileSync(path.join(MEDIA, 'claude-reply-tail.css'), 'utf8');
const CHAT_JS = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/* Every rule of `css` as [selector list, declarations, the media query it is in], with comments removed first. */
function rules(css) {
  const out = [];
  const text = strip(css);
  const media = [];
  const re = /@media([^{]+)\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) media.push({ query: m[1].trim(), body: m[2], start: m.index, end: m.index + m[0].length });
  const one = /([^{}]+)\{([^{}]*)\}/g;
  const flat = text.replace(re, (all) => ' '.repeat(all.length));
  while ((m = one.exec(flat))) out.push([m[1].trim().replace(/\s+/g, ' '), m[2], null]);
  for (const q of media) {
    while ((m = one.exec(q.body))) out.push([m[1].trim().replace(/\s+/g, ' '), m[2], q.query]);
  }
  return out;
}
const ALL = rules(BODY);
/* The value of `prop` in the rule whose selector list is exactly `sel`, inside the media query `query`, or outside any
   media query when `query` is null. */
function value(sel, prop, query = null) {
  const r = ALL.find(([s, , q]) => s === sel && q === query);
  const m = r && new RegExp(`(?:^|;|\\n)\\s*${prop}: ([^;]+);`).exec(r[1]);
  return m ? m[1].trim() : null;
}
const NOT_CX = 'body:not([data-agent="Codex"])';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
const LINK = `${NOT_CX} .md a:is([href^="http://" i], [href^="https://" i]):not(.image-link, .conv-link)::after`;

test('the sheet loads after the sheets whose rules for these parts it replaces', () => {
  for (const before of ['chat.css', 'claude-reply-prose.css', 'claude-reply-room.css', 'claude-reply-tail.css', 'claude-look.css']) {
    assert.ok(at('claude-reply-body.css') > at(before), before);
  }
});

test('every rule is for a Claude Code page, or for any page but a Codex one', () => {
  for (const [sel] of ALL) {
    for (const one of sel.split(/,(?![^()]*\))/)) {
      assert.match(one.trim(), /^body(\.vscode-high-contrast)?(:not\(\[data-agent="Codex"\]\)|\[data-agent="Claude Code"\]) /, one);
    }
  }
});

test("a web link ends in the panel's arrow out of a box, at its small icon's size and on the same line as the word", () => {
  const mark = value(LINK, '--outward');
  assert.ok(mark && /^url\("data:image\/svg\+xml,/.test(mark), 'an SVG drawing');
  /* The panel draws it as an open box with round corners and an arrow out of its top right, in lines 1.67 wide. */
  assert.ok(mark.includes("stroke-width='1.67'") && mark.includes("d='M7 9L13.375 2.625M13.375 6.625L13.375 2.625L9.375 2.625'"), mark);
  assert.equal(value(LINK, '--outward-size'), 'clamp(10px, round(down, var(--vscode-chat-font-size, 13px) - 1px, 2px), 16px)');
  assert.equal(value(LINK, 'content'), '"\\2060" / ""');
  assert.equal(value(LINK, 'margin'), '0 1px 0 2px');
  assert.equal(value(LINK, 'padding-left'), 'var(--outward-size)');
  assert.equal(value(LINK, 'font-family'), 'inherit', 'not the codicon font');
  assert.equal(value(LINK, 'background'), 'linear-gradient(currentColor 0 0) center / var(--outward-size) var(--outward-size) no-repeat');
  assert.equal(value(LINK, 'mask'), 'var(--outward) center / var(--outward-size) no-repeat');
  assert.equal(value(LINK, '-webkit-mask'), 'var(--outward) center / var(--outward-size) no-repeat');
});

test("inline code keeps its spaces; in a high contrast theme it has the theme's preformatted colours", () => {
  assert.equal(value(`${NOT_CX} .md :not(pre) > code`, 'white-space'), 'pre-wrap');
  const sel = `${HC} .md :not(pre, a) > code`;
  assert.equal(value(sel, 'color'), 'var(--vscode-textPreformat-foreground, var(--cc-primary, currentColor))');
  /* #7f7f7f26 is the 15% grey the panel uses when the theme has no preformatted background. */
  assert.equal(value(sel, 'background'), 'var(--vscode-textPreformat-background, #7f7f7f26)');
});

test("a code block's words are in the panel's text colour", () => {
  assert.equal(value(`${NOT_CX} .md pre`, 'color'), 'var(--cc-primary, inherit)');
});

test("a table's scroll bar is the panel's thin one, and the side with more content fades over 36px", () => {
  const scroll = `${NOT_CX} .md .md-table > .table-scroll`;
  assert.equal(value(scroll, 'scrollbar-color'), 'auto', 'a scrollbar-color would have the page ignore the bar\'s own styles');
  assert.equal(value(`${scroll}::-webkit-scrollbar`, 'height'), '8px');
  assert.equal(value(`${scroll}::-webkit-scrollbar-track`, 'margin-inline'), '6px');
  assert.equal(value(`${scroll}::-webkit-scrollbar-thumb`, 'background-clip'), 'padding-box');
  assert.equal(value(`${scroll}::-webkit-scrollbar-thumb`, 'border'), '2px solid transparent');
  assert.equal(value(`${scroll}::-webkit-scrollbar-thumb`, 'border-radius'), '4px');
  assert.equal(value(`${scroll}.more-right`, 'mask-image'), 'linear-gradient(to left, transparent, #000 36px)');
  assert.equal(value(`${scroll}.more-left`, 'mask-image'), 'linear-gradient(to right, transparent, #000 36px)');
  assert.equal(value(`${scroll}.more-left.more-right`, 'mask-image'), 'linear-gradient(to left, transparent, #000 36px calc(100% - 36px), transparent)');
});

test("a Claude Code reply's first paragraph is 20px narrower than the reply", () => {
  assert.equal(value('body[data-agent="Claude Code"] .msg.reply.tl > .md > p:first-child', 'max-width'), 'calc(100% - 20px)');
});

test('Copy and Bookmark take the hover fill, get a dashed frame in high contrast, and narrow to 20px on a page under 381px wide', () => {
  const act = `${NOT_CX} .msg.reply > .reply-acts > .reply-act`;
  assert.equal(value(`${act}:hover`, 'background'), 'var(--at-fill-hover)');
  const hc = `${HC} .msg.reply > .reply-acts > .reply-act:hover:not(:focus-visible)`;
  assert.equal(value(hc, 'outline'), '1px dashed var(--at-accent)');
  assert.equal(value(hc, 'outline-offset'), '-1px');
  const q = '(max-width: 380px)';
  const row = `${NOT_CX} .msg.reply > .reply-acts, ${NOT_CX} .msg.reply.tl.tl > .reply-acts`;
  assert.equal(value(row, 'margin-left', q), '-3px');
  const btn = `${NOT_CX} .msg.reply > .reply-acts > .reply-act, ${NOT_CX} .msg.reply.tl.tl > .reply-acts > .reply-act`;
  assert.equal(value(btn, 'width', q), '20px');
  /* On a wider page the buttons stay 24px. */
  assert.equal(value(btn, 'width'), null);
});

test("Copy's icon under a reply is the code block's two squares", () => {
  const m = /function copySquares\(\) \{([\s\S]*?)\n  \}/.exec(CHAT_JS);
  assert.ok(m, 'chat.js draws the code block\'s copy icon');
  const rect = /\['x', '([\d.]+)'\], \['y', '([\d.]+)'\], \['width', '([\d.]+)'\], \['height', '([\d.]+)'\], \['rx', '([\d.]+)'\]/.exec(m[1]);
  const d = /back\.setAttribute\('d', '([^']+)'\)/.exec(m[1]);
  const width = /'stroke-width', '([\d.]+)'/.exec(m[1]);
  assert.ok(rect && d && width);
  const sel = `${NOT_CX} :is(.msg.reply, .notice.said-note) > .reply-acts > .reply-copy > .codicon-copy::before`;
  const face = rules(TAIL).find(([s]) => s === sel);
  assert.ok(face, 'the reply copy icon rule');
  for (const mask of [/(?:^|;|\n)\s*-webkit-mask: ([^;]+);/.exec(face[1]), /(?:^|;|\n)\s*mask: ([^;]+);/.exec(face[1])]) {
    assert.ok(mask, 'both masks');
    const svg = mask[1];
    assert.ok(svg.includes(`stroke-width='${width[1]}'`), svg);
    assert.ok(svg.includes(`%3Crect x='${rect[1]}' y='${rect[2]}' width='${rect[3]}' height='${rect[4]}' rx='${rect[5]}'/%3E`), svg);
    assert.ok(svg.includes(`%3Cpath d='${d[1]}'/%3E`), svg);
  }
});

test('the media query holds only the narrow buttons', () => {
  const qs = [...strip(BODY).matchAll(/@media\s*([^{]+)\{/g)].map((x) => x[1].trim());
  assert.deepEqual(qs, ['(max-width: 380px)']);
});

test("on a Claude Code or OpenCode page a table's box is measured again for its fade once it has a size", () => {
  const m = /function wrapTables\(target\) \{([\s\S]*?)\n  \}\n/.exec(CHAT_JS);
  assert.ok(m, 'chat.js wraps a reply\'s tables');
  assert.match(m[1], /requestAnimationFrame\(fade\);/);
  assert.match(m[1], /if \(AGENT !== 'Codex' && typeof ResizeObserver === 'function'\) new ResizeObserver\(fade\)\.observe\(scroll\);/);
});
