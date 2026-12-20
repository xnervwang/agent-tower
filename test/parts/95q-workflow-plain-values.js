// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * GitHub does not run a workflow file it cannot read as YAML: a push lists a failed run named after the file, with no
 * jobs, and a tag pushed for a release publishes nothing. One way to write such a file is a plain value, one not in
 * quotes and not a block (| or >), with a colon and a space inside it, which YAML reads as a mapping:
 *
 *   run: node -e "f({ a: 1 })"
 *
 * Here every `run:`, `name:` and `if:` value in .github/workflows/ that starts on the key's own line is either quoted, a
 * block, or free of ": " and of " #" (which starts a comment). The suite has no YAML parser, so this reads the lines.
 */
const fs = require('fs');
const path = require('path');

/* The value after `key:` on a line of a workflow, or null when the line has no such key. */
const valueOf = (line) => {
  const m = /^\s*(?:-\s+)?(run|name|if):\s+(.*)$/.exec(line);
  return m ? { key: m[1], value: m[2] } : null;
};

/* Whether YAML reads `value`, written after a key on one line, as the plain text it looks like. */
const readsAsText = (value) => {
  const v = value.trim();
  if (!v || /^[|>][-+]?\d*\s*(#.*)?$/.test(v)) return true;
  if (/^'([^']|'')*'\s*(#.*)?$/.test(v) || /^"([^"\\]|\\.)*"\s*(#.*)?$/.test(v)) return true;
  if (/^['"]/.test(v)) return false;
  return !/:\s/.test(v) && !/\s#/.test(v);
};

module.exports = ({ eq, root }) => {
  eq([readsAsText('node -e "f()"'), readsAsText('|'), readsAsText("'a: b'"), readsAsText('"a: b"'), readsAsText('${{ x }}'),
    readsAsText('node -e "f({ a: 1 })"'), readsAsText('Make it # now'), readsAsText('Step: two')],
  [true, true, true, true, true, false, false, false],
  'a plain value with ": " or " #" inside is not read as the text it looks like; a quoted value or a block is');
  const dir = path.join(root, '.github', 'workflows');
  const wrong = [];
  for (const f of fs.readdirSync(dir).filter((n) => /\.ya?ml$/.test(n)).sort()) {
    fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*#/.test(line)) return;
      const kv = valueOf(line);
      if (kv && !readsAsText(kv.value)) wrong.push(`${f}:${i + 1} ${kv.key}`);
    });
  }
  eq(wrong, [], 'every run, name and if value in .github/workflows/ reads as YAML text: quoted, a block, or without ": " and " #"');
};
