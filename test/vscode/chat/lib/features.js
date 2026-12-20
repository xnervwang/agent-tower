// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The features of the chat pages that test/vscode/chat/run.js's steps cover, each in a file of its own:
 * features/<id>.json, { id, what, steps, looks, settings, commands, views } and, for one no step can show,
 * notInWindow saying why. test/parts/77-ui-features.js checks them against the steps, the pictures and package.json.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'features');

/* The features in `dir`, by id. */
function load(dir = DIR) {
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : [];
  return names.map((f) => ({ file: f, ...JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) }))
    .map(({ file, ...f }) => Object.defineProperty(f, 'file', { value: file, enumerable: false }));
}

module.exports = { DIR, load };
