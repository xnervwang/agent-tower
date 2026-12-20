// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room between a call's name and the file's name on a file's row that shows its folder, on a Claude Code or
 * OpenCode page (media/tool-file-row.css), as the Claude Code panel's new look leaves it after "Read " and its 3px
 * margin: a space in the name's own font, then 3px, the space drawn by the font rather than a fixed width, and kept
 * on the name's line. A Codex page keeps its own rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ORDER } = require('./page-order');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const SHEET = read('tool-file-row.css');
const CHAT = chatText.style();

/* Each rule of a sheet: its selectors, split at top-level commas, and its declarations. */
function rules(css) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().replace(/^@[^{]*$/, '');
    if (!sel) continue;
    out.push({ selectors: sel.split(/,(?![^(]*\))/).map((s) => s.trim()), body: m[2] });
  }
  return out;
}
const declared = (body, prop) => {
  const m = body.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`));
  return m ? m[1].trim() : null;
};

const NAME = 'body[data-look="panel"] .tool-head:has(> .tool-dir:not([hidden])) > .tool-lead > .tool-name';

test('the name of a file\'s row that shows its folder has 3px after it, not 6px', () => {
  const own = rules(SHEET).filter((r) => r.selectors.includes(NAME));
  assert.equal(own.length, 1, 'one rule for the name of such a row');
  assert.equal(declared(own[0].body, 'margin-right'), '3px');
  assert.ok(!/margin-right:\s*6px/.test(SHEET.replace(/\/\*[\s\S]*?\*\//g, '')), 'no 6px margin left in the sheet');
});

test('before those 3px a space follows the name, in the name\'s own font, so its width is the font\'s', () => {
  const after = rules(SHEET).filter((r) => r.selectors.includes(`${NAME}::after`));
  assert.equal(after.length, 1, 'one rule for what follows the name');
  assert.equal(declared(after[0].body, 'content'), '" "', 'a plain space, the same character as the panel\'s "Read "');
  for (const p of ['font', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'word-spacing', 'width', 'margin', 'padding', 'display', 'position']) {
    assert.equal(declared(after[0].body, p), null, `the space keeps the name's ${p}`);
  }
});

test('the space stays on the name\'s line: the name does not wrap, and nothing lets the space break', () => {
  const name = rules(CHAT).find((r) => r.selectors.includes('.tool-name'));
  assert.ok(name, 'chat.css has a rule for every call\'s name');
  assert.equal(declared(name.body, 'white-space'), 'nowrap', 'the name and the space after it are one unbroken run');
  const after = rules(SHEET).find((r) => r.selectors.includes(`${NAME}::after`));
  assert.equal(declared(after.body, 'white-space'), null, 'the space keeps the name\'s nowrap');
});

test('every rule of these is for a Claude Code or OpenCode page, none for a Codex page', () => {
  for (const r of rules(SHEET).filter((x) => x.selectors.some((s) => s.startsWith(NAME)))) {
    for (const s of r.selectors) assert.ok(s.startsWith('body[data-look="panel"]'), s);
  }
});

test('no sheet the page loads after tool-file-row.css gives a call row\'s name another margin or puts words after it', () => {
  const later = ORDER.slice(ORDER.indexOf('tool-file-row.css') + 1).filter((f) => f.endsWith('.css'));
  assert.ok(later.length > 0 && later.includes('claude-row-look.css'), 'the sheets after it are known');
  const found = [];
  for (const f of later) {
    for (const r of rules(read(f))) {
      for (const s of r.selectors) {
        if (!/\.tool-head[^,]*\.tool-name/.test(s)) continue;
        /* The rows of an MCP call and of a failed command (claude-call-heads.css) are not file rows: their text is one
           run, which holds the name's space and dot. Nor is a subagent's call (claude-running-rows.css), whose name is
           followed by a dot when the row names the subagent's kind. */
        if (/\.(?:mcp-row|mcp-call|cc-shell|agent-row)\b/.test(s)) continue;
        if (/::after\b/.test(s) || declared(r.body, 'margin-right') !== null || declared(r.body, 'margin') !== null) found.push(`${f}: ${s}`);
      }
    }
  }
  assert.deepEqual(found, []);
});
