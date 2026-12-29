// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stop Background Conversations stops the scheduled tasks' commands under way first (chat/src/host/background.js
 * stopBackground): once the user confirmed, it asks the host's schedules.stopCommands, for the reason user-stop, and
 * only then stops the host, so that the commands end as stopped by the user rather than run on with no host; a host
 * that cannot answer that request is still stopped; nothing is asked when the user does not confirm.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const background = require(path.join(__dirname, '..', '..', 'src', 'host', 'background.js'));

test('the commands under way are asked to stop, for the user, before the host is stopped', async () => {
  const asked = [];
  const askHost = async (method, params) => { asked.push([method, params || null]); return method === 'conversations' ? [] : method === 'stop' ? { stopped: 0 } : { stopping: 1, settled: true }; };
  assert.equal(await background.stopBackground({ confirm: async () => true, tell: () => {}, askHost }), true);
  assert.deepEqual(asked, [['conversations', null], ['module', { name: 'schedules.stopCommands', args: { reason: 'user-stop' } }], ['stop', { by: 'user' }]]);
});

test('a host that cannot stop the commands is stopped all the same', async () => {
  const asked = [];
  const askHost = async (method) => { asked.push(method); if (method === 'module') throw Object.assign(new Error('no module answers it'), { code: 'unsupported' }); return method === 'conversations' ? [] : { stopped: 0 }; };
  assert.equal(await background.stopBackground({ confirm: async () => true, tell: () => {}, askHost }), true);
  assert.deepEqual(asked, ['conversations', 'module', 'stop']);
});

test('nothing is stopped when the user does not confirm', async () => {
  const asked = [];
  await background.stopBackground({ confirm: async () => false, tell: () => {}, askHost: async (m) => { asked.push(m); return []; } });
  assert.deepEqual(asked, ['conversations']);
});
