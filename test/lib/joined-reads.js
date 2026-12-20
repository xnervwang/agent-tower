// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Loaded with `node -r` into a program that reads JSON lines on standard input, such as the stand-in app-server
 * (test/fake-codex-app-server.js): an answer (a line with no method) and every line after it are held until a line
 * with one of the methods JOINED_READS_UNTIL names (separated by commas; any method when it is not set) comes, and then
 * all of them reach the program's 'data' listeners in one 'data' event, as they come in one read on a machine too busy
 * to run the program between them. Lines with no answer before them reach the listeners as they come, a whole line at
 * a time. With JOINED_READS_LOG set, each 'data' event it hands on is appended to that file as one JSON line,
 * { lines: [...] }, each line in it as its method or as `answer <id>`.
 */
const fs = require('fs');
const { StringDecoder } = require('string_decoder');

const log = process.env.JOINED_READS_LOG || '';
const until = new Set((process.env.JOINED_READS_UNTIL || '').split(',').map((m) => m.trim()).filter(Boolean));
const stdin = process.stdin;
const emit = stdin.emit;
const decoder = new StringDecoder('utf8');
let held = '';

const kindOf = (line) => {
  let m;
  try { m = JSON.parse(line); } catch (_) { return '?'; }
  return m && m.method ? String(m.method) : `answer ${m && m.id}`;
};

/* Where what is held can be cut: after the last whole line that leaves no answer waiting for a line it waits for. */
function cutAt() {
  let cut = 0, from = 0, waits = false, i;
  while ((i = held.indexOf('\n', from)) >= 0) {
    const line = held.slice(from, i).trim();
    from = i + 1;
    const kind = line ? kindOf(line) : '';
    if (kind.startsWith('answer ')) waits = true;
    else if (!waits || (kind && (!until.size || until.has(kind)))) { waits = false; cut = from; }
  }
  return cut;
}

function handOn(text) {
  if (log) fs.appendFileSync(log, `${JSON.stringify({ lines: text.split('\n').filter((l) => l.trim()).map(kindOf) })}\n`);
  emit.call(stdin, 'data', text);
}

stdin.emit = function (event, ...args) {
  if (event === 'data') {
    held += typeof args[0] === 'string' ? args[0] : decoder.write(args[0]);
    const cut = cutAt();
    if (cut > 0) { const out = held.slice(0, cut); held = held.slice(cut); handOn(out); }
    return true;
  }
  if (event === 'end' && held) { const out = held; held = ''; handOn(out); }
  return emit.call(this, event, ...args);
};
