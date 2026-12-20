// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row of the session list with a reply not read ends, right before its time, with an 8 px dot in Claude Code's orange
 * (chat/media/palette.css), as the Claude Code panel's session list marks one (its statusDot and statusDotUnread):
 * src/page/session-row.js draws the dot in the row's mark slot and src/page/session-row.css sizes and colours it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { colour, resolve } = require(path.join(root, 'chat', 'test', 'ui', 'palette.js'));
  const js = fs.readFileSync(path.join(root, 'src', 'page', 'session-row.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-row.css'), 'utf8');
  const line = (/if \(row\.unread\) \{[^\n]*\}/.exec(js) || [''])[0];
  eq([/el\('span', 'sl-unread-dot'\)/.test(line), /icon\('mail'\)/.test(line), /Has a reply you have not read/.test(line)], [true, false, true],
    'an unread row\'s mark is the dot, not the envelope icon, and keeps its tooltip');
  const rule = (sel) => { const m = new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(css); return m ? m[2] : ''; };
  const dot = rule('.sl-unread-dot');
  eq([/width: 8px/.test(dot), /height: 8px/.test(dot), /border-radius: 50%/.test(dot), resolve((/background: ([^;]+);/.exec(dot) || [])[1]) === colour('claude-code', 'orange')], [true, true, true, true],
    'the dot is 8 px, round and Claude\'s orange, the Claude Code panel\'s unread dot');
  eq(/width: 8px/.test(rule('.sl-mail')), true, 'the slot before the time is as wide as the dot, so the dots stand in one column');
  eq(/\.sl-unread svg/.test(css), false, 'no rule is left for an envelope icon in the row');
};
