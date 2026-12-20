// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For Claude Code and OpenCode, the chat page matches the official Claude Code panel's icon table (webview/index.js in
 * Claude Code 2.1.347; see ThirdPartyNotices.txt): media/claude-footer-marks.css uses SlashShortcutCommand for the
 * commands button, ArrowUp for the send button, and a thin ArrowUp for both "Send now" on a held message and the side
 * question's send button; DRAWN_ICONS in media/chat.js pairs Manual with Hand and Accept edits with Code; the @ list
 * uses File and Folder (media/claude-file-rows.css), Open in editor uses ArrowOutSquare (media/claude-write-open.js),
 * and the turn error uses Copy (media/claude-error-ink.css). The Codex page keeps its own icons; the Claude Code and
 * OpenCode pages follow the panel's current design with round caps and joins and a stroke width of 1.25, except for the
 * send button's 1.56 stroke.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const P = 'body[data-look="panel"]';
const decoded = (v) => decodeURIComponent(String(v || '').replace(/^url\("data:image\/svg\+xml,/, '').replace(/"\)$/, ''));

/* The panel's icon table's entries, master16 unless named. */
const TABLE = Object.freeze({
  SlashShortcutCommand: ["<path d='M10.675 2.125L5.325 2.125C4.205 2.125 3.645 2.125 3.217 2.343C2.841 2.535 2.535 2.841 2.343 3.217C2.125 3.645 2.125 4.205 2.125 5.325L2.125 10.675C2.125 11.795 2.125 12.355 2.343 12.783C2.535 13.159 2.841 13.465 3.217 13.657C3.645 13.875 4.205 13.875 5.325 13.875L5.325 13.875L10.675 13.875C11.795 13.875 12.355 13.875 12.783 13.657C13.159 13.465 13.465 13.159 13.657 12.783C13.875 12.355 13.875 11.795 13.875 10.675L13.875 5.325L13.875 5.325C13.875 4.205 13.875 3.645 13.657 3.217C13.465 2.841 13.159 2.535 12.783 2.343C12.355 2.125 11.795 2.125 10.675 2.125Z'/>",
    "<line x1='9.875' y1='5.375' x2='6.125' y2='10.625'/>"],
  ArrowUp: ["<path d='M8 13.375L8 3M4 7L8 3L12 7'/>"],
  File: ["<path d='M8.631 2.62L6.025 2.62C5.185 2.62 4.765 2.62 4.444 2.79C4.162 2.93 3.932 3.16 3.788 3.44C3.625 3.76 3.625 4.18 3.625 5.02L3.625 10.97C3.625 11.82 3.625 12.24 3.788 12.56C3.932 12.84 4.162 13.07 4.444 13.21C4.765 13.38 5.185 13.38 6.025 13.38L9.975 13.38C10.815 13.38 11.235 13.38 11.556 13.21C11.838 13.07 12.068 12.84 12.212 12.56C12.375 12.24 12.375 11.82 12.375 10.98L12.375 6.37C12.375 6 12.375 5.82 12.334 5.65C12.297 5.49 12.236 5.35 12.154 5.21C12.061 5.06 11.931 4.93 11.672 4.67L10.328 3.33C10.069 3.07 9.939 2.94 9.787 2.85C9.653 2.76 9.507 2.7 9.354 2.67C9.181 2.62 9 2.62 8.631 2.62Z'/>",
    "<path d='M9 3L9 3.6C9 4.44 9 4.86 9.163 5.18C9.307 5.46 9.537 5.69 9.819 5.84C10.14 6 10.56 6 11.4 6L12 6'/>"],
  Folder: ["<path d='M6.391 3.625L3.625 3.625C2.924 3.625 2.574 3.625 2.307 3.761C2.072 3.881 1.881 4.072 1.761 4.307C1.625 4.575 1.625 4.925 1.625 5.625L1.625 11.375C1.625 12.075 1.625 12.425 1.761 12.692C1.881 12.927 2.072 13.119 2.307 13.238C2.574 13.375 2.924 13.375 3.625 13.375L12.375 13.375C13.075 13.375 13.425 13.375 13.692 13.238C13.927 13.119 14.118 12.927 14.238 12.692C14.375 12.425 14.375 12.075 14.375 11.375L14.375 7.625C14.375 6.925 14.375 6.575 14.238 6.307C14.118 6.072 13.927 5.881 13.692 5.761C13.425 5.625 13.075 5.625 12.375 5.625L9.858 5.625C9.453 5.625 9.251 5.625 9.069 5.567C8.907 5.517 8.757 5.434 8.629 5.324C8.484 5.199 8.376 5.028 8.162 4.685L8.162 4.685L8.087 4.565L8.087 4.565C7.873 4.222 7.765 4.05 7.62 3.925C7.492 3.815 7.342 3.732 7.18 3.682C7 3.625 6.796 3.625 6.391 3.625Z'/>"],
  Copy: ["<path d='M8.775 2.625L4.225 2.625C3.665 2.625 3.385 2.625 3.171 2.734C2.983 2.83 2.83 2.983 2.734 3.171C2.625 3.385 2.625 3.665 2.625 4.225L2.625 8.775C2.625 9.335 2.625 9.615 2.734 9.829C2.83 10.017 2.983 10.17 3.171 10.266C3.385 10.375 3.665 10.375 4.225 10.375L8.775 10.375C9.335 10.375 9.615 10.375 9.829 10.266C10.017 10.17 10.17 10.017 10.266 9.829C10.375 9.615 10.375 9.335 10.375 8.775L10.375 4.225C10.375 3.665 10.375 3.385 10.266 3.171C10.17 2.983 10.017 2.83 9.829 2.734C9.615 2.625 9.335 2.625 8.775 2.625Z'/>",
    "<path d='M10.375 5.625L11.775 5.625C12.335 5.625 12.615 5.625 12.829 5.734C13.017 5.83 13.17 5.983 13.266 6.171C13.375 6.385 13.375 6.665 13.375 7.225L13.375 11.775C13.375 12.335 13.375 12.615 13.266 12.829C13.17 13.017 13.017 13.17 12.829 13.266C12.615 13.375 12.335 13.375 11.775 13.375L7.225 13.375C6.665 13.375 6.385 13.375 6.171 13.266C5.983 13.17 5.83 13.017 5.734 12.829C5.625 12.615 5.625 12.335 5.625 11.775L5.625 10.375'/>"],
  /* master20, drawn in the box "2 2 16 16" */
  Hand: 'M16.375 10.35L16.375 7.406C16.375 6.75 15.843 6.218 15.188 6.218C14.532 6.218 14 6.75 14 7.406L14 10.5L14 5.677C14 5.021 13.468 4.489 12.813 4.489C12.157 4.489 11.625 5.021 11.625 5.677L11.625 9.75L11.625 4.813C11.625 4.157 11.093 3.625 10.438 3.625C9.782 3.625 9.25 4.157 9.25 4.813L9.25 9.75L9.25 5.677C9.25 5.021 8.718 4.489 8.063 4.489C7.407 4.489 6.875 5.021 6.875 5.677L6.875 10.7C5.65 8.8 3.29 8.98 3.66 10.28C4.8 14.6 7.3 17.375 10.625 17.375C13.9 17.375 16.375 14.6 16.375 11.2L16.375 8.33',
  /* master20, drawn in the box "1 1 18 18" */
  Code: 'M6.5 6.5L3 10L6.5 13.5M13.5 6.5L17 10L13.5 13.5M9 16.375L11 3.625',
  ArrowOutSquare: ['M11.375 10L11.375 10.175C11.375 11.295 11.375 11.855 11.157 12.283C10.965 12.659 10.659 12.965 10.283 13.157C9.855 13.375 9.295 13.375 8.175 13.375L5.825 13.375C4.705 13.375 4.145 13.375 3.717 13.157C3.341 12.965 3.035 12.659 2.843 12.283C2.625 11.855 2.625 11.295 2.625 10.175L2.625 7.825C2.625 6.705 2.625 6.145 2.843 5.717C3.035 5.341 3.341 5.035 3.717 4.843C4.145 4.625 4.705 4.625 5.825 4.625L6 4.625',
    'M7 9L13.375 2.625M13.375 6.625L13.375 2.625L9.375 2.625'],
});
/* The SVG the page uses to draw an icon from the table: a 16-unit view box, strokes `line` wide, round caps and
   joins. */
