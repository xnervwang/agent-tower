// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The file names a Codex conversation's text documents are written under (src/engines/codex/documents.js fileNameOf):
 * a card's name such as a notebook cell's, a problem's or a failed test's, often with a colon or quotes in it, becomes
 * a name every platform can write, the same on each: none of < > : " | ? * in it, each made "_". Two documents whose
 * names come out the same are still two files, and each keeps its own name for the message and its card
 * (test/parts/96zzq-codex-documents.js checks the card's name).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const docs = require(path.join(root, 'src', 'engines', 'codex', 'documents.js'));
  const names = ['Cell 1 of scratch-nb.ipynb', 'Problem: Value expected', 'Failed test: test_totals_add_up',
    'Problem: "total" is not defined', 'Why <a> | <b>?', 'glob *.txt', 'a:b', 'a?b'];
  const files = names.map((n) => docs.fileNameOf(n));
  eq(files.filter((f) => /[<>:"|?*]/.test(f)), [], 'no document\'s file name holds < > : " | ? or *, which a Windows file name cannot, and a colon would name a stream there');
  eq(files, ['Cell 1 of scratch-nb.ipynb', 'Problem_ Value expected', 'Failed test_ test_totals_add_up',
    'Problem_ _total_ is not defined', 'Why _a_ _ _b__', 'glob _.txt', 'a_b', 'a_b'], 'each of them is made "_", the rest of the name kept');
  eq(docs.fileNameOf('a\u0007:b\n'), 'a_b', 'with the control characters taken out as before');
  eq(docs.fileNameOf('dir/Problem: x'), 'Problem_ x', 'and only the name\'s last part kept, as before');

  const folder = path.join(tmp('codex-doc-names'), 'documents');
  const data = (s) => Buffer.from(s, 'utf8').toString('base64');
  const out = await docs.write([{ kind: 'text', name: 'a:b', data: data('first') }, { kind: 'text', name: 'a?b', data: data('second') }], folder);
  eq([out.map((o) => o.name), out[0] && out[1] && out[0].path !== out[1].path, out.map((o) => fs.readFileSync(o.path, 'utf8'))],
    [['a_b', 'a_b'], true, ['first', 'second']], 'two documents whose names come out the same are written to two files, each with its own words');
  eq(out.map((o) => o.shown), ['a:b', 'a?b'], 'and each keeps its own name, which the message gives its file and its card shows');
};
