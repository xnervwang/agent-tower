// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The watcher the side-by-side window steps count writes with (test/vscode/chat/lib/version-side-by-side.js watcher()):
 * a stat of every file and folder each second, and fs.watch's events beside it. Node's recursive watch on Linux reads
 * each new folder as it comes and reports a folder removed before that read as an 'error' event on the watch, as the
 * staging folders of the plugin's copies are; with nothing to take it, that event would end the window test. Here a
 * watch that gives such an event leaves the watcher counting, and the counts say what was made, written and removed.
 * The writes the step takes as the released build's own (oldMarks()) are those of the machines' Python records in
 * Claude Code's copy and of their folder: marks within its passes and making each once, never a removal or a
 * replacement, and nothing else of the copy. The Output panel's filter box the steps picture a log line with
 * (withLogFilter()) takes a comma as the end of one term: words with a comma are refused before the window is touched,
 * and words without one are typed into the box, pictured and taken out again.
 */
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { watcher } = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'version-side-by-side.js'));
  const dir = tmp('side-by-side-watcher');
  const kept = path.join(dir, 'kept.json');
  fs.writeFileSync(kept, '{}');
  const watches = [];
  const watch = (at, opts, fn) => { const w = new EventEmitter(); w.close = () => {}; w.fn = fn; watches.push(w); return w; };
  const w = watcher([dir], { watch });
  w.start();
  let threw = '';
  try {
    for (const x of watches) x.emit('error', Object.assign(new Error(`ENOENT: no such file or directory, scandir '${path.join(dir, 'claude.1.new')}'`), { code: 'ENOENT' }));
  } catch (e) { threw = e.message; }
  fs.writeFileSync(path.join(dir, 'made.json'), '{}');
  fs.writeFileSync(kept, '{"a":1}');
  for (const x of watches) x.fn('change', 'kept.json');
  await new Promise((r) => setTimeout(r, 1300));
  const got = w.stop();
  eq([watches.length, threw, got[path.join(dir, 'made.json')] && got[path.join(dir, 'made.json')].made, got[kept] && got[kept].written, got[kept] && got[kept].events],
    [1, '', 1, 1, 1], 'a watch\'s error event leaves the watcher counting: the file made, the file written, and the event beside it');

  const { oldMarks, WATCH_MS } = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'version-side-by-side.js'));
  const folder = '.agent-tower/marketplace/claude/agent-work-plan/hooks/pythons';
  const record = `${folder}/linux-a-1`;
  const n = (o) => ({ written: 0, made: 0, removed: 0, replaced: 0, events: 0, ...o });
  eq([oldMarks(record, n({ written: 2 }), WATCH_MS), oldMarks(record, n({ made: 1 }), WATCH_MS), oldMarks(folder, n({ made: 1 }), WATCH_MS),
    oldMarks(record, n({ made: 1, removed: 1 }), WATCH_MS), oldMarks(folder, n({ made: 1, removed: 1 }), WATCH_MS), oldMarks(record, n({ made: 2 }), WATCH_MS),
    oldMarks(record, n({ replaced: 1 }), WATCH_MS), oldMarks(record, n({ written: 3 }), WATCH_MS),
    oldMarks('.agent-tower/marketplace/claude/agent-work-plan/hooks/plan-row.js', n({ written: 1 }), WATCH_MS)],
  [true, true, true, false, false, false, false, false, false],
  'the released build\'s own writes are its Python record\'s and their folder\'s: marks within its passes and making each once, not a removal, a replacement or another file of the copy');

  const { withLogFilter } = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'version-side-by-side.js'));
  const window = () => {
    const seen = [];
    const box = { fill: async (x) => { seen.push(`fill ${x}`); } };
    return { seen, w: { call: async () => { seen.push('call'); }, page: { locator: () => ({ first: () => box }) } } };
  };
  const comma = window(), plain = window();
  let refused = '';
  try { await withLogFilter(comma.w, 'activated 9.8.7, build', async () => { comma.seen.push('take'); }, async () => {}); } catch (e) { refused = e.message; }
  await withLogFilter(plain.w, 'activated 9.8.7', async () => { plain.seen.push('take'); }, async () => {});
  eq([/more than one term/.test(refused), comma.seen, plain.seen], [true, [], ['call', 'fill activated 9.8.7', 'take', 'fill ']],
    'the Output panel\'s filter words with a comma, which the box takes as two terms, are refused before the window is touched; words without one are typed in, pictured and taken out');
};