const svgOf = (shapes, line = '1.25') => `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='#000' stroke-width='${line}' stroke-linecap='round' stroke-linejoin='round'>${shapes.join('')}</svg>`;

test("the commands button's slash and the send button's arrow are the panel's SlashShortcutCommand and ArrowUp; Send now and the side question's send button have its thin ArrowUp", () => {
  const rules = css.rulesOf(read('media/claude-footer-marks.css'));
  const vars = Object.assign({}, ...rules.filter((r) => r.selector === P).map((r) => r.decl));
  assert.equal(decoded(vars['--mark-slash']), svgOf(TABLE.SlashShortcutCommand));
  assert.equal(decoded(vars['--mark-arrow']), svgOf(TABLE.ArrowUp, '1.56'), 'the send button in lines of 1.56, as the panel draws its send icon');
  assert.equal(decoded(vars['--mark-arrow-thin']), svgOf(TABLE.ArrowUp), 'the other arrows in lines of 1.25');
  const sel = `${P} :is(.queued-act[data-action="send"], .side-q-send) > .codicon-arrow-up`;
  const box = css.of(rules, sel);
  assert.equal(box.width, 'var(--cc-icon, 16px)');
  assert.equal(box.height, 'var(--cc-icon, 16px)');
  assert.equal(box['font-size'], '0');
  assert.equal(box.background, 'currentColor', "the button's ink");
  assert.equal(box.mask, 'var(--mark-arrow-thin) center / 100% 100% no-repeat');
  assert.equal(box['-webkit-mask'], 'var(--mark-arrow-thin) center / 100% 100% no-repeat');
  assert.equal(css.of(rules, `${sel}::before`).content, 'none', "the font's glyph is gone");
  /* Only those two buttons' arrows: a queued message's steer arrow (another agent's queue) keeps the font's. */
  assert.doesNotMatch(read('media/claude-footer-marks.css'), /queued-act\[data-action="steer"\]/);
});

