// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * shared/host/text-width.js: the count for a few titles, and, when a Python on the table's Unicode version is here, the
 * count Python's unicodedata gives every assigned code point (2 where east_asian_width is W or F, else 1), which is how
 * the plugin's scripts counted width when they ran on Python and how build/width-table.py makes the table.
 */
const cp = require('child_process');
const path = require('path');

module.exports = async ({ eq, note, root }) => {
  const { UNICODE, width } = require(path.join(root, 'shared', 'host', 'text-width.js'));
  eq(['Fix the build', '修好构建', 'ＡＢ', '😀', '\u{20000}', 'á', 'á', ''].map(width), [13, 8, 4, 2, 2, 1, 2, 0],
    'text-width counts a wide character as 2 and every other code point as 1');
  eq(width(42), 2, 'text-width counts a number by its digits');

  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: text-width was not compared with unicodedata'); return; }
  const script = [
    'import unicodedata',
    'print(unicodedata.unidata_version)',
    "print(''.join(str(2 if unicodedata.east_asian_width(chr(c)) in ('W', 'F') else 1) if unicodedata.category(chr(c)) != 'Cn' else '-'",
    '              for c in range(0x110000) if not 0xd800 <= c <= 0xdfff))',
  ].join('\n');
  const run = cp.spawnSync(python, ['-B', '-c', script], { encoding: 'utf8', maxBuffer: 8 << 20 });
  eq([run.status, (run.stderr || '').trim()], [0, ''], 'Python reads every code point\'s width from unicodedata');
  if (run.status !== 0) return;
  const [version, counts] = run.stdout.split('\n');
  if (version !== UNICODE) {
    note(`this Python's Unicode is ${version}, the table's ${UNICODE}: the comparison over every code point was skipped`);
    return;
  }
  const differ = [];
  let i = 0;
  for (let c = 0; c < 0x110000; c++) {
    if (c >= 0xd800 && c <= 0xdfff) continue;
    const py = counts[i++];
    if (py !== '-' && py !== String(width(String.fromCodePoint(c)))) differ.push(c.toString(16));
  }
  eq(differ.slice(0, 5), [], 'text-width and unicodedata count every assigned code point the same');
};
