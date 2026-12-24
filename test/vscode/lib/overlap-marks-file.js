// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file of conversations whose changes overlap now, as the place that sends the supervisors' notices writes it beside
 * their table (src/supervisors/overlap-marks.js), for the steps that look at the marks of the dependency graph.
 *
 *   write(shared, pairs, titles)   writes <shared>/supervisors/overlaps-now.check.<n>.json; pairs
 *                                  [{ kind: 'branch', a, b, files, trees }] or [{ kind: 'tree', a, b, touched, trees }],
 *                                  `touched` { [key]: [path] }, each active and touched now. Returns its path.
 *   remove(file)
 */
const fs = require('fs');
const path = require('path');

let count = 0;
function write(shared, pairs, titles = {}) {
  const at = Date.now();
  const dir = path.join(shared, 'supervisors');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `overlaps-now.check.${process.pid}${++count}.json`);
  const list = pairs.map((p) => Object.assign({ at, active: { [p.a]: at, [p.b]: at }, trees: p.trees || {} }, p.kind === 'branch'
    ? { kind: 'branch', a: p.a, b: p.b, files: p.files, n: p.files.length }
    : { kind: 'tree', a: p.a, b: p.b, touched: Object.fromEntries(Object.entries(p.touched).map(([k, l]) => [k, l.map((f) => [f, at])])) }));
  fs.writeFileSync(file, JSON.stringify({ v: 1, at, pairs: list, titles }));
  return file;
}
const remove = (file) => { try { fs.unlinkSync(file); } catch (_) { /* gone */ } };

module.exports = { write, remove };
