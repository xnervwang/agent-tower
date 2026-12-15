// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' style rules keep :has() off the whole page. A :has() on the root, the body, #middle or the log with
 * more of the selector after it (`#log:has(> .x) ~ #welcome`, `body:has(> #pageHead) #btn`) makes that element an
 * anchor the browser checks again after any change below it, and then it compares every element of the log with the
 * features of all the page's :has() rules: in a long conversation each keystroke, each scroll step that moves the pinned
 * message and each streamed word then costs tens of milliseconds. A :has() on the element the rule styles (the subject)
 * only has that element looked at again, so the root may carry one.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const WHOLE_PAGE = /^(?:html|:root|body|#middle|main|#log)(?![\w-])/;

/* The selectors of every style rule in `css`, at-rule headers left out. */
function selectorsOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const re = /([^{};]+)\{/g;
  let m;
  while ((m = re.exec(text))) {
    const prelude = m[1].trim();
    if (!prelude || prelude.startsWith('@')) continue;
    out.push(...splitTop(prelude, ','));
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

/* `s` cut at each `sep` outside brackets and quotes. */
function splitTop(s, sep) {
  const parts = [];
  let depth = 0, quote = '', cur = '';
  for (const ch of s) {
    if (quote) { if (ch === quote) quote = ''; cur += ch; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && ch === sep) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts;
}

/* The compound selectors of a complex selector, in order: what lies between its combinators outside brackets. */
function compoundsOf(sel) {
  const out = [];
  let depth = 0, quote = '', cur = '';
  for (const ch of sel) {
    if (quote) { if (ch === quote) quote = ''; cur += ch; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && /[\s>~+]/.test(ch)) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/* The selectors in `css` with a :has() on the whole page that is not their subject. */
function wholePageAnchors(css) {
  return selectorsOf(css).filter((sel) => {
    const parts = compoundsOf(sel);
    return parts.some((c, i) => i < parts.length - 1 && c.includes(':has(') && WHOLE_PAGE.test(c));
  });
}

test('the helpers find a :has() on the log or the body that is not the subject, and leave a subject :has() alone', () => {
  assert.deepEqual(wholePageAnchors('#log:has(> :not(#status, #queued:empty)) ~ #welcome {\n  display: none;\n}'), ['#log:has(> :not(#status, #queued:empty)) ~ #welcome']);
  assert.deepEqual(wholePageAnchors('/* a */ body:has(> #pageHead) #tools #historyBtn { display: none; }'), ['body:has(> #pageHead) #tools #historyBtn']);
  assert.deepEqual(wholePageAnchors('@media (max-width: 10px) { main#log:has(.x) .y { color: red; } }'), ['main#log:has(.x) .y']);
  assert.deepEqual(wholePageAnchors(':root[data-place="tab"]:has(> body:not([data-agent="Codex"])) { --x: 1; }'), [], 'the root as the subject');
  assert.deepEqual(wholePageAnchors('body:not([data-agent="Codex"]) .code:has(> .code-lang) > pre { margin: 0; }'), [], 'a code block as the anchor');
  assert.deepEqual(wholePageAnchors('#logo:has(.x) .y { margin: 0; }, .a { b: c; }'), [], 'another id that starts the same');
});

test('no stylesheet of the chat pages puts a :has() that is not the subject on the root, the body, #middle or the log', () => {
  const found = [];
  for (const name of fs.readdirSync(MEDIA).filter((n) => n.endsWith('.css')).sort()) {
    for (const sel of wholePageAnchors(fs.readFileSync(path.join(MEDIA, name), 'utf8'))) found.push(`${name}: ${sel}`);
  }
  assert.deepEqual(found, []);
});
