// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A listing that names the engines whose rows it wants (src/list-wanted.js), through the router of src/engines/index.js
 * as the conversation host makes it: only the named engines are asked, without the field, and the router learns whose
 * rows they are; a listing that names none asks every engine with the options as they are. An engine whose listing
 * keeps failing (a program that is not installed) is logged once, though listings that do not name it come between.
 */
const path = require('path');

module.exports = async ({ eq }) => {
  const root = path.join(__dirname, '..', '..');
  const { createBackend } = require(path.join(root, 'src', 'engines'));
  const { wanted } = require(path.join(root, 'src', 'list-wanted'));
  const asked = [];
  const engine = (id) => ({
    createEngine: () => ({
      id, label: id, owns: () => false,
      listSessions: async (opts) => { asked.push([id, opts]); return [{ id: `${id}-1`, title: id, lastActiveAt: 1 }]; },
    }),
  });
  const router = wanted(createBackend({ engines: { opencode: {}, claude: {}, codex: {}, antigravity: {} }, loadEngine: engine }));

  const rows = await router.listSessions({ folders: ['/w'], hostPid: 7, engines: ['claude'] });
  eq([rows.map((r) => r.id), asked], [['claude-1'], [['claude', { folders: ['/w'], hostPid: 7 }]]],
    'a listing that names Claude Code asks it alone, without the field');
  eq(router.engineOf('claude-1'), 'claude', 'and the router learns whose row it is');

  asked.length = 0;
  await router.listSessions({ folders: ['/w'] });
  eq(asked.map((a) => a[0]).sort(), ['antigravity', 'claude', 'codex', 'opencode'], 'a listing that names no engines asks every engine');
  eq(asked.map((a) => a[1]), [{ folders: ['/w'] }, { folders: ['/w'] }, { folders: ['/w'] }, { folders: ['/w'] }], 'with the options as they are');

  asked.length = 0;
  const own = await router.listSessions({ folders: ['/w'], engines: ['antigravity'] });
  eq([own.map((r) => r.id), asked], [['antigravity-1'], [['antigravity', { folders: ['/w'] }]]], 'one that names Antigravity asks it alone');

  asked.length = 0;
  wanted(router);
  const two = await router.listSessions({ engines: ['codex', 'opencode'] });
  eq([two.map((r) => r.id).sort(), asked.map((a) => a[0]).sort(), asked.map((a) => a[1])], [['codex-1', 'opencode-1'], ['codex', 'opencode'], [{}, {}]],
    'two engines named: both asked, once each, after wanted() ran a second time');

  asked.length = 0;
  eq([await router.listSessions({ engines: [] }), asked], [[], []], 'none named: no engine asked and no rows');

  {
    const lines = [];
    const failing = (id) => ({
      createEngine: () => ({
        id, label: id, owns: () => false,
        listSessions: async () => { if (id === 'antigravity') throw new Error('agy is not installed'); return []; },
      }),
    });
    const r = wanted(createBackend({ engines: { claude: {}, antigravity: {} }, loadEngine: failing, log: (line) => lines.push(line) }));
    for (const opts of [{}, { engines: ['claude'] }, { engines: ['antigravity'] }, { engines: ['claude'] }, {}]) await r.listSessions(opts);
    eq(lines.filter((l) => /agy is not installed/.test(l)).length, 1,
      'a listing failure that repeats is logged once, though listings that name another engine alone come between');
  }

  {
    /* As Antigravity's and OpenCode's engines answer a listing for the host's own parts while their program is not
       running: the rows of an earlier listing, marked as not asked. */
    const { notAsked } = require(path.join(root, 'src', 'list-wanted'));
    const lines = [];
    const kept = (id) => ({
      createEngine: () => ({
        id, label: id, owns: () => false,
        listSessions: async (opts = {}) => {
          if (id !== 'antigravity') return [];
          if (opts.background === true) return notAsked([]);
          throw new Error('agy is not installed');
        },
      }),
    });
    const r = wanted(createBackend({ engines: { claude: {}, antigravity: {} }, loadEngine: kept, log: (line) => lines.push(line) }));
    for (const opts of [{}, { background: true }, {}, { background: true }, { engines: ['antigravity'] }]) await r.listSessions(opts);
    eq(lines.filter((l) => /agy is not installed/.test(l)).length, 1,
      'kept rows an engine gives without asking its program, between listings that fail, leave the failure logged once');
  }
};
