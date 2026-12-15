// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An engine's row with `live` (src/engines/contract.js listSessions) as the chat pages' source gives it to the session
 * list (chat/src/host/engine-source.js toSession): kept only when it is true, whether or not a page of it is open here.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { toSession } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const ID = '0b6e3c1a-2f4d-4a5b-8c9d-0e1f2a3b4c5d';
  const row = (o) => Object.assign({ id: ID, title: 'Fix the build', cwd: '/w', createdAt: 1, lastActiveAt: 2, status: 'idle' }, o);
  const here = { sessionId: ID, title: 'Fix the build', named: true, activity: 'stopped', lastActiveAt: 2 };
  eq([toSession(row({ live: true }), null).live, toSession(row({ live: true, status: 'working' }), null, { host: { activity: 'working' } }).live,
    toSession(row({ live: true }), here).live],
  [true, true, true], 'a row its engine says still runs is live, whether a turn runs and whether a page of it is open here');
  eq([toSession(row({ live: 'yes' }), null).live, toSession(row({ live: 1 }), null).live, toSession(row({}), null).live], [undefined, undefined, undefined],
    'anything but true is left out');
};
