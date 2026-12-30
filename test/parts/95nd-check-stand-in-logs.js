// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The checks that read a log a stand-in program appends JSON lines to (the FAKE_…LOG files, such as FAKE_CODEX_LOG of
 * test/fake-codex-app-server.js) read it with readJsonLines() (test/lib/jsonl.js), which leaves out the line the
 * stand-in is still writing. Read whole, split on newlines and parsed line by line, such a log throws on that line
 * whenever a check reads it while the stand-in is writing, as right after a notification the stand-in does not answer.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

/* The name a file hands a stand-in its log under (`FAKE_CODEX_LOG: log`, `FAKE_AGY_LOG: agentLog`, `logOf(name)`), and a
   whole read whose file starts with such a name. A file's other JSON-lines files, such as conversation records, whose
   last line need not end in a newline, are not the stand-ins' logs. */
const HANDED = /\bFAKE_[A-Z_]*LOG\s*:\s*([A-Za-z_$][\w$]*)/g;
const WHOLE = /readFileSync\(((?:[^()]|\([^()]*\))*?), 'utf8'\)\.split\('\\n'\)\.filter\(Boolean\)\.map\(\(?l\)? => JSON\.parse\(l\)\)/g;

module.exports = ({ eq, tmp, root }) => {
  const log = path.join(tmp('stand-in-log'), 'log.jsonl');
  fs.writeFileSync(log, '{"method":"initialize","params":{}}\n{"method":"initialized"');
  eq(readJsonLines(log).map((r) => r.method), ['initialize'], 'readJsonLines leaves out a line the stand-in has not finished writing');

  const found = [];
  const walk = (dir) => {
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const d of names) {
      const abs = path.join(dir, d.name);
      if (d.isDirectory()) { if (d.name !== 'node_modules') walk(abs); continue; }
      if (!d.name.endsWith('.js') || abs === __filename) continue;
      const text = fs.readFileSync(abs, 'utf8');
      const names = new Set([...text.matchAll(HANDED)].map((m) => m[1]));
      if (!names.size) continue;
      const n = [...text.matchAll(WHOLE)].filter((m) => names.has((/^[A-Za-z_$][\w$]*/.exec(m[1].trim()) || [''])[0])).length;
      if (n) found.push(`${path.relative(root, abs).split(path.sep).join('/')}: ${n}`);
    }
  };
  for (const d of ['test', path.join('chat', 'test')]) walk(path.join(root, d));
  eq(found, [], 'the checks that read a stand-in\'s log read it with readJsonLines, not whole and line by line');
};
