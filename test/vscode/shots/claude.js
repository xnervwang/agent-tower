// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pictures of what only a Claude Code conversation has, named claude-<what>. Each is a shot of
 * test/vscode/readme-shots.js, whose header says what a shot is and what the context `t` gives. The demo conversation
 * runs on the stand-in claude program, which no picture should send a message to: what a picture shows comes from the
 * conversation's transcript.
 *
 * An example, left out of `shots`:
 *
 *   {
 *     name: 'claude-page',
 *     arrange: (t) => t.open('claude'),
 *     area: (t) => t.editor(),
 *   },
 */

const shots = [];

module.exports = { shots };