test("Manual's raised hand and Accept edits' </> are the panel's Hand and Code, each in its own box in lines of 1.25px", () => {
  const js = chatText.script();
  const drawn = /const DRAWN_ICONS = Object\.freeze\(\{\n([\s\S]*?)\n  \}\);/.exec(js);
  assert.ok(drawn);
  const hand = /\n    hand: Object\.freeze\(\{ view: '([^']+)', line: ([^,]+), d: \['([^']+)'\] \}\),/.exec(`\n${drawn[1]}`);
  assert.ok(hand, 'the hand is drawn with its own box and line');
  assert.deepEqual([hand[1], hand[2], hand[3]], ['2 2 16 16', '1.25', TABLE.Hand]);
  const code = /\n    code: Object\.freeze\(\{ view: '([^']+)', line: ([^,]+), d: \['([^']+)'\] \}\),/.exec(`\n${drawn[1]}`);
  assert.ok(code, 'the </> is drawn, not the codicon');
  assert.deepEqual([code[1], code[2], code[3]], ['1 1 18 18', '1.25 * 18 / 16', TABLE.Code]);
  assert.equal(1.25 * 18 / 16 * 16 / 18, 1.25, 'its 18-unit box shown 16px wide: lines of 1.25px');
  assert.match(js, /const MODE_ICONS = Object\.freeze\(\{ default: 'hand', build: 'hand', acceptEdits: 'code', 'build:auto': 'code',/);
  /* modeIcon draws an entry with its own box and line width, and the older entries on the 16-unit box with lines of
     1.2. */
  assert.match(js, /const drawn = Array\.isArray\(DRAWN_ICONS\[name\]\) \? \{ d: DRAWN_ICONS\[name\] \} : DRAWN_ICONS\[name\];/);
  assert.match(js, /svg\.setAttribute\('viewBox', drawn\.view \|\| '0 0 16 16'\);/);
  assert.match(js, /svg\.setAttribute\('stroke-width', String\(drawn\.line \|\| 1\.2\)\);/);
  assert.match(js, /for \(const d of drawn\.d\) \{ const p = document\.createElementNS\(SVG_NS, 'path'\); p\.setAttribute\('d', d\); svg\.append\(p\); \}/);
});

