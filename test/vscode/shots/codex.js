// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pictures of what only a Codex conversation has, named codex-<what>. Each is a shot of
 * test/vscode/readme-shots.js, whose header says what a shot is and what the context `t` gives. The demo conversation
 * runs on the stand-in app-server with shots/demo-codex.js, which gives the turns its rollout recorded; no picture
 * should start a turn.
 *
 * demo-codex.js also requires this file in the stand-in's own process, so it must load there without the window: an
 * export item(recorded, item) changes how a recorded item is given (see demo-codex.js).
 *
 * An example, left out of `shots`:
 *
 *   {
 *     name: 'codex-page',
 *     arrange: (t) => t.open('codex'),
 *     area: (t) => t.editor(),
 *   },
 */

const shots = [];

module.exports = { shots };
