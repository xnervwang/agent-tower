// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How tall the message box's words grow before they scroll: on a Claude Code or OpenCode page as the Claude Code
 * panel's new look lets its own grow, on a Codex page as Codex's does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* The declarations of the rules of chat.css whose selector is `sel` exactly, a later rule's over an earlier one's, each
   value with its runs of white space made one space. */
function declsOf(sel) {
  const out = {};
  const open = `\n${sel} {\n`;
  for (let i = CSS.indexOf(open); i >= 0; i = CSS.indexOf(open, i + 1)) {
    const body = CSS.slice(i + open.length, CSS.indexOf('\n}', i)).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const part of body.split(';')) {
      const m = /^\s*([-\w]+)\s*:\s*([\s\S]+?)\s*$/.exec(part);
      if (m) out[m[1]] = m[2].replace(/\s+/g, ' ');
    }
  }
  return out;
}

test("a Claude Code or OpenCode page's box grows to 36% of the page's height, a Codex page's to a quarter in whole lines, as each panel's", () => {
  assert.equal(declsOf('body:not([data-agent="Codex"]) #input')['max-height'], 'calc(36vh + 22px)');
  assert.equal(declsOf('body[data-agent="Codex"] #input')['max-height'], 'calc(min(25vh, max(1lh, round(down, 25vh, 1lh))) + 20px)');
  /* 22px is the padding over and under the words of claude-composer-rows.css, 20px the base rule's. */
  const rows = fs.readFileSync(path.join(ROOT, 'media', 'claude-composer-rows.css'), 'utf8');
  assert.match(rows, /\nbody:not\(\[data-agent="Codex"\]\) #input \{\n\s*padding-top: 12px;\n\s*padding-bottom: 10px;\n\}/);
  assert.match(declsOf('#input').padding, /^10px /);
  /* Dark 2026, a page 393 by 799: the panel's text box measured 309.6px high with 16 lines in it. */
  assert.equal(Math.round((0.36 * 799 + 22) * 10) / 10, 309.6);
});
