// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's row in the Conversations view has its source's supervisor icon of its state for its icon, the gold
 * letter icon its tab and its session list row have, and no crown after its title (src/conversations.js entry steward,
 * src/conversations-view.js rowIcon); another row has the icon the host gave it, here none. A tree row's label is text,
 * so the icon is the one place on it an image can go. Every row's icon by state: 44c-conversations-letter-icons.js.
 */
const fs = require('fs');
const path = require('path');
const fake = require('../fake-vscode');

module.exports = async ({ eq, root }) => {
  const { vscode } = fake.create();
  const undo = fake.install(vscode);
  try {
    fake.fresh(root);
    const cv = require(path.join(root, 'src', 'conversations-view.js'));
    const { entry } = require(path.join(root, 'src', 'conversations.js'));
    const { CROWN } = require(path.join(root, 'src', 'title-marks.js'));
    const conv = (id, steward, extra = {}) => entry(Object.assign({ sourceId: 'claude-code', sessionId: id, title: `T ${id}`, cwd: '/w', running: true, state: 'idle', activity: 'stopped', steward }, extra), null);
    const rows = [conv('lead', true), conv('plain', false), conv('old', false, { title: `T old ${CROWN}` })];
    eq(rows.map((r) => r.steward), [true, false, false], 'the entry says whether the conversation is a supervisor');
    const tree = new cv.ConversationsProvider();
    const STATES = ['stopped', 'working', 'waiting', 'background', 'closed', 'closedWorking', 'closedWaiting'];
    const name = (s) => `steward${s[0].toUpperCase()}${s.slice(1)}`;
    const icons = Object.fromEntries(STATES.flatMap((s) => [[s, { light: `/i/${s}-l`, dark: `/i/${s}-d` }], [name(s), { light: `/i/${name(s)}-l`, dark: `/i/${name(s)}-d` }]]));
    const uri = (f) => `uri:${f}`;
    const source = { id: 'claude-code', label: 'Claude Code' };
    const lead = Object.assign({ sourceId: 'claude-code', source, icon: cv.rowIcon(icons, rows[0], uri) }, rows[0]);
    tree.set({ running: [lead, ...rows.slice(1).map((r) => Object.assign({ sourceId: 'claude-code' }, r))], stopped: [], asks: 0 }, '', 'en');
    const items = tree.getChildren().filter((e) => e.kind === 'conversation').map((e) => tree.getTreeItem(e));
    eq(items.map((i) => i.label), ['T lead', 'T plain', 'T old'], 'no row carries a crown after its title, nor one an earlier build left in it');
    eq(items[0].iconPath, { light: 'uri:/i/stewardStopped-l', dark: 'uri:/i/stewardStopped-d' }, "a supervisor's row has the supervisor's icon of its state");
    eq(items[1].iconPath instanceof vscode.ThemeIcon, true, 'another given none keeps the dot');
    const pick = (extra) => cv.rowIcon(icons, conv('x', true, extra), (f) => f);
    eq([pick({ activity: 'working' }), pick({ activity: 'waiting' }), pick({ activity: 'background' }), pick({ running: false }), pick({ running: false, activity: 'working' })]
      .map((i) => i && i.dark), ['/i/stewardWorking-d', '/i/stewardWaiting-d', '/i/stewardBackground-d', '/i/stewardClosed-d', '/i/stewardClosed-d'],
    'the icon follows its dot, and one that is not running has the framed one');
    eq([cv.rowIcon(icons, rows[1], uri), cv.rowIcon(null, rows[0], uri), cv.rowIcon({ stopped: icons.stopped }, rows[0], uri)],
      [{ light: 'uri:/i/stopped-l', dark: 'uri:/i/stopped-d' }, undefined, { light: 'uri:/i/stopped-l', dark: 'uri:/i/stopped-d' }],
      "a row that is not a supervisor's has the plain icon of its state, a source with no row icons none, and a supervisor of a source with no supervisor icons the plain one");
    const VIEWS = fs.readFileSync(path.join(root, 'src', 'views.js'), 'utf8');
    eq(/const own = c\.steward \|\| several \? rowIcon\(sources\.rowIconsOf\(source\), c, iconUri\) : undefined;\n\s*if \(own\) c\.icon = own;\n\s*else if \(several\)/.test(VIEWS), true,
      "the window gives a supervisor's row its source's icon, whether or not other sources are registered");
    eq(/crown/i.test(fs.readFileSync(path.join(root, 'src', 'conversations-view.js'), 'utf8') + fs.readFileSync(path.join(root, 'src', 'conversations.js'), 'utf8')), false,
      'and the view names no crown');
  } finally { undo(); }
};
