// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower: Next Conversation and Previous Conversation, as the Claude Code panel's Next and Previous Session: the
 * row after or before the one in front, in the order the session list shows its groups and Ungrouped, from the last
 * round to the first, and with none of them in front the first or the last; Recently closed and Archived are left out.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { stepped } = require(path.join(root, 'src', 'session-list-host.js'));
  const row = (key) => ({ key });
  const model = (front) => ({ front, sections: [
    { key: 'closed', kind: 'closed', rows: [row('c:old')] },
    { key: 'group:g1', kind: 'group', rows: [row('a:1'), row('a:2')] },
    { key: 'ungrouped', kind: 'ungrouped', rows: [row('b:1')] },
    { key: 'archived', kind: 'archived', rows: [row('z:9')] },
  ] });
  eq(stepped(model('a:1'), 1), 'a:2', 'next: the row after the one in front');
  eq(stepped(model('a:2'), 1), 'b:1', 'and on into the next section');
  eq(stepped(model('b:1'), 1), 'a:1', 'from the last round to the first');
  eq(stepped(model('a:1'), -1), 'b:1', 'previous from the first: the last');
  eq(stepped(model('b:1'), -1), 'a:2', 'previous');
  eq(stepped(model(''), 1), 'a:1', 'none in front: the first');
  eq(stepped(model('z:9'), -1), 'b:1', 'an archived one in front is none of them: previous gives the last');
  eq(stepped({ front: '', sections: [] }, 1), '', 'no rows: nothing');
  eq(stepped(null, 1), '', 'no model: nothing');
  const host = fs.readFileSync(path.join(root, 'src', 'session-list-host.js'), 'utf8');
  eq(/nextConversation: \(\) => \{ const k = stepped\(list\.model\(\), 1\); return k \? list\.open\(k\) : undefined; \},/.test(host), true, 'the command opens it');
  eq(/previousConversation: \(\) => \{ const k = stepped\(list\.model\(\), -1\); return k \? list\.open\(k\) : undefined; \},/.test(host), true, 'and the other');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  eq(['agentTower.nextConversation', 'agentTower.previousConversation'].map((id) => (pkg.contributes.commands.find((c) => c.command === id) || {}).title),
    ['Agent Tower: Next Conversation', 'Agent Tower: Previous Conversation'], 'both in package.json');
  const hostJs = fs.readFileSync(path.join(root, 'src', 'host.js'), 'utf8');
  eq(/'nextConversation', 'previousConversation'\]/.test(hostJs), true, 'and registered with the others');
};
