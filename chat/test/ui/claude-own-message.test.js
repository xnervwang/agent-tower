// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rules media/claude-own-message.css draws your message by on every agent's page: the box's fill and room, Show
 * more and Show less on the message's last line (own-message-fold-room.test.js measures where) and the opened box held
 * to two fifths of the window, the code in it, the button shown on hover and the pinned copy's arrow, with the sheet's
 * place among the page's style sheets.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const chatText = require('./page-text');

const css = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-own-message.css'), 'utf8');

/* The declarations of the first rule, or with `last` the last one, whose selector, or whose last selector, is `sel`. */
function rule(sel, last = false) {
  const at0 = last ? css.lastIndexOf(`${sel} {`) : css.indexOf(`${sel} {`);
  assert.ok(at0 >= 0, `a rule ${sel}`);
  return css.slice(at0 + sel.length + 2, css.indexOf('}', at0)).replace(/\s+/g, ' ').trim();
}
const P = 'body[data-agent]';

test('the fill is the text colour a tenth of the way into the colour under it, 7% in a light theme and none in a high contrast one', () => {
  assert.strictEqual(rule(`${P} #pinned`), '--own-ink: 10%; --own-fill: color-mix(in srgb, var(--at-fg) var(--own-ink), var(--page-bg)); --own-bg: color-mix(in srgb, var(--own) 18%, var(--own-fill));');
  assert.strictEqual(rule('body.vscode-light[data-agent] #pinned'), '--own-ink: 7%; --own-bg: color-mix(in srgb, var(--own) 12%, var(--own-fill));');
  assert.strictEqual(rule('body.vscode-high-contrast[data-agent] #pinned'), '--own-ink: 0%; --own-bg: var(--page-bg);');
  assert.strictEqual(rule('body[data-off~="userMessageEdge"][data-agent] #pinned:not(.supervisor, .peer)'), '--own-bg: var(--own-fill);', 'the fill alone with the bar off');
});

test('the box has 7px above and below, 11px after, its words 12px in, and a 1px edge with the 3px bar outside a high contrast theme', () => {
  assert.strictEqual(rule(`${P} .msg.user .user-box`), 'padding: 7px 11px 7px 9px;');
  assert.ok(/^border-width: 1px 1px 1px 3px;/.test(rule('body:not(.vscode-high-contrast)[data-agent] .msg.user .user-box')));
});

