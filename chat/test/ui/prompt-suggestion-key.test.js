// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's prompt suggestion in the empty message box of a Claude Code or OpenCode page, as the Claude Code panel's
 * new look draws it: the suggestion's words in italics and, 8px after them, the Tab key that takes it, a bordered cap
 * at .85 of the chat's text size and weight 500, in the placeholder's ink, with a 1px edge in a control's edge colour
 * and corners of 4px, shown only while the box has the keyboard. The page draws it in the placeholder layer over the
 * box (chat.js input-hint), which a screen reader does not read: it reads the suggestion as the box's placeholder.
 * The window test claude-suggestion-key (test/vscode/chat/lib/claude-suggestion-key.js) measures the same on screen.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');
const { at } = require('./page-order');
const css = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const PAGE = chatText.script();
const KEY = css.rulesOf(read('claude-suggestion-key.css'));
const CHAT = css.rulesOf(chatText.style());
const LOOK = css.rulesOf(read('claude-look.css'));

const P = 'body[data-look="panel"]';
const SHOWN = `${P} #input:placeholder-shown + .input-hint`;
const ROW = `${SHOWN}.has-suggestion`;
const WORDS = `${P} .input-hint.has-suggestion > .input-hint-words`;
const CAP = `${P} .input-hint.has-suggestion > .input-hint-tab`;
const BLURRED = `${P} #input:not(:focus) + .input-hint.has-suggestion > .input-hint-tab`;

/* ---------- the page's placeholder layer, run on stand-in elements ---------- */

/* An element of the stand-in page: its tag, class, attributes, children and words. */
function element(tag, cls, text) {
  const e = { tag, className: cls || '', attrs: {}, classes: new Set(), children: [], own: text == null ? '' : String(text) };
  e.setAttribute = (k, v) => { e.attrs[k] = String(v); };
  e.classList = { toggle: (c, on) => { if (on) e.classes.add(c); else e.classes.delete(c); }, contains: (c) => e.classes.has(c) };
  e.replaceChildren = (...kids) => { e.children = kids; e.own = null; };
  e.append = (...kids) => { e.children.push(...kids); };
  Object.defineProperty(e, 'textContent', {
    get: () => (e.own != null ? e.own : e.children.map((k) => k.textContent).join('')),
    set: (v) => { e.own = String(v); e.children = []; },
  });
  return e;
}

/* The part of chat.js that makes and paints the placeholder layer, from making it up to handing out its painter, run
   with `env` as the page around it: { hint, paint }. The suggestion, the box's placeholder, the editor's selection and
   the page's focus are read from `env` each time it paints. */
function layer(env) {
  const from = PAGE.indexOf("    const inputHint = el('div', 'input-hint');");
  const to = PAGE.indexOf('    paintInputHint = hintNow;', from);
  assert.ok(from > 0 && to > from, 'chat.js makes the layer and hands out its painter');
  /* eslint-disable-next-line no-new-func */
  const make = new Function('env', `with (env) {\n${PAGE.slice(from, to)}\nreturn { hint: inputHint, paint: hintNow };\n}`);
  return make(env);
}

function page(over) {
  const wrap = element('div', 'input-wrap');
  return Object.assign({
    el: element, C, AGENT: 'Claude Code', suggestion: '', inputWrap: wrap,
    input: { placeholder: 'Ask Claude' }, editorCtx: { selection: null }, sentOnce: () => false,
    document: { focused: true, hasFocus() { return this.focused; } }, navigator: { platform: 'Linux x86_64' },
  }, over);
}

const SUGGESTION = 'Write a test for the parser';

test('with a suggestion in the empty box the layer draws its words, then the Tab key', () => {
  const env = page({ suggestion: SUGGESTION, input: { placeholder: SUGGESTION } });
  const { hint, paint } = layer(env);
  paint();
  assert.equal(hint.attrs['aria-hidden'], 'true', 'the layer is hidden from a screen reader');
  assert.ok(env.inputWrap.children.includes(hint), "it sits in the box's wrapper");
  assert.ok(hint.classList.contains('has-suggestion') && !hint.classList.contains('has-keys'));
  assert.deepEqual(hint.children.map((k) => [k.tag, k.className, k.textContent]), [['span', 'input-hint-words', SUGGESTION], ['kbd', 'input-hint-tab', 'Tab']]);
});

