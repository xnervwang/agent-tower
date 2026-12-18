// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row that goes into the log is styled on its own, not with the whole log again. Chromium files a rule with a + or
 * ~ under the class, id or attribute of the part before the combinator; a part with none of them (input:checked,
 * thead, span, *) files it under every element, and so does a :not(), :is() or :where() in that part with an
 * alternative that has none. Each time an element goes in, Chromium checks the rules filed under its previous siblings
 * and those filed under every element against all the elements below their parent. When such a rule's element after
 * the combinator, or its last element, is matched by its tag alone (span, td, svg) or by nothing (*), every element of
 * that tag in the log is styled again: with a long conversation's code and tables, more than a hundred thousand for
 * each slice of rows the page draws (media/chat.js showStaged). So none of the page's own style sheets has one.
 *
 * A :has() that looks at an element's later siblings (~) has Chromium, each time an element goes in, go back over all
 * the siblings before it and style again each that any :has() rule looks at, below it too: a row put at the end of a
 * long conversation's log (your message sent, the next step of a turn) styles most of the log again. The one such rule
 * the page had, which shows Copy and Bookmark under the last reply on a Claude Code page, reads a class the page puts
 * on that reply instead (media/chat.js markLines, P.lastReplies).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* The parts of `text` between `sep` characters outside brackets and quotes. */
function split(text, sep) {
  const out = [];
  let depth = 0, quote = '', cur = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) { cur += ch; if (ch === '\\') { cur += text[++i] || ''; } else if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '\\') { cur += ch + (text[++i] || ''); continue; }
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && sep.includes(ch)) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}
/* Selector `sel` as its compounds, each with the combinator before it ('' for the first, ' ' for a descendant). */
function compounds(sel) {
  const out = [];
  let depth = 0, quote = '', cur = '', comb = '', gap = false;
  const s = sel.trim();
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) { cur += ch; if (ch === '\\') cur += s[++i] || ''; else if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '\\') { cur += ch + (s[++i] || ''); continue; }
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && /[\s>+~]/.test(ch)) {
      if (cur) { out.push({ comb, part: cur }); cur = ''; comb = ''; gap = true; }
      if (ch !== ' ' && !/\s/.test(ch)) comb = ch;
      else if (!comb && gap) comb = ' ';
      continue;
    }
    if (gap && !comb) comb = ' ';
    gap = false;
    cur += ch;
  }
  if (cur) out.push({ comb, part: cur });
  if (out.length) out[0].comb = '';
  return out;
}
/* The functional pseudo-classes at the top of compound `part`: [{ name, list }], `list` the selectors they take. */
function functional(part) {
  const out = [];
  const re = /:([-\w]+)\(/g;
  let depth = 0, quote = '';
  for (let i = 0; i < part.length; i++) {
    const ch = part[i];
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '[') { depth++; continue; }
    if (ch === ']') { depth--; continue; }
    if (depth || ch !== ':') continue;
    re.lastIndex = i;
    const m = re.exec(part);
    if (!m || m.index !== i) continue;
    let level = 1, j = re.lastIndex;
    for (; j < part.length && level; j++) { if (part[j] === '(') level++; else if (part[j] === ')') level--; }
    out.push({ name: m[1].toLowerCase(), list: split(part.slice(re.lastIndex, j - 1), ',').map((x) => x.trim()).filter(Boolean) });
    i = j - 1;
  }
  return out;
}
/* Compound `part` with its functional pseudo-classes' arguments taken out. */
const bare = (part) => {
  let out = '', level = 0, quote = '', bracket = 0;
  for (let i = 0; i < part.length; i++) {
    const ch = part[i];
    if (quote) { if (!level) out += ch; if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; if (!level) out += ch; continue; }
    if (ch === '[') bracket++;
    if (ch === ']') bracket--;
    if (!bracket && ch === '(') { level++; continue; }
    if (!bracket && ch === ')') { level--; continue; }
    if (!level) out += ch;
  }
  return out;
};
const SETS = new Set(['is', 'where', 'matches', '-webkit-any']);
/* True when compound `part` is filed under a class, id or attribute of its own: one at its top, or an :is() or
   :where() every alternative of which ends in one. */
