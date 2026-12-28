// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The agent map as a view in the conversation's place on a Claude Code, a Codex and an OpenCode page: in and out by the
   map button, the pill, Back to conversation and Esc; laid out cleanly in a dark and a light theme and about a side bar
   wide; its column of buttons in one place as Graph and Table are switched in every state; a request answerable while it
   shows; kept for the conversation (lib/agent-map-view.js). */
module.exports = {
  order: 5495,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root, w, OUT }) => require('../lib/agent-map-view').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root, reload: w.reload, out: OUT }),
};
