// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the stand-in app-server (test/fake-codex-app-server.js) answers for the checks of the Codex engine's Show
 * Status lines (src/engines/codex/status.js): initialize names a Codex version the way Codex's own user agent does,
 * and config/read gives FAKE_CODEX_PROVIDER as the model provider (named FAKE_CODEX_PROVIDER_NAME in model_providers when
 * that is set), with the skills.config list the base fake gives.
 */
function handle(method, params, fake) {
  if (method === 'initialize') {
    const client = (params && params.clientInfo) || {};
    fake.reply({ userAgent: `${client.name || 'client'}/0.177.4 (Test OS 1.0; x86_64) (${client.name || 'client'}; ${client.version || '0'})`,
      codexHome: process.env.CODEX_HOME || '/nowhere', platformFamily: 'unix', platformOs: 'linux' });
    return true;
  }
  if (method === 'config/read') {
    const provider = process.env.FAKE_CODEX_PROVIDER || null;
    const named = provider && process.env.FAKE_CODEX_PROVIDER_NAME ? { model_providers: { [provider]: { name: process.env.FAKE_CODEX_PROVIDER_NAME } } } : {};
    fake.reply({ config: { model_provider: provider, ...named, skills: { config: JSON.parse(process.env.FAKE_CODEX_SKILLS || '[]') } } });
    return true;
  }
  return false;
}

module.exports = { handle };