function keyed(part) {
  if (/(^|[^\\])[.#[]/.test(bare(part))) return true;
  return functional(part).some((f) => SETS.has(f.name) && f.list.length
    && f.list.every((alt) => { const c = compounds(alt); return c.length && keyed(c[c.length - 1].part); }));
}
/* True when compound `part`, before a + or ~, files its rule under every element: it is not keyed, or a :not(),
   :is() or :where() in it has an alternative with a compound that would be. :has() is filed otherwise. */
function everyElement(part) {
  if (!keyed(part)) return true;
  return functional(part).some((f) => (SETS.has(f.name) || f.name === 'not')
    && f.list.some((alt) => compounds(alt).some((c) => everyElement(c.part))));
}
/* The rules of selector `sel` that would style every element of a tag below an element's parent each time the element
   goes in: for each + or ~ after a part filed under every element, the element at the end of that run of siblings
   and the selector's last element, when either is matched by its tag alone or by nothing. */
function tagWide(sel) {
  const c = compounds(sel);
  const out = [];
  for (let k = 1; k < c.length; k++) {
    if (c[k].comb !== '+' && c[k].comb !== '~') continue;
    if (!everyElement(c[k - 1].part)) continue;
    let end = k;
    while (end + 1 < c.length && (c[end + 1].comb === '+' || c[end + 1].comb === '~')) end++;
    const wide = [c[end], c[c.length - 1]].filter((x) => !keyed(x.part));
    if (wide.length) out.push(`${c[k - 1].part} ${c[k].comb} … ${wide.map((x) => x.part).join(', ')}`);
  }
  return out;
}
/* The :has() arguments of selector `sel`, at any depth, with a ~ in them. */
function laterSiblings(sel) {
  const out = [];
  const walk = (s) => {
    for (const { part } of compounds(s)) {
      for (const f of functional(part)) {
        if (f.name === 'has') for (const arg of f.list) if (/^~|[\s)\]]~/.test(arg) || compounds(arg).some((c) => c.comb === '~')) out.push(arg);
        for (const arg of f.list) walk(arg.replace(/^[>+~]\s*/, ''));
      }
    }
  };
  walk(sel);
  return out;
}
/* The page's own style sheets: [name, text]. */
function ownSheets() {
  return pageFiles.STYLES.filter(([folder]) => pageFiles.OWN.has(folder))
    .map(([folder, name]) => [name, fs.readFileSync(path.join(ROOT, ...pageFiles.FOLDERS[folder], name), 'utf8')]);
}
/* Each selector of style sheet `css` with the line its rule starts on; @keyframes and @font-face are left out. */
function selectors(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const out = [];
  const read = (from, to) => {
    let i = from;
    while (i < to) {
      const open = text.indexOf('{', i);
      if (open < 0 || open >= to) break;
      const head = text.slice(i, open).replace(/^[\s;}]+/, '');
      let depth = 1, j = open + 1;
      while (j < to && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      const line = text.slice(0, i + text.slice(i, open).search(/\S/)).split('\n').length;
      if (/^@(media|supports|container|layer|scope|document)\b/.test(head)) read(open + 1, j - 1);
      else if (!head.startsWith('@')) for (const s of split(head, ',')) if (s.trim()) out.push({ line, selector: s.trim().replace(/\s+/g, ' ') });
      i = j;
    }
  };
  read(0, text.length);
  return out;
}

test('a rule is caught when the part before its + or ~ has no class, id or attribute and a tag is all it styles after', () => {
  const caught = (s) => tagWide(s).length > 0;
  assert.ok(caught('.question.settled .q-option input:checked + span'));
  assert.ok(caught('.md thead + tbody > tr:first-child > td'));
  assert.ok(caught('.tool-out .problem > span + span'));
  assert.ok(caught('.cx-fb-logs input:checked + .cx-fb-tick svg'), 'its last element, a tag, below the sibling');
  assert.ok(caught('.q-option input[type]:not(:checked) + span'), 'a :not() alternative with no class, id or attribute');
  assert.ok(caught('.a > * + *'));
  assert.ok(!caught('.q-option input:where([type]):checked + span'), ':where() gives the part an attribute');
  assert.ok(!caught('.q-option input:where([type]):not(:where([type]):checked) + span'));
  assert.ok(!caught('.q-option input:where([type]):not(.q-other) + span'));
  assert.ok(!caught('body .md p + .md-table.boxed'), 'a class after the combinator styles only the elements of that class');
  assert.ok(!caught('.perm-title > * + .perm-summary:not(:empty)::before'));
  assert.ok(!caught('body .tool.tl.open + [hidden] + .msg.user'));
  assert.ok(!caught('.md tbody:not(:first-child) > tr:first-child > td'), 'no + or ~ at all');
  assert.ok(!caught('.msg.reply:not(:has(~ .tl, ~ .msg.user)) > .reply-acts'), ':has() is filed otherwise');
  assert.ok(!caught('body:not([data-agent="Claude Code"]) .x ~ span'));
});

