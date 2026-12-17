// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code or OpenCode page's replies are drawn in beyond their markdown, as the Claude Code panel's new look
 * draws them: the colours of selected words, of the message box's selected words and of a selected image
 * (media/claude-page-inks.css); a dark theme's link colours lifted for the whole page, once; a reply's time line laid
 * out as the first line of the block it starts (media/claude-reply-tail.css); and Copy and Bookmark under the reply of a
 * turn you stopped, shown at rest under the resting turn's (media/chat.js placeFigures, markLines and replyRooms).
 * None of the sheet's rules reaches a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const INKS = strip(read('claude-page-inks.css'));
const PAGE = read('chat.js');

/* The declarations of the rule of `css` whose selector list is exactly `selector`, or null. */
function decl(css, selector) {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    if (m[1].trim().replace(/\s+/g, ' ') !== selector) continue;
    const out = {};
    for (const part of m[2].split(/;(?![^(]*\))/)) {
      const i = part.indexOf(':');
      if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim().replace(/\s+/g, ' ');
    }
    return out;
  }
  return null;
}
const C = ':not([data-agent="Codex"])';

test('the sheet loads after the sheets whose inks it uses, before the last one', () => {
  const me = at('claude-page-inks.css');
  assert.ok(me > 0);
  for (const before of ['chat.css', 'claude-look.css']) {
    assert.ok(at(before) >= 0 && at(before) < me, before);
  }
  assert.ok(at('claude-view-under.css') > me, 'claude-view-under.css stays the last sheet');
});

test('no rule of the sheet reaches a Codex page', () => {
  const heads = [...INKS.matchAll(/([^{}]+)\{/g)].map((m) => m[1]);
  assert.ok(heads.length >= 8);
  for (const head of heads) for (const one of head.split(/,(?![^()]*\))/)) assert.match(one, /^\s*body[^ ]*:not\(\[data-agent="Codex"\]\)/, one);
});

test("selected words are on the page's accent, as the panel's: over the page in its fill ink, solid in a light theme, the editor's in a high contrast one", () => {
  const dark = decl(INKS, `body${C}:not(.vscode-high-contrast)::selection`);
  assert.equal(dark['background-color'], 'color-mix(in srgb, color-mix(in srgb, oklab(from var(--cc-theme-accent) min(l, .66) a b) 55%, var(--at-bg)) 85%, transparent)');
  assert.equal(dark.color, 'oklab(from var(--cc-primary) max(l, .9) a b / 1)');
  const light = decl(INKS, `body.vscode-light${C}:not(.vscode-high-contrast)::selection`);
  assert.equal(light['background-color'], 'oklab(from var(--cc-theme-accent) min(l, .48) a b / .9)');
  assert.equal(light.color, 'white');
  const hc = decl(INKS, `body.vscode-high-contrast${C}::selection`);
  assert.equal(hc['background-color'], 'var(--vscode-editor-selectionBackground, Highlight)');
  assert.equal(hc.color, 'var(--vscode-editor-selectionForeground, HighlightText)');
  assert.equal(decl(INKS, `body${C} img::selection`)['background-color'], 'color-mix(in srgb, var(--cc-theme-accent) 35%, transparent)');
});

test("the message box's selected words are on 38% of the accent over the raised surface, solid in a light theme", () => {
  const box = decl(INKS, `body${C} #input::selection`);
  assert.equal(box.background, 'color-mix(in srgb, var(--cc-theme-accent) 38%, var(--at-raised))');
  assert.equal(box.color, 'var(--cc-ink-strong)');
  const light = decl(INKS, `body.vscode-light${C} #input::selection, body.vscode-high-contrast-light${C} #input::selection`);
  assert.equal(light.background, 'oklab(from var(--cc-theme-accent) min(l, .48) a b / 1)');
  assert.equal(light.color, 'white');
  /* No other sheet a Claude Code or OpenCode page draws with gives a selection colour that would win over these. */
  const media = path.join(ROOT, 'media');
  for (const f of fs.readdirSync(media).filter((n) => n.endsWith('.css') && n !== 'claude-page-inks.css' && !n.startsWith('codex-'))) {
    assert.ok(!/::selection/.test(strip(fs.readFileSync(path.join(media, f), 'utf8'))), f);
  }
});

