// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* No chat page flickers as replies come in. The step records frame by frame while a reply streams, a turn ends, a
   card comes in and is opened, a long log gets a reply at its end, another tab is shown over the page and the page
   is built again; no drawn row is built anew, the layout shifts stay small and a log at its end stays there. It
   runs on Claude Code, Codex and OpenCode pages in a tab and on an OpenCode page in the side bar
   (lib/reply-flicker.js, lib/flicker-watch.js). Each tab's page is also reloaded with the window, where the opening
   block shows in one tab only; the OpenCode one hands its tab over after that, so it comes last. */
module.exports = {
  order: 6430,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root, OUT }) => require('../lib/reply-flicker').runClaude({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root, out: OUT }),
};
