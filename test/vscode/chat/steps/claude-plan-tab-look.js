// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page's plan tab, drawn like the plan preview in the Claude Code panel's new look: the plan's text 1px
   larger than the chat's, in a column 4% in from each side; Ready for review as a strip with a hairline under it;
   headings at weight 600; inline code on the control fill; and the whole of a long plan in the tab. In a dark, a
   light and a high contrast theme, on the stand-in claude program (lib/claude-plan-tab-look.js). */
module.exports = {
  order: 5450,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/claude-plan-tab-look').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
