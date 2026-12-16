// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The send button with nothing to send in a high contrast theme, as the Claude Code panel's new look draws its own.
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

test("with nothing to send in a high contrast theme, a Claude Code or OpenCode page's send button has no fill and a dashed edge in the contrast border, its arrow in the disabled ink", () => {
  assert.deepEqual(declsOf('body.vscode-high-contrast:not([data-agent="Codex"]) #send.empty'), {
    opacity: '1', background: 'transparent', 'border-style': 'dashed', 'border-color': 'var(--vscode-contrastBorder, transparent)',
    color: 'color-mix(in srgb, var(--vscode-disabledForeground) 60%, var(--page-bg))',
  });
  /* A dark or light theme keeps what it had. */
  assert.deepEqual(declsOf('#send.empty'), { opacity: '0.4' });
  assert.match(CSS, /\nbody\[data-agent="Claude Code"\]:not\(\.vscode-high-contrast\) #send\.empty \{\n\s*opacity: 1;\n\s*background: var\(--cc-tint\);/);
});