test('none of the chat page\'s own style sheets has a sibling rule that styles every element of a tag as a row goes in', () => {
  const sheets = ownSheets();
  assert.ok(sheets.length > 10, 'the page\'s style sheets are found');
  const found = [];
  for (const [name, text] of sheets) {
    for (const { line, selector } of selectors(text)) {
      for (const what of tagWide(selector)) found.push(`${name}:${line} ${selector} (${what})`);
    }
  }
  assert.deepEqual(found, []);
});

test('a :has() with a ~ in it is caught, one that looks at the next sibling or below is not', () => {
  assert.deepEqual(laterSiblings('body .msg.reply:not(:has(~ .tl, ~ .msg.user:not(.queued-msg))) > .reply-acts > .reply-act'), ['~ .tl', '~ .msg.user:not(.queued-msg)']);
  assert.deepEqual(laterSiblings('.x:has(+ .a ~ .b)'), ['+ .a ~ .b']);
  assert.deepEqual(laterSiblings('.md :is(p, h1):has(+ .md-table.boxed)'), []);
  assert.deepEqual(laterSiblings('.code:has(> .wrap-code) > .code-lang'), []);
  assert.deepEqual(laterSiblings('.a:has(.b ~ .c)'), ['.b ~ .c'], 'siblings below the element too: an element going in has Chromium go back over the ones before it');
});

test('none of the chat page\'s own style sheets has a :has() with a ~ in it', () => {
  const found = [];
  for (const [name, text] of ownSheets()) {
    for (const { line, selector } of selectors(text)) if (laterSiblings(selector).length) found.push(`${name}:${line} ${selector}`);
  }
  assert.deepEqual(found, []);
});

test('lastReplies picks the replies that no step of a turn or message of the user\'s follows, a queued message not counting', () => {
  const R = { reply: true, ends: true };
  const tool = { reply: false, ends: true };
  const user = { reply: false, ends: true };
  const other = { reply: false, ends: false };
  assert.deepEqual(P.lastReplies([user, R, tool, R]), [3]);
  assert.deepEqual(P.lastReplies([user, R, other, other]), [1], 'a notice, the status line or a queued message after it does not end it');
  assert.deepEqual(P.lastReplies([user, R, R]), [2], 'a reply is a step: the reply after the first ends it');
  assert.deepEqual(P.lastReplies([R, tool]), []);
  assert.deepEqual(P.lastReplies([R, user]), [], 'your next message ends it');
  assert.deepEqual(P.lastReplies([]), []);
});

test('a page marks those replies the same way as the lines, and shows their Copy and Bookmark based on that mark', () => {
  const from = PAGE.indexOf('  function markLines() {');
  const body = PAGE.slice(from, PAGE.indexOf('\n  function showStaged(', from));
  assert.match(body, /const last = new Set\(P\.lastReplies\(kids\.map\([\s\S]*if \(AGENT !== 'Codex'\) \{/, 'on every page, before the extra space that only a Claude Code or OpenCode page keeps');
  /* A step ends the replies before it, and so does your next message, except for the Interrupted row of a turn you
     stopped on a Claude Code or OpenCode page and a hidden row on a Codex page (claude-reply-room.test.js covers what
     the Interrupted row does). */
  assert.match(body, /const ends = \(c, n\) => \(c\.contains\('tl'\) && \(AGENT === 'Codex' \? shown\(n\) : !c\.contains\('interrupted-row'\)\)\) \|\| \(c\.contains\('msg'\) && c\.contains\('user'\) && !c\.contains\('queued-msg'\)\);/);
  assert.match(body, /P\.lastReplies\(kids\.map\(\(n\) => \{\n\s*const c = n\.classList;\n\s*return \{ reply: said\(c\), ends: ends\(c, n\) \};/);
  assert.match(body, /n\.classList\.toggle\('last-reply', last\.has\(n\)\)/);
  const SHOWN = ['body[data-agent="Codex"] .msg.reply.last-reply > .reply-acts > .reply-act,',
    'body[data-agent]:not([data-agent="Codex"]) .msg.reply.last-reply.turn-tail > .reply-acts > .reply-act,'];
  assert.ok(SHOWN.every((x) => CSS.includes(x)));
  assert.ok(!/last-reply/.test(SHOWN.reduce((t, x) => t.split(x).join(''), CSS).replace(/\(\.last-reply, chat\.js markLines\)/g, '')), 'nothing else reads the mark');
});
