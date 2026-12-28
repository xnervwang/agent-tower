// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The features of the core window test (ui.js), each in a file of its own: features/<id>.json,
 * { id, what, steps, looks, settings, commands, views } and, for one no step can show, notInWindow saying why; a step
 * of the chat window test is named chat/<name>. They are read as the chat window test's features are
 * (chat/lib/features.js), in the order of their files' names. test/parts/77-ui-features.js checks them against the
 * steps, the pictures and package.json.
 */
const path = require('path');
const chat = require('../chat/lib/features');

const DIR = path.join(__dirname, '..', 'features');

/* The features in `dir`, by the names of their files; each has its file's name as `file`, not enumerable. */
const load = (dir = DIR) => chat.load(dir);

module.exports = { DIR, load };