test('the key goes once the suggestion does, and no other placeholder has it', () => {
  const env = page({ suggestion: SUGGESTION, input: { placeholder: SUGGESTION } });
  const { hint, paint } = layer(env);
  paint();
  /* Sent: the suggestion is gone and the busy box says so. */
  env.suggestion = '';
  env.input.placeholder = 'Queue another message…';
  paint();
  assert.ok(!hint.classList.contains('has-suggestion'));
  assert.deepEqual([hint.children.length, hint.textContent], [0, 'Queue another message…']);
  /* A suggestion that comes while the turn runs leaves the busy placeholder as it is. */
  env.suggestion = SUGGESTION;
  paint();
  assert.ok(!hint.classList.contains('has-suggestion'), 'only while the suggestion is the placeholder');
  assert.equal(hint.textContent, 'Queue another message…');
  /* The idle box with no suggestion. */
  env.suggestion = '';
  env.input.placeholder = 'Ask Claude';
  paint();
  assert.ok(!hint.classList.contains('has-suggestion'));
  assert.equal(hint.textContent, 'Ask Claude');
});

test('the keys for the editor\'s selection after the idle placeholder are drawn as before, with no Tab key', () => {
  const env = page({ editorCtx: { selection: { startLine: 1 } }, document: { hasFocus: () => false } });
  const { hint, paint } = layer(env);
  paint();
  assert.ok(hint.classList.contains('has-keys') && !hint.classList.contains('has-suggestion'));
  assert.deepEqual(hint.children.map((k) => [k.tag, k.className, k.textContent]),
    [['span', 'input-hint-words', 'Ask Claude'], ['small', 'input-hint-keys', 'Ctrl+Esc to mention selection']]);
});

test('the box itself keeps the suggestion as its placeholder, which is what a screen reader reads', () => {
  assert.match(PAGE, /if \(C\.suggestionShows\(\{ suggestion, busy, selection: !!editorCtx\.selection, pageFocused: document\.hasFocus\(\) \}\)\) input\.placeholder = suggestion;/);
});

/* ---------- the style sheet ---------- */

test('the words and the key sit on one row, 8px apart and centred on each other', () => {
  const row = css.of(KEY, ROW);
  assert.deepEqual([row.display, row['align-items'], row.gap], ['flex', 'center', '8px']);
  /* It replaces chat.css's display: block for the shown layer. */
  assert.equal(css.of(CHAT, SHOWN).display, 'block');
  assert.ok(css.compare(css.specificity(ROW), css.specificity(SHOWN)) > 0, `${ROW} over ${SHOWN}`);
});

test('the words are in italics, cut with an ellipsis, keeping 1px at their end', () => {
  const w = css.of(KEY, WORDS);
  assert.deepEqual([w['font-style'], w.overflow, w['text-overflow'], w['white-space'], w['padding-inline-end']],
    ['italic', 'hidden', 'ellipsis', 'nowrap', '1px']);
  assert.ok(!w.color, "in the layer's own ink");
});

test('the key is a bordered cap at .85 of the chat\'s text size, weight 500, in a control\'s edge colour', () => {
  const k = css.of(KEY, CAP);
  assert.deepEqual({
    flex: k.flex, padding: k.padding, border: k.border, radius: k['border-radius'], shadow: k['box-shadow'], background: k.background,
    color: k.color, family: k['font-family'], size: k['font-size'], weight: k['font-weight'], line: k['line-height'],
  }, {
    flex: 'none', padding: '0 4px', border: '1px solid var(--cc-control-border)', radius: '4px', shadow: 'none', background: 'none',
    color: 'inherit', family: 'inherit', size: 'calc(var(--vscode-chat-font-size, 13px) * .85)', weight: '500', line: '1.35',
  });
});

test('the control edge is the quiet ink at 75%, the contrast border in a high contrast theme', () => {
  assert.equal(css.of(LOOK, P)['--cc-control-border'], 'color-mix(in srgb, var(--cc-quiet) 75%, transparent)');
  assert.ok(!css.of(LOOK, `body.vscode-light${P.slice(4)}`)['--cc-control-border'], 'the same in a light theme');
  assert.equal(css.of(LOOK, `body.vscode-high-contrast${P.slice(4)}`)['--cc-control-border'], 'var(--vscode-contrastBorder)');
});

test('the key shows only while the message box has the keyboard', () => {
  assert.equal(css.of(KEY, BLURRED).display, 'none');
  assert.ok(css.compare(css.specificity(BLURRED), css.specificity(CAP)) > 0, `${BLURRED} over ${CAP}`);
});

test('the sheet comes after the sheets whose rules it builds on, and no rule of it reaches a Codex page', () => {
  assert.ok(at('claude-suggestion-key.css') > at('chat.css'));
  assert.ok(at('claude-suggestion-key.css') > at('claude-look.css'));
  assert.ok(at('claude-suggestion-key.css') > at('claude-composer-rows.css'));
  assert.deepEqual(KEY.map((r) => r.selector.startsWith(P)), KEY.map(() => true));
  assert.equal(KEY.length, 4);
});