test("a dark theme's link colours are lifted for the whole page, once", () => {
  const body = decl(INKS, `body.vscode-dark${C}`);
  assert.equal(body['--cc-link'], 'rgb(from color-mix(in srgb, var(--vscode-textLink-foreground), var(--cc-lift)) r g b / calc(alpha * 2))');
  assert.equal(body['--cc-link-active'], 'rgb(from color-mix(in srgb, var(--vscode-textLink-activeForeground), var(--cc-lift)) r g b / calc(alpha * 2))');
  /* Worked out on the body, from the theme's colours there, and given to what is under it in the theme's names. */
  const under = decl(INKS, `body.vscode-dark${C} > *`);
  assert.equal(under['--vscode-textLink-foreground'], 'var(--cc-link)');
  assert.equal(under['--vscode-textLink-activeForeground'], 'var(--cc-link-active)');
  /* Dark+'s link colour (55, 148, 255) half and half with white at .156 on its side bar, the see-through doubled to
     whole: (82, 163, 255), as the panel draws it there. */
  const a = .156;
  const lift = (c) => (c + 255 * a) / (1 + a);
  assert.ok([55, 148, 255].map(lift).every((v, i) => Math.abs(v - [82, 163, 255][i]) <= 1), String([55, 148, 255].map(lift)));
  /* No other sheet mixes the lift into a link colour of its own, which would lift it a second time. */
  for (const f of ['claude-reply-prose.css', 'claude-call-marks.css']) {
    assert.ok(!/color-mix\(in srgb, var\(--vscode-textLink-(active)?[fF]oreground\), var\(--cc-lift\)\)/.test(strip(read(f))), f);
  }
});

test("a reply's time line box has the words' line, the stamp on their baseline with no room made up above it nor a second room after it", () => {
  const tail = strip(read('claude-reply-tail.css'));
  const d = decl(tail, 'body[data-agent="Claude Code"] .msg.reply.tl > .meta:not(.with-figures), body[data-agent="Claude Code"] .msg.reply.tl > .meta.with-figures');
  assert.equal(d['line-height'], '1.5');
  assert.equal(d.margin, 'var(--meta-drop, 0px) 0 0 0');
  /* The stamp in it keeps its own type and lines, and the room after it, 0.7 of its type (claude-time-line.css). */
  const stamp = decl(strip(read('claude-time-line.css')), 'body[data-agent="Claude Code"] :is(.msg.reply, .tool).tl > .meta > .stamp');
  assert.equal(stamp.display, 'inline-block');
  assert.equal(stamp['vertical-align'], 'baseline');
  assert.equal(stamp['line-height'], '1.5');
  assert.equal(stamp['margin-inline-end'], '0.7em');
});

test('the Interrupted row of a turn you stopped does not end the reply before it', () => {
  const user = { user: true, ends: true, row: true };
  const R = { reply: true, acts: true, row: true };
  const stopped = { ends: false, row: true };
  assert.deepEqual(P.replyRooms([user, R, stopped]), ['', 'last-later', ''], 'the resting turn\'s reply: shown at rest, 5px under its row');
  assert.deepEqual(P.lastReplies([user, R, stopped]), [1]);
  assert.deepEqual(P.replyRooms([user, R, stopped, user, R, stopped]), ['', 'in-turn', '', '', 'last-later', ''], 'an earlier one keeps the room of a row its turn follows');
  /* markLines reads the row so: a step ends the replies before it, the Interrupted row excepted (on a Codex page, a
     row it keeps out of sight). */
  assert.match(PAGE, /const ends = \(c, n\) => \(c\.contains\('tl'\) && \(AGENT === 'Codex' \? shown\(n\) : !c\.contains\('interrupted-row'\)\)\) \|\| /);
  const marks = PAGE.slice(PAGE.indexOf('const ends = (c, n) =>'), PAGE.indexOf("if (line !== n.hasAttribute('data-acts-line'))"));
  assert.match(marks, /P\.lastReplies\(kids\.map\([\s\S]*?ends: ends\(c, n\)/);
  assert.match(marks, /P\.replyRooms\(kids\.map\([\s\S]*?ends: ends\(c, n\)/);
});

test('a turn you stopped keeps Copy and Bookmark under its reply', () => {
  const fn = PAGE.slice(PAGE.indexOf('function placeFigures(entry, item)'), PAGE.indexOf('function stoppedCallEnds(turn)'));
  assert.ok(fn.length > 0);
  assert.match(fn, /if \(NEW_LOOK && item\.reason === 'aborted'\) \{ const stopped = figuresHost\(item\); if \(stopped\) replyActions\(stopped\); \}/);
  /* Still with no figures on it: the turn's Interrupted row carries what happened. */
  assert.match(PAGE, /const unfigured = \(item\) => item\.reason === 'error' \|\| \(NEW_LOOK && item\.reason === 'aborted'\);/);
});
