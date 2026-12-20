// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * AGENT_TOWER_CHAT_TEST_BACKEND for extension-download.test.js: test/vscode/fake-backend.js behind the real
 * findOpenCode, which looks in an empty PATH and an empty home and so finds only an OpenCode downloaded under
 * AGENT_TOWER_CHAT_HOME. Until there is one, everything that would start OpenCode fails with its notFound error.
 * With AGENT_TOWER_CHAT_TEST_OLD_OPENCODE naming a program called opencode, its folder is the PATH and that program
 * reports 1.10.0: everything that would start OpenCode fails with the tooOld error while it is the one found.
 */
const fs = require('fs');
const path = require('path');
const fake = require('../vscode/fake-backend');
const server = require('../../src/opencode/server');

const STARTS = new Set(['listSessions', 'createSession', 'openSession', 'session', 'listModels', 'defaultModel', 'mcpList', 'savedData', 'dataPaths', 'sessionStore']);

function createOpenCode(opts) {
  const inner = fake.createOpenCode(opts);
  const home = process.env.AGENT_TOWER_CHAT_HOME;
  const old = process.env.AGENT_TOWER_CHAT_TEST_OLD_OPENCODE || '';
  const find = () => server.findOpenCode({ env: { PATH: old ? path.dirname(old) : '' }, home: path.join(home, 'empty-home'),
    isExecutable: (p) => (p === old || p.startsWith(home)) && fs.existsSync(p),
    readVersion: (p) => (p === old ? { major: 1, minor: 10, patch: 0, text: '1.10.0' } : { major: 2, minor: 4, patch: 1, text: '2.4.1' }) });
  const usable = () => { const f = find(); if (server.tooOld(f.version)) throw server.tooOldError(f.version); return f; };
  return new Proxy(inner, {
    get(target, key) {
      if (key === 'detect') return () => { const f = find(); return { path: f.path, version: f.version, line: 2 }; };
      if (key === 'canRename') return () => { try { find(); return true; } catch (_) { return false; } };
      if (STARTS.has(key) && typeof target[key] === 'function') return (...args) => { usable(); return target[key](...args); };
      return target[key];
    },
  });
}

module.exports = { createOpenCode };
