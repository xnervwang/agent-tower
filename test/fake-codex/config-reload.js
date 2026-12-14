// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the stand-in app-server (test/fake-codex-app-server.js) answers for the checks of
 * src/engines/codex/config-reload.js: config/batchWrite, which with no edits writes nothing and, with reloadUserConfig,
 * has Codex read config.toml again. FAKE_CODEX_RELOAD_FAIL makes it fail, as an app-server whose config.toml does not
 * parse refuses it.
 */
function handle(method, params, fake) {
  if (method !== 'config/batchWrite') return false;
  if (process.env.FAKE_CODEX_RELOAD_FAIL) { fake.fail(process.env.FAKE_CODEX_RELOAD_FAIL); return true; }
  fake.reply({ status: 'ok', version: 'sha256:unchanged', filePath: '/nowhere/config.toml', overriddenMetadata: null });
  return true;
}

module.exports = { handle };
