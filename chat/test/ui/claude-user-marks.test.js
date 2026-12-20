// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the lists and fenced code of a message you typed (media/claude-user-marks.js, media/chat.js userWords and
 * codeBlock, media/claude-user-marks.css): as the Claude Code panel's new look draws such a message, on every agent's
 * page, a list item's - or * is a dot and fenced code with no language or one the panel names is a filled block with
 * its language, if it has one, at its top right, every character kept; the rest of the words, a command's words and a
 * message read by a screen reader are drawn as typed.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const UM = require('../../media/claude-user-marks.js');
const X = require('../../media/page-extras.js');
const P = require('../../media/chat.js');
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-user-marks.css'), 'utf8');

const shapes = (text) => UM.shapes(text, X.panelKnows);
const kinds = (text) => shapes(text).map((m) => `${m.shape}@${m.start}`);

test("a list item's - or * at a line's start, before a space, is a bullet; other lines are not", () => {
  assert.deepEqual(kinds('Steps:\n- one\n- two'), ['bullet@7', 'bullet@13']);
  assert.deepEqual(kinds('* a\n  * b'), ['bullet@0', 'bullet@6'], 'a star, and an item indented under another');
  assert.deepEqual(shapes('- one')[0], { shape: 'bullet', start: 0, end: 1 }, 'the mark alone');
  assert.deepEqual(kinds('1. one\n2. two'), [], 'not a numbered item');
  assert.deepEqual(kinds('-one\n-\ttwo'), [], 'nor a - without a space after it');
  assert.deepEqual(kinds('a - b'), [], 'nor one inside a line');
  assert.deepEqual(kinds('+ one\n- two'), [], 'no list in words with a line that starts with a +, as a patch\'s');
  assert.deepEqual(kinds('@@ -1 +1 @@\n- two'), [], "nor in one with a patch's @@ line");
  assert.deepEqual(kinds('  /* note\n- two'), [], 'nor in one that opens a comment block');
  assert.deepEqual(kinds('+1 for this\n- two'), ['bullet@12'], 'a + before a number is words');
});

test('fenced code in a language the panel names, or none, is a block from its opening fence to its closing one', () => {
  const text = 'Here:\n```py\n\nx = 1\ny = 2\n\n```\nok';
  const [b] = shapes(text);
  assert.equal(b.shape, 'block');
  assert.equal(text.slice(b.start, b.end), '```py\n\nx = 1\ny = 2\n\n```', 'its fences and all between');
  assert.equal(text.slice(...b.body), 'x = 1\ny = 2\n', 'its code from its first line that is not blank to the end of its last');
  assert.equal(b.lang, 'py');
  assert.equal(text.slice(b.langAt, b.langAt + 2), 'py');
  assert.equal(b.first, false, 'words come before it');
  const lone = shapes('  ```\nx\n```');
  assert.equal(lone.length, 1);
  assert.equal(lone[0].lang, '', 'a fence that names no language');
  assert.equal(lone[0].first, true, 'nothing but white space before it');
  assert.deepEqual(kinds('```Python\nx\n```'), ['block@0'], 'a language named in any case');
  assert.deepEqual(kinds('```ts\nlet a\n```\n\n```bash\nls\n```'), ['block@0', 'block@17'], 'each block');
  const long = '````md\n```\nx\n```\n````';
  assert.equal(long.slice(...shapes(long)[0].body), '```\nx\n```\n', 'a fence of fewer backquotes inside does not close it');
});

test('fenced code is left as typed when the panel would not draw it', () => {
  assert.deepEqual(kinds('```foo\nx\n```'), [], 'a language the panel has no name for');
  assert.deepEqual(kinds('```\n\n```'), [], 'nothing in it');
  assert.deepEqual(kinds('```py\nx'), [], 'a fence that is not closed');
  assert.deepEqual(kinds('```\nx\n```js'), [], 'a closing fence with words after it');
  assert.deepEqual(kinds('a ``` b\n```\nx\n```'), [], 'a line of words with a fence in it');
  assert.deepEqual(kinds('```\nx\n```\n\n```py\ny'), [], 'one block not closed leaves the others as typed too');
  assert.deepEqual(kinds('> ```\n> x\n> ```\n```\ny\n```'), ['block@16'], 'a quote that opens and closes its own fence');
  assert.deepEqual(kinds('> ```\n> x\n```\ny\n```'), [], 'one that does not close it');
});

