// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dots of the Supervisor panel (src/supervisors/view.js) have the fixed colours of the chat tabs' marks
 * (chat/src/host/logo.js DOTS) and the session list's dots, whatever the theme or the agent: solid green while a turn
 * runs, a green ring while only background work runs, solid red while the conversation waits for you.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const { DOTS } = require(path.join(root, 'chat', 'src', 'host', 'logo.js'));
  const css = (/<style>([\s\S]*?)<\/style>/.exec(view.shell('', 'n', 'csp')) || [])[1] || '';
  const rule = (sel) => {
    const at = css.indexOf(`${sel}{`);
    return at < 0 ? '' : css.slice(at + sel.length + 1, css.indexOf('}', at));
  };
  eq([rule('.dot.working'), rule('.dot.background'), rule('.dot.waiting')],
    ['background:#22c55e', 'border:2px solid #22c55e', 'background:#ef4444'],
    'the panel\'s three dots have fixed colours');
  eq([DOTS.working, DOTS.background.ring, DOTS.waiting], ['#22c55e', '#22c55e', '#ef4444'],
    'the chat tabs\' dots have the same colours');
  eq(/\.dot\.[a-z]+\{[^}]*charts-/.test(css), false, 'the panel\'s dots take no theme chart colour');
};