test('Show more and Show less are a line and 1.5px high, in the text colour on the box\'s own fill, with the panel\'s caret', () => {
  const b = rule(`${P} .msg.user .fold-less`);
  assert.ok(/min-height: calc\(var\(--fold-line\) \+ 1\.5px\);/.test(b), b);
  assert.ok(/color: var\(--at-fg\); background: var\(--own-bg\); box-shadow: inset 0 0 0 1px transparent;/.test(b), b);
  assert.strictEqual(rule(`${P} .msg.user .fold-more`, true), 'position: absolute; right: -3px; bottom: -4px; margin: 0;', 'Show more over the end of the last line');
  assert.strictEqual(rule(`${P} .msg.user .fold-less`, true), 'position: static; margin: calc(1.5px - var(--fold-line)) -3px -3px auto;', 'Show less pulled up onto it');
  assert.strictEqual(rule(`${P} .msg.user .fold-less > .fold-caret`), 'flex: none; width: clamp(10px, round(down, var(--vscode-chat-font-size, 13px) - 1px, 2px), 24px); '
    + 'height: clamp(10px, round(down, var(--vscode-chat-font-size, 13px) - 1px, 2px), 24px); margin: 0 1px; rotate: 90deg; fill: none; stroke: currentColor; '
    + 'stroke-width: 1.67; stroke-linecap: round; stroke-linejoin: round;');
  assert.strictEqual(rule(`${P} .msg.user .fold-less > .fold-caret`, true), 'rotate: -90deg;', 'pointing up on Show less');
  assert.ok(!/\.fold-(?:more|less) \.codicon/.test(css), 'no codicon arrow of their own');
  const page = chatText.script();
  assert.match(page, /b\.append\(document\.createTextNode\(text\), thoughtCaret\('fold-caret'\)\);/,
    'every page draws the caret in lines, a Codex page too');
  assert.match(page, /function thoughtCaret\(cls = 'thought-caret'\) \{\n\s*const svg = document\.createElementNS\(SVG_NS, 'svg'\);\n\s*svg\.setAttribute\('class', cls\);/);
});

test('in a high contrast theme Show more and Show less are underlined words, the pointer giving a 1px dashed ring of the focus colour', () => {
  assert.strictEqual(rule('body.vscode-high-contrast[data-agent] .msg.user .fold-less'), 'box-shadow: none; text-decoration: underline; text-underline-offset: 2px;');
  assert.strictEqual(rule('body.vscode-high-contrast[data-agent] .msg.user .fold-less:hover:not(:focus-visible)'), 'outline: 1px dashed var(--at-accent); outline-offset: -1px;');
});

test('an opened message\'s words scroll within at most two fifths of the window, with the box\'s padding and edge outside that and Show less kept at its foot', () => {
  assert.strictEqual(rule(`${P} .msg.user .user-box:has(> .fold-less:not([hidden]))`), 'box-sizing: border-box; max-height: calc(max(40vh, 224px) + 16px); overflow-y: auto; padding-right: 3px; scrollbar-gutter: stable; scrollbar-color: auto;');
  assert.strictEqual(rule(`${P} .msg.user .user-box > .fold-less`), 'position: sticky; bottom: -3px;');
});

test('code in your message is in the strong ink at nine tenths of the size, a high contrast theme giving the theme\'s code colours', () => {
  /* A Codex page keeps Codex's colour for it; codex-panel-inkcx.test.js checks that one. Each rule is the message's and
     its pinned copy's (chat.js pinWords). */
  const both = (body) => {
    const row = `${body} .msg.user .bubble code`, pin = `${body} #pinned .pinned-text code`;
    assert.ok(css.includes(`${row},\n${pin} {`), `${row} and ${pin} in one rule`);
    return rule(pin);
  };
  assert.strictEqual(both('body[data-look="panel"]'), 'font-size: 0.9em; padding: 1px 3px; color: var(--at-ink-strong);');
  assert.ok(/var\(--vscode-textPreformat-background/.test(both('body.vscode-high-contrast[data-look="panel"]')));
  assert.strictEqual(both('body.vscode-light[data-look="panel"]'), 'background: color-mix(in srgb, var(--vscode-foreground) 7%, transparent);');
});

test('Fork or rewind is a 24px square inside the box, 6px from its right, with a 16px arrow on the message\'s fill', () => {
  assert.strictEqual(rule(`${P} .msg.user > .user-actions`), 'top: calc(0.75em - 4px); right: 6px;');
  assert.strictEqual(rule(`${P} button.fork.msg-actions`), 'width: 24px; height: 24px; background: var(--own-fill); color: color-mix(in oklab, var(--at-ink-quiet) 75%, var(--at-ink-strong));');
  assert.strictEqual(rule(`${P} .msg-actions-icon`), 'width: 16px; height: 16px;');
});

test('with the list of your messages open, Fork or rewind sits 6px from the box\'s left; on a message from another conversation it moves into the padding left of the box, under the sender\'s mark', () => {
  assert.strictEqual(rule('body.outline-open[data-agent] .msg.user > .user-actions'), 'right: auto; left: 6px;');
  /* The sender's line over the box is 23px high and the mark is 22px (chat.css #log .msg.user.peer > .meta, >
     .peer-mark), both in 30px of left padding (#log .msg.user.peer). The button keeps the same offset from the box's
     top as on your own message. */
  assert.strictEqual(rule('body.outline-open[data-agent] .msg.user.peer > .user-actions'), 'top: calc(23px + 0.75em - 4px); left: 3px;');
  const chat = chatText.style();
  assert.match(chat, /\n#log \.msg\.user\.peer \{\n {2}padding-left: 30px;\n\}/, 'the 30px left padding');
  assert.match(chat, /\n#log \.msg\.user\.peer > \.peer-mark \{\n {2}position: absolute;\n {2}left: 0;\n {2}top: 0;\n {2}width: 22px;\n {2}height: 22px;/, 'the mark at its top');
  assert.match(chat, /\n#log \.msg\.user\.peer > \.meta \{[^}]*\n {2}margin: 2px 0 3px;\n {2}line-height: 18px;\n\}/, 'the sender\'s line: 18px tall plus 5px of margin');
});

test('while Edit message\'s box is open in your message, the buttons that show under the pointer are hidden on every page, and come back once it closes', () => {
  assert.strictEqual(rule(`${P} .msg.user:has(> .edit-box) > .user-actions`), 'display: none;', 'the row takes no room, as Codex\'s panel shows only Cancel and Send then');
  /* The rule keys on where the page puts the box: right after the message's own box, inside the message, and taken out
     again on Send's redraw, Cancel or Esc (media/chat.js openEdit). */
  const page = chatText.script();
  const a = page.indexOf('  function openEdit(entry) {');
  const edit = page.slice(a, page.indexOf('\n  function editFailed(m) {', a));
  assert.ok(a > 0 && edit.includes("const box = el('div', 'edit-box');") && edit.includes('entry.box.after(box);'), 'the edit box is a child of the message, next to the message\'s own box');
  assert.ok(edit.includes('const close = () => { box.remove();'), 'closing it takes it out of the message');
  /* The page's row of buttons is in the message too, after its box (media/chat.js create). */
  assert.ok(page.includes('entry.el.append(box, actions);'));
});

test('the pinned copy leaves 35px on its right for a 24px arrow in the text colour, placed from the bottom, and sits 10px under the log\'s top', () => {
  assert.strictEqual(rule(`${P} #pinned`, true), 'padding: 7px 35px 7px 9px;');
  /* On Claude Code and OpenCode pages claude-pin-place.css places it 10px under the log's top and fills those 10px
     with the page's background. */
  assert.match(fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-pin-place.css'), 'utf8'), /\nbody\[data-look="panel"\] #pinned \{\n  top: 10px;/);
  const place = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-pin-place.css'), 'utf8');
  /* The strip over it starts at the log's top, 11px over its box, and reaches down to 2px under it and across the whole
     log, the pin and 2px round it cut out of it, so that its edges, a high contrast theme's frame among them, are drawn. */
  assert.match(place, /\nbody\[data-look="panel"\] #pinned::before \{\n  top: -11px;\n  bottom: -3px;\n  left: calc\(-1 \* var\(--pin-l\) - var\(--pin-bl\)\);\n  right: calc\(-1 \* var\(--pin-r\) - 1px\);\n  height: auto;\n  clip-path: polygon\(/);
  assert.match(place, /\nbody\.vscode-high-contrast\[data-look="panel"\] #pinned::before \{\n  top: -11px;\n\}/);
  assert.strictEqual(rule(`${P} #pinned > .pin-more`), 'position: absolute; right: 5px; bottom: calc(var(--vscode-chat-font-size, 13px) * 0.75 - 5px); width: 24px; height: 24px; color: var(--at-fg);');
});

test('closed, the pinned copy runs its words together as one paragraph, cut with an ellipsis after the last letter; opened, it keeps their lines', () => {
  assert.strictEqual(rule(`${P} #pinned:not(.open) .pinned-text`), 'white-space: normal;');
  assert.ok(!css.includes(`${P} #pinned.open .pinned-text`), 'opened, its lines are the ones chat.css gives');
});

test('the sheet comes after chat.css and claude-row-look.css, whose rules for your message it replaces', () => {
  for (const f of ['chat.css', 'claude-row-look.css']) assert.ok(at(f) >= 0 && at(f) < at('claude-own-message.css'), f);
});

test('every rule but the code\'s and the first message\'s room is for every agent\'s page, on body[data-agent], which is as specific as body[data-look="panel"]', () => {
  /* Split at the commas between selectors, not at those of a list inside :not(). */
  const heads = css.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+(?=\{)/g).flatMap((h) => h.split(/,(?![^()]*\))/)).map((h) => h.trim());
  assert.ok(heads.length >= 40);
  for (const h of heads) {
    /* The property the fold buttons are sized by, registered so that it holds the box's own line height. */
    if (h.startsWith('@')) { assert.equal(h, '@property --fold-line', h); continue; }
    if (/ (\.msg\.user \.bubble|#pinned \.pinned-text) code$/.test(h)) assert.match(h, /^body(\.[\w-]+)?\[data-look="panel"\] /, h);
    /* On Claude Code and OpenCode pages the first message sits 30px under the log's top, where the Claude Code panel
       puts its first turn. */
    else if (/ #log > \.msg\.user:first-child$/.test(h)) assert.equal(h, 'body[data-look="panel"] #log > .msg.user:first-child');
    else assert.match(h, /^body(\.[\w-]+|:not\(\.vscode-high-contrast\)|\[data-off~="userMessageEdge"\])*\[data-agent\] /, h);
  }
});
