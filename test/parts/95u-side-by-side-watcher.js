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
};