test('a list is found only outside the fenced code', () => {
  assert.deepEqual(kinds('```\n- a\n```\n- b'), ['block@0', 'bullet@12']);
  assert.deepEqual(kinds('```py\n- a\n'), [], 'nor after a fence that is not closed');
  assert.deepEqual(kinds('see ``` here\n- a'), [], 'nor after a fence in a line of words');
});

test('the panel names a fence\'s language in any case', () => {
  for (const id of ['py', 'Python', 'PY', 'ts', 'c++', 'shell', 'txt']) assert.equal(X.panelKnows(id), true, id);
  for (const id of ['foo', '', 'py title=x']) assert.equal(X.panelKnows(id), false, id || '(none)');
});

/* ---- the page's drawing (chat.js userWords and codeBlock) on a DOM of its own ---- */

const textNode = (t) => ({ nodeType: 3, textContent: String(t) });
class FakeElement {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.childNodes = []; this.className = ''; this.dataset = {}; this.attrs = {}; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(t) { this.childNodes = [textNode(t)]; }
  append(...nodes) { this.childNodes.push(...nodes); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
}
const fn = (name) => new RegExp(`\\n  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`).exec(PAGE)[0];
function page(agent, reader = false) {
  const document = { createElement: (t) => new FakeElement(t), createTextNode: textNode,
    body: { classList: { contains: (c) => reader && c === 'vscode-using-screen-reader' } } };
  const make = new Function('document', 'AGENT', 'P', 'X', 'UM', 'commands', 'hostCommands',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${fn('el')}${fn('userWords')}${fn('blankLinesApart')}${fn('codeBlock')}${fn('mentionChip')}return userWords;`);
  return make(document, agent, P, X, UM, [{ name: 'compact' }], []);
}
/* Each node as tag.class(words), its children inside []. */
const shape = (n) => (n.nodeType === 3 ? JSON.stringify(n.textContent)
  : `${n.tagName.toLowerCase()}${n.className ? `.${n.className}` : ''}${Object.keys(n.dataset).map((k) => `[${k}]`).join('')}`
    + (n.childNodes.length === 1 && n.childNodes[0].nodeType === 3 ? `(${JSON.stringify(n.textContent)})` : `[${n.childNodes.map(shape).join(' ')}]`));
const draw = (words, text, ...more) => words(text, ...more).map(shape);
const typed = (words, text, ...more) => words(text, ...more).map((n) => n.textContent).join('');

test('on a Claude Code page a list item\'s mark is a span of its own, and fenced code a block of its fences, its language and its code', () => {
  const words = page('Claude Code');
  assert.deepEqual(draw(words, 'Steps:\n- one\n* two'), ['"Steps:\\n"', 'span.user-bullet("-")', '" one\\n"', 'span.user-bullet("*")', '" two"']);
  assert.deepEqual(draw(words, '```py\nx = 1\n```'),
    ['span.user-code-block[first][span.user-code-lang[span.user-code-mark("```") "py"] span.user-code-mark("\\n") "x = 1\\n" span.user-code-mark("```")]']);
  assert.deepEqual(draw(words, 'Run:\n```\n\nls -l\n\n```\ndone'),
    ['"Run:\\n"', 'span.user-code-block[span.user-code-mark("```\\n\\n") "ls -l\\n" span.user-code-mark("\\n```")]', '"\\ndone"'],
    'a fence with no language is all in the first mark, and the blank lines round the code are in the marks');
  for (const t of ['Steps:\n- one\n* two', '```py\nx = 1\n```', 'Run:\n```\n\nls -l\n\n```\ndone', 'a `b` and\n- c\n```ts\nlet d\n```'])
    assert.equal(typed(words, t), t.replace(/`b`/, 'b'), `every character is kept: ${JSON.stringify(t)}`);
});

test('on a Claude Code or OpenCode page the runs of blank lines outside code are spans of their own, which a fold hides; not on a Codex page', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const words = page(agent);
    assert.deepEqual(draw(words, 'one\n\ntwo\n\n\nthree'), ['"one\\n"', 'span[emptyLines]("\\n")', '"two\\n"', 'span[emptyLines]("\\n\\n")', '"three"'], agent);
    assert.deepEqual(draw(words, 'Run:\n```\n\nls -l\n\n```\n\ndone'),
      ['"Run:\\n"', 'span.user-code-block[span.user-code-mark("```\\n\\n") "ls -l\\n" span.user-code-mark("\\n```")]', '"\\n"', 'span[emptyLines]("\\n")', '"done"'],
      'not those in a block of code; the first line break after the block only ends the block\'s line');
    assert.deepEqual(draw(words, '/compact\n\nnow'), ['span.sent-cmd[commandName]("/compact")', '"\\n"', 'span[emptyLines]("\\n")', '"now"'],
      'after a command\'s name, the first line break only ends the command\'s line');
    for (const t of ['one\n\ntwo\n\n\nthree', '\n\nfirst', 'a\n\nb\n\nc\n\nd\n\ne\n\nf'])
      assert.equal(typed(words, t), t, `every character is kept: ${JSON.stringify(t)}`);
    assert.equal(words('a\n\nb\n\nc\n\nd\n\ne\n\nf').filter((n) => n.dataset && 'emptyLines' in n.dataset).length, 4, 'at most four runs');
  }
  assert.deepEqual(draw(page('Codex'), 'one\n\ntwo'), ['"one\\n\\ntwo"'], 'a Codex page keeps them as typed');
});

test('in a block, backquotes are code as typed and a file named with an @ is its chip', () => {
  const words = page('Claude Code');
  const [block] = words('```\nsee `x` in @src/a.js\n```');
  assert.equal(block.className, 'user-code-block');
  assert.deepEqual(block.childNodes.map(shape), ['span.user-code-mark("```\\n")', '"see `x` in "', 'span.mention-chip[path]("@src/a.js")', '"\\n"', 'span.user-code-mark("```")']);
  assert.equal(block.childNodes[2].dataset.path, 'src/a.js', 'the chip opens its file');
  assert.deepEqual(draw(words, 'a `b` c'), ['"a "', 'code("b")', '" c"'], 'outside a block, code in backquotes as before');
});

test("drawn as typed: a command's words, a message that starts with a command and one read by a screen reader", () => {
  const plain = (n) => !/user-bullet|user-code/.test(shape(n));
  const text = '- a\n```py\nx\n```';
  assert.deepEqual(page('Codex')(text).map(shape), page('Claude Code')(text).map(shape), 'a Codex page draws them the same way, as Codex\'s panel draws markdown in a message');
  assert.ok(page('OpenCode')(text).some((n) => !plain(n)), 'an OpenCode page draws them as a Claude Code page does');
  assert.ok(page('Claude Code')(text, false).every(plain), "a command's words");
  assert.ok(page('Claude Code')(`/compact ${text}`).every(plain), 'a message that starts with a command');
  assert.ok(page('Claude Code', true)(text).every(plain), 'a screen reader');
});

test('the page draws your message with them, and a command\'s words without', () => {
  assert.match(PAGE, /const UM = window\.ClaudeUserMarks \|\| null;/);
  assert.match(PAGE, /entry\.body\.replaceChildren\(\.\.\.userWords\(item\.text, true, item\.command === true\)\);/, 'your message');
  assert.match(PAGE, /const shapes = UM && shaped && !cmd && !document/, "no marks for a message that starts with a command (userWords draws its name) or for a command's words");
  assert.match(PAGE, /\? UM\.shapes\(s, X\.panelKnows\) : \[\];/);
});

/* ---- the sheet ---- */

/* The declarations of every rule of the sheet whose selectors include `sel`, its comments left out. */
const RULES = [...CSS.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map((m) => ({ sels: m[1].split(',').map((x) => x.trim()), body: m[2] }));
const decls = (sel) => {
  const found = RULES.filter((r) => r.sels.includes(sel));
  assert.ok(found.length, sel);
  return found.map((r) => r.body).join('\n');
};
const B = 'body[data-agent] .msg.user .bubble';

test('a bullet is a dot in the text colour over its mark, unless the system forces its colours', () => {
  const media = /@media \(forced-colors: none\) \{([\s\S]*?)\n\}\n/.exec(CSS);
  assert.ok(media, 'a query for colours not forced');
  assert.ok(media[1].includes(`${B} .user-bullet {`) && media[1].includes(`${B} .user-bullet::before {`), 'both rules in that query');
  assert.match(decls(`${B} .user-bullet`), /position: relative;\n {4}color: transparent;/);
  const dot = decls(`${B} .user-bullet::before`);
  assert.match(dot, /content: "\\2022";/);
  assert.match(dot, /position: absolute;\n {4}inset: 0;\n {4}color: var\(--at-fg\);\n {4}text-align: center;\n {4}line-height: normal;/);
});

test("fenced code is the panel's block: full width, its spacing, corner, code font and size and its fill from the message's", () => {
  const box = decls(`${B} .user-code-block`);
  for (const d of ['display: inline-block;', 'box-sizing: border-box;', 'width: 100%;', 'margin-block: 4px;', 'padding: 4px 8px;',
    'border-radius: 6px;', 'outline: 1px solid transparent;', 'outline-offset: -1px;',
    'background: color-mix(in srgb, var(--at-fg) var(--own-ink), transparent);', 'font-family: var(--mono);',
    'font-size: calc(var(--vscode-chat-font-size, 13px) * 0.9);',
    'line-height: max(calc(var(--vscode-chat-font-size, 13px) * 1.5 - 1px), 1.3em);', 'tab-size: 4;', 'vertical-align: top;',
    'direction: ltr;', 'unicode-bidi: isolate;']) assert.ok(box.includes(d), d);
  assert.match(decls('body.vscode-high-contrast[data-agent] .msg.user .bubble .user-code-block'), /outline-color: var\(--vscode-contrastBorder, transparent\);/);
  assert.match(decls('body[data-off~="timestamps"][data-agent] .msg.user .user-box > .user-att[hidden] + .fold .user-code-block[data-first]'),
    /width: calc\(100% - 26px\);/, 'room for the button beside a block that opens the message');
});

test("the first line of your words keeps 20px free at its right for Fork or rewind, or the attachments' row does when it shows", () => {
  const OWN = 'body[data-look="panel"] .msg.user:not(.peer) .user-box';
  const room = decls(`${OWN} > .user-att[hidden] + .fold > .fold-clip::before`);
  assert.match(room, /content: "";\n {2}float: right;\n {2}width: 20px;\n {2}height: 1lh;/, 'an empty float, one line high, at the right of the first line');
  assert.strictEqual(decls(`${OWN} > .user-att:not([hidden])::before`).replace(/\s+/g, ' ').trim(),
    'content: ""; float: right; width: 20px; height: 1lh; height: calc(var(--vscode-chat-font-size, 13px) + 11px);', 'as high as a chip beside the attachments');
});

test('with the list of your messages open, the room moves to the first line\'s left', () => {
  const OPEN = 'body.outline-open[data-look="panel"] .msg.user:not(.peer) .user-box';
  for (const sel of [`${OPEN} > .user-att[hidden] + .fold > .fold-clip::before`, `${OPEN} > .user-att:not([hidden])::before`]) {
    assert.strictEqual(decls(sel).replace(/\s+/g, ' ').trim(), 'float: left;', sel);
    /* These come after the rules they override, and the list's class on the body makes them as specific. */
    assert.ok(CSS.indexOf(sel) > CSS.indexOf(sel.replace('body.outline-open[data-look="panel"]', 'body[data-look="panel"]')), `${sel} is placed after the right-side rule`);
  }
  /* The time floats left as well (chat.css .msg.user .meta). The room is the box's ::before, so the time comes
     after it. */
  assert.match(fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8'), /\n\.msg\.user \.meta \{\n {2}float: left;/);
});

test('the fences take no room and the language is at the top right in the quiet ink', () => {
  assert.match(decls(`${B} .user-code-mark`), /font-size: 0;\n {2}line-height: 0;\n {2}tab-size: 0;/);
  for (const sel of [`${B} .user-code-block > .user-code-mark`, `${B} .user-code-lang`]) assert.match(decls(sel), /float: right;\n {2}white-space: pre;/, sel);
  const lang = decls(`${B} .user-code-lang`);
  assert.match(lang, /margin-left: 8px;/);
  assert.match(lang, /color: color-mix\(in oklab, var\(--at-ink-quiet\) 75%, var\(--at-ink-strong\)\);/);
  assert.match(lang, /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 0\.85\);/);
  assert.match(decls('body.vscode-light[data-agent] .msg.user .bubble .user-code-lang'), /color: color-mix\(in oklab, var\(--at-ink-quiet\) 60%, var\(--at-ink-strong\)\);/);
  assert.match(decls('body:not(.vscode-high-contrast)[data-agent] .msg.user .bubble .user-code-block .mention-chip'),
    /background: color-mix\(in srgb, var\(--vscode-textLink-foreground, var\(--vscode-focusBorder\)\) 13%, var\(--own-bg\)\);/, 'a chip in a block on the message\'s fill');
});

test('the page loads the sheet after claude-own-message.css and the script before chat.js', () => {
  assert.ok(pageAt('claude-user-marks.css') > pageAt('claude-own-message.css'), 'after the sheet whose fill it uses');
  assert.ok(pageAt('claude-user-marks.css') < pageAt('claude-view-under.css'), 'not after the last');
  assert.ok(pageAt('claude-user-marks.js') > pageAt('page-extras.js'), 'after page-extras.js');
  assert.ok(pageAt('claude-user-marks.js') < pageAt('chat.js'), 'before chat.js');
});
