// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window tests copy, cut and paste with the keys of the system they run on: a press of Control+C, Control+X or
 * Control+V written as such does nothing on macOS, where those are Meta+C, Meta+X and Meta+V, and the clipboard the
 * step reads back is left as it was. The steps that read back a copy of two lines or more expect Windows' CRLF there
 * (claude-out-lines.js, claude-shared-indent.js, claude-out-fold.js).
 */
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, root }) => {
  const dir = path.join(root, 'test', 'vscode');
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); } else if (e.name.endsWith('.js')) files.push(p);
    }
  };
  walk(dir);
  const fixed = [];
  for (const f of files) {
    fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/\.press\(\s*(['"`])Control\+[CVX]\1/i.test(line)) fixed.push(`${path.relative(root, f)}:${i + 1}`);
    });
  }
  eq([files.length > 50, fixed], [true, []], 'no window test presses Control+C, Control+X or Control+V as such: it picks Meta on macOS');

  const lines = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const crlf = /process\.platform === 'win32' \? '\\r\\n' : '\\n'/;
  const multi = ['test/vscode/chat/lib/claude-out-lines.js', 'test/vscode/chat/lib/claude-shared-indent.js', 'test/vscode/chat/lib/claude-out-fold.js'];
  eq(multi.map((rel) => crlf.test(lines(rel))), multi.map(() => true),
    'the steps that copy two lines or more expect CRLF between them on Windows, LF elsewhere');
};
