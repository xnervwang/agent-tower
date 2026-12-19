// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * AGENT_TOWER_CHAT_TEST_BACKEND for extension-install.test.js: test/vscode/fake-backend.js behind the real
 * findOpenCode, which looks in PATH set to the folder AGENT_TOWER_CHAT_TEST_OPENCODE_DIR names, in an empty home and in
 * no download, and reads the version of the program it finds by running it with --version, as for one npm installed.
 * Everything that would start OpenCode fails with findOpenCode's error while there is none, and with the tooOld error
 * while the one found is too old.
 */
const path = require('path');
const fake = require('../vscode/fake-backend');
const server = require('../../src/opencode/server');

const STARTS = new Set(['listSessions', 'createSession', 'openSession', 'session', 'listModels', 'defaultModel', 'mcpList', 'savedData', 'dataPaths', 'sessionStore']);

function createOpenCode(opts) {
  const inner = fake.createOpenCode(opts);
  const home = process.env.AGENT_TOWER_CHAT_HOME;
  const find = () => server.findOpenCode({ env: { PATH: process.env.AGENT_TOWER_CHAT_TEST_OPENCODE_DIR || '' }, home: path.join(home, 'empty-home'),
    downloaded: [] });
  const usable = () => { const f = find(); if (server.tooOld(f.version)) throw server.tooOldError(f.version); return f; };
  return new Proxy(inner, {
    get(target, key) {
      if (key === 'detect') return () => { const f = find(); return { path: f.path, version: f.version, line: (f.version && f.version.major) || 1 }; };
      if (key === 'canRename') return () => { try { return find().version.major >= 2; } catch (_) { return false; } };
      if (STARTS.has(key) && typeof target[key] === 'function') return (...args) => { usable(); return target[key](...args); };
      return target[key];
    },
  });
}

module.exports = { createOpenCode };
