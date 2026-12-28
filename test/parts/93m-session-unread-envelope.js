// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row of the session list with a reply not read ends, right before its time, with a bell drawn in the colour of the
 * text, the bell the Supervisor panel (src/supervisors/view.js ENVELOPE) and the agent map (chat/media/chat.js
 * mapEnvelope) draw: src/page/session-row.js draws its mail icon, the bell, in the row's mark slot and
 * src/page/session-row.css sizes it as the window and terminal icons beside it, and keeps the slot as wide.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
  const js = read('src', 'page', 'session-row.js');
  const css = read('src', 'page', 'session-row.css');
  const line = (/if \(row\.unread\) \{[^\n]*\}/.exec(js) || [''])[0];
  eq([/icon\('mail'\)/.test(line), /sl-unread-dot/.test(line), /Has a reply you have not read/.test(line)], [true, false, true],
    'an unread row\'s mark is the bell icon, not a dot, and keeps its tooltip');
  const want = ['M4 11.5V7a4 4 0 0 1 8 0v4.5l1.5 1h-11z', 'M6.5 12.5a1.5 1.5 0 0 0 3 0', 'M8 1.5V3'];
  const strokes = new RegExp(want.map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  const paths = (s) => [...s.matchAll(strokes)].map((m) => m[0]);
  const mail = (s) => (/mail: \[([^\]]*)\]/.exec(s) || ['', ''])[1];
  eq([paths(mail(js)), paths(mail(read('src', 'page', 'session-list-page.js'))),
    paths((/const ENVELOPE = [\s\S]*?<\/svg>';/.exec(read('src', 'supervisors', 'view.js')) || [''])[0]),
    paths((/function mapEnvelope\(\) \{[\s\S]*?\n {2}\}/.exec(require(path.join(root, 'chat', 'test', 'ui', 'page-text.js')).script()) || [''])[0])], [want, want, want, want],
  'the row\'s bell is drawn with the same three strokes as the session list page\'s, the Supervisor panel\'s and the agent map\'s');
  eq(/M2\.5 4h11v8h-11z|M2\.5 4\.5L8 9l5\.5-4\.5/.test(mail(js) + mail(read('src', 'page', 'session-list-page.js')) + read('src', 'supervisors', 'view.js')), false,
    'no envelope strokes are left where the bell is drawn');
  const rule = (sel) => { const m = new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(css); return m ? m[2] : ''; };
  const env = rule('.sl-unread svg.sl-icon');
  eq([/width: 14px/.test(env), /height: 14px/.test(env), /color: var\(--vscode-foreground\)/.test(env)], [true, true, true],
    'the bell is 14 px and takes the colour of the text');
  eq([/width: 14px/.test(rule('.sl-mail')), /width: 14px/.test(rule('.sl-away svg.sl-icon'))], [true, true],
    'the slot before the time is as wide as the bell, which is as wide as the window and terminal icons, so the bells and those icons stand in columns');
  eq([/sl-unread-dot/.test(css), /orange/.test(rule('.sl-unread svg.sl-icon'))], [false, false], 'no rule is left for an orange dot in the row');
};
