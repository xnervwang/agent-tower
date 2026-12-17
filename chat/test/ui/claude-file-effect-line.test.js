// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a write's words sit on Claude Code's request card for a file, as the Claude Code panel's new look lays out its
 * folder line (media/chat.css, the line chat.js paintFileCard draws): "Creates the file." and the other words of a
 * write stay on the folder's line, at its right end, while the folder at its own width, up to 22em, leaves them room,
 * and go under it, starting at the line's left, when it does not. Where calc-size() is not known the folder asks for its
 * whole width. No rule gives the words, or an edit's counts, a line of their own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const SHEETS = fs.readdirSync(MEDIA).filter((f) => f.endsWith('.css')).map((f) => ({ file: f, text: fs.readFileSync(path.join(MEDIA, f), 'utf8') }));
const SUPPORTED = '@supports (flex-basis: calc-size(max-content, size))';
const UNSUPPORTED = '@supports not (flex-basis: calc-size(max-content, size))';

/* The style sheet's rules in order: { at, selector, decl } for each selector of each rule, `at` the conditions of the
   @media and @supports blocks it is in, outermost first, joined by ' / ' ('' for none). */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const read = (body, at) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim().replace(/\s+/g, ' ');
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@(media|supports)\b/.test(head)) read(inner, at ? `${at} / ${head}` : head);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const c = part.indexOf(':');
          if (c > 0) decl[part.slice(0, c).trim()] = part.slice(c + 1).trim();
        }
        for (const selector of head.split(',').map((s) => s.trim())) out.push({ at, selector, decl });
      }
      i = j;
    }
  };
  read(text, '');
  return out;
}
const RULES = rulesOf(CSS);
const declOf = (selector, at = '') => {
  const got = {};
  for (const r of RULES) if (r.selector === selector && r.at === at) Object.assign(got, r.decl);
  return got;
};

test("a write's words keep to the folder's line: no rule gives them, or an edit's counts, a line of their own", () => {
  assert.deepEqual(declOf('.cc-file-line.has-words .cc-file-effect'), { 'margin-left': '0' },
    'a write only drops the push to the right end, so that once its words go under the folder they start at its left');
  const own = SHEETS.flatMap((s) => rulesOf(s.text).filter((r) => /cc-file-effect/.test(r.selector)
    && (/^100%$/.test(r.decl['flex-basis'] || '') || /\b100%$/.test(r.decl.flex || '') || r.decl.width === '100%' || r.decl.display === 'block'))
    .map((r) => `${s.file}: ${r.selector}`));
  assert.deepEqual(own, [], 'no style sheet sends the words onto a line of their own');
  assert.match(PAGE, /entry\.fileLine\.classList\.toggle\('has-words', !!file\.effect\);/, 'has-words marks a card whose line says what a write does');
});

test("where calc-size() is known a write's folder asks for its own width up to 22em, and for its whole width where it is not", () => {
  assert.deepEqual(declOf('.cc-file-line.has-words .cc-file-dir', SUPPORTED), { 'flex-basis': 'calc-size(max-content, min(size, 22em))' });
  assert.deepEqual(declOf('.cc-file-line.has-words .cc-file-dir', UNSUPPORTED), { 'flex-basis': 'auto' });
  assert.deepEqual(declOf('.cc-file-line.has-words .cc-file-dir'), {}, 'outside the two blocks the folder keeps the basis every folder has');
  const both = RULES.filter((r) => r.selector === '.cc-file-line.has-words .cc-file-dir').map((r) => r.at);
  assert.deepEqual(both, [SUPPORTED, UNSUPPORTED], 'the two blocks test the same feature, one for each answer');
});

test("the folder grows into the rest of the line, so the words that fit beside it sit at the line's right end", () => {
  const line = declOf('.cc-file-line');
  assert.equal(line.display, 'flex');
  assert.equal(line['flex-wrap'], 'wrap', 'words that do not fit go to the next line');
  assert.equal(line['column-gap'], '12px', '12px between the folder and the words beside it');
  const dir = declOf('.cc-file-dir');
  assert.equal(dir.flex, '1 1 9em', 'the folder grows into the room the words leave it, and can shrink below its own width');
  assert.equal(dir['min-width'], '0');
  const effect = declOf('.cc-file-effect');
  assert.equal(effect['margin-left'], 'auto', "an edit's counts keep to the right end even under the folder");
  assert.equal(effect['max-width'], '100%', 'words longer than the line wrap within it');
  /* The other style sheets leave the line's layout to these rules: they set its inks and margins only, but for the
     folder of a write's line on a card whose view is under 600, at most 9em wide (claude-view-under.css). */
  const LAYOUT = ['flex', 'flex-basis', 'flex-grow', 'flex-shrink', 'flex-wrap', 'margin-left', 'column-gap', 'gap', 'justify-content', 'order', 'width', 'max-width'];
  const under600 = (s, r) => s.file === 'claude-view-under.css' && /\[data-view-under~="600"\] \.cc-file-line\.has-words > \.cc-file-dir$/.test(r.selector)
    && Object.keys(r.decl).every((p) => p === 'flex-basis');
  const elsewhere = SHEETS.filter((s) => s.file !== 'chat.css').flatMap((s) => rulesOf(s.text)
    .filter((r) => /\.cc-file-(line|dir|effect)\b/.test(r.selector) && LAYOUT.some((p) => p in r.decl) && !under600(s, r)).map((r) => `${s.file}: ${r.selector}`));
  assert.deepEqual(elsewhere, []);
  const steps = SHEETS.filter((s) => s.file === 'claude-view-under.css').flatMap((s) => rulesOf(s.text).filter((r) => under600(s, r)).map((r) => r.decl['flex-basis']));
  assert.deepEqual(steps.sort(), ['9em', 'calc-size(max-content, min(size, 9em))'], "under 600 a write's folder is at most 9em wide beside its words");
});