test("the @ list's file and folder marks are the panel's File and Folder, a mark's size in the middle of their 20px column", () => {
  const rules = css.rulesOf(read('media/claude-file-rows.css'));
  const list = `${P} #menu[data-kind="at"]`;
  const vars = css.of(rules, list);
  assert.equal(decoded(vars['--mark-file']), svgOf(TABLE.File));
  assert.equal(decoded(vars['--mark-folder']), svgOf(TABLE.Folder));
  const sel = `${list} .menu-item > :is(.codicon-file, .codicon-folder)`;
  const box = css.of(rules, sel);
  assert.equal(box.height, 'var(--cc-icon, 16px)');
  assert.equal(box['font-size'], '0');
  assert.equal(box.background, 'currentColor', "the column's ink");
  assert.equal(box.mask, 'var(--mark-file) center / var(--cc-icon, 16px) var(--cc-icon, 16px) no-repeat');
  assert.equal(css.of(rules, `${list} .menu-item > .codicon-folder`)['mask-image'], 'var(--mark-folder)');
  assert.equal(css.of(rules, `${sel}::before`).content, 'none');
  assert.equal(css.of(rules, `${list} .menu-item > .codicon`).width, '20px', 'the column stays 20px wide');
});

test("Open in editor's icon is the panel's ArrowOutSquare and the turn error's Copy icon is the panel's Copy, in lines of 1.25", () => {
  const WO = require('../../media/claude-write-open');
  assert.deepEqual([...WO.ICON_PATHS], TABLE.ArrowOutSquare);
  const rules = css.rulesOf(read('media/claude-error-ink.css'));
  const face = css.of(rules, `${P} .turn-error .error-copy > .codicon-copy::before`);
  for (const prop of ['mask', '-webkit-mask']) {
    const m = /^url\("data:image\/svg\+xml,([^"]+)"\) center \/ 16px 16px no-repeat$/.exec(face[prop]);
    assert.ok(m, prop);
    assert.equal(decodeURIComponent(m[1]), svgOf(TABLE.Copy));
  }
});

test('ThirdPartyNotices.txt names each icon taken from the panel', () => {
  const notices = fs.readFileSync(path.join(ROOT, '..', 'ThirdPartyNotices.txt'), 'utf8');
  const at = notices.indexOf('\nClaude Code composer icons\n');
  assert.ok(at >= 0);
  const part = notices.slice(at);
  for (const name of ['SlashShortcutCommand', 'ArrowUp', 'Hand', 'Code', 'File', 'Folder', 'ArrowOutSquare', 'Copy', 'version 2.1.347']) {
    assert.ok(part.includes(name), name);
  }
  /* No notice mentions a badge, because the tabs show none of the panel's. */
  assert.doesNotMatch(notices, /claude-logo-pending|claude-logo-done|claude-pending\.svg|claude-done\.svg|tab badges|running badge/);
});
