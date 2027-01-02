// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's own agents keep one icon outside the chat tabs too. Each row of the Conversations view whose source
 * gives an icon for each state (rowIcons) has the icon of its state, the letter icon its chat tab and its session list
 * row have: its dot gives the state, and a conversation that is not running has the framed icon with the same dot, as
 * the session list draws one that is not started; a supervisor's row has the supervisor's icon of that state, or the
 * plain one when its source gives no supervisor icons (src/conversations-view.js rowIcon). A row of a source that gives
 * none keeps its logo and its dot, with more than one source registered (src/views.js). In the session list, the places
 * that name an agent and no conversation draw what the New bar's agent button draws (src/page/session-list-page.js
 * newLogo): the head of each Account & usage block, a notice's line and each agent in its menus.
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
    const VIEWS = fs.readFileSync(path.join(root, 'src', 'views.js'), 'utf8');
    eq(/const own = c\.steward \|\| several \? rowIcon\(sources\.rowIconsOf\(source\), c, iconUri\) : undefined;\n\s*if \(own\) c\.icon = own;\n\s*else if \(several\)/.test(VIEWS), true,
      "the window gives every row its source's icon of its state, a supervisor's whether or not other sources are registered, and the logo only to a row of a source with none");
    eq((VIEWS.match(/\b(?:const|let|var|function)\s+rowIcon\b|\browIcon\s*=(?!=)/g) || []).length, 0,
      "no name in the window shadows the view's rowIcon, which it takes from src/conversations-view.js");
    eq(/const \{[^}]*\browIcon\b[^}]*\} = require\('\.\/conversations-view'\);/.test(VIEWS), true, 'the window takes rowIcon from the view');
    eq(/\bstewardIcon\b/.test(VIEWS + fs.readFileSync(path.join(root, 'src', 'conversations-view.js'), 'utf8')), false, 'no supervisor-only picker is left');

    const PAGE = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    const calls = (fn) => [...PAGE.matchAll(new RegExp(`\\b${fn}\\(([^,()]+), ([^()]+)\\)`, 'g'))].map((m) => `${m[1]}, ${m[2]}`);
    eq(calls('setLogo'), ['img, sourceId', 'img, n.id'], "the session list draws an agent's logo for a source that gives no row icons (newLogo's fallback), on its rows (the painter's setLogo) "
      + "and at the start of a notice's line, where the New bar's grey icon of an agent not installed would read as a button that closes the notice");
    eq(['img, a.id', 'img, n.id', 'img, it.logo, !!it.solid'].map((c) => calls('newLogo').includes(c)), [true, false, true],
      "an Account & usage block's head and an agent in a menu draw the New bar's icon, a menu's filled where its item says");
    eq(/const sig = JSON\.stringify\(\[list, light\(\), Object\.keys\(model\.logos \|\| \{\}\)\.length, icons\]\);/.test(PAGE)
      && /const icons = Object\.entries\(model\.rowIcons \|\| \{\}\)\.map\(\(\[id, set\]\) => \[id, !!set, !!\(set && set\.missing\)\]\);/.test(PAGE), true,
      'Account & usage is drawn again when an agent gains or loses its row icons or its grey one, so that a head follows the New bar');
    eq(typeof cv.rowIcon, 'function', 'the view picks a row icon for every row');
    if (typeof cv.rowIcon !== 'function') return;
    const STATES = ['stopped', 'working', 'waiting', 'background', 'closed', 'closedWorking', 'closedWaiting'];
    const name = (s) => `steward${s[0].toUpperCase()}${s.slice(1)}`;
    const plainIcons = Object.fromEntries(STATES.map((s) => [s, { light: `/i/${s}-l`, dark: `/i/${s}-d` }]));
    const icons = Object.assign({}, plainIcons, Object.fromEntries(STATES.map((s) => [name(s), { light: `/i/${name(s)}-l`, dark: `/i/${name(s)}-d` }])));
    const pick = (c, set = icons) => { const i = cv.rowIcon(set, c, (f) => `uri:${f}`); return i ? i.dark : i; };

    eq(['', 'green', 'red', 'greenRing'].map((dot) => pick({ running: true, dot })),
      ['uri:/i/stopped-d', 'uri:/i/working-d', 'uri:/i/waiting-d', 'uri:/i/background-d'],
      "a running conversation's row has its source's icon of the state its dot gives");
    eq(pick({ running: true, dot: 'red' }, plainIcons), 'uri:/i/waiting-d', 'with its light and dark files');
    eq(cv.rowIcon(icons, { running: true, dot: 'green' }, (f) => f), { light: '/i/working-l', dark: '/i/working-d' }, 'both themes');

    /* A conversation that is not running, with a plan question asked after the user last wrote: the red dot. */
    const asked = { nodes: [{ title: 'Pick one', state: 'waiting', waitingOn: 'user', question: 'Which?', asked: 20 }] };
    const idle = entry({ sessionId: 'n', title: 'N', cwd: '/w', running: false, state: 'idle', activity: 'stopped', lastUserAt: 10 }, asked, true);
    const quiet = entry({ sessionId: 'q', title: 'Q', cwd: '/w', running: false, state: 'idle', activity: 'stopped', lastUserAt: 30 }, asked, true);
    eq([idle.dot, quiet.dot], ['red', ''], 'a conversation that is not running has the red dot while a question asked after the user last wrote waits');
    eq([pick(idle), pick(quiet)], ['uri:/i/closedWaiting-d', 'uri:/i/closed-d'],
      'one that is not running has the framed icon with the same dot, as the session list draws one that is not started');

    const lead = (extra) => Object.assign({ steward: true, running: true, dot: '' }, extra);
    eq([pick(lead({})), pick(lead({ dot: 'green' })), pick(lead({ running: false })), pick(lead({ running: false, dot: 'red' }))],
      ['uri:/i/stewardStopped-d', 'uri:/i/stewardWorking-d', 'uri:/i/stewardClosed-d', 'uri:/i/stewardClosedWaiting-d'],
      "a supervisor's row has the supervisor's icon of its state, the dot kept when it is not running");
    const openStopped = entry({ sessionId: 'p', title: 'P', cwd: '/w', running: true, state: 'idle', activity: 'stopped', alive: false }, null);
    eq([openStopped.alive, pick(openStopped), pick(lead({ alive: false })), pick(lead({ alive: false, dot: 'green' }))],
      [false, 'uri:/i/closed-d', 'uri:/i/stewardClosed-d', 'uri:/i/stewardClosedWorking-d'],
      'one whose page is open but whose program has stopped (alive false) has the framed icon, a supervisor its framed crown');
    eq(pick(lead({ dot: 'red' }), plainIcons), 'uri:/i/waiting-d', "a supervisor of a source with no supervisor icons has the plain icon of its state");
    eq([cv.rowIcon(null, { running: true, dot: '' }, (f) => f), cv.rowIcon(icons, null, (f) => f), cv.rowIcon({}, { running: true, dot: '' }, (f) => f)],
      [undefined, undefined, undefined], 'none for a source with no row icons, or no row');

    const tree = new cv.ConversationsProvider();
    const row = Object.assign({ sourceId: 'claude-code', source: { id: 'claude-code', label: 'Claude Code' } },
      entry({ sessionId: 'r', title: 'R', cwd: '/w', running: true, state: 'working', activity: 'working' }, null));
    row.icon = cv.rowIcon(icons, row, (f) => `uri:${f}`);
    tree.set({ running: [row], stopped: [], asks: 0 }, '', 'en');
    const item = tree.getChildren().filter((e) => e.kind === 'conversation').map((e) => tree.getTreeItem(e))[0];
    eq(item.iconPath, { light: 'uri:/i/working-l', dark: 'uri:/i/working-d' }, "the tree draws a plain row's letter icon as its icon");

  } finally { undo(); }
};
