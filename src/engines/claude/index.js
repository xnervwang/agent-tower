// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine (src/engines/contract.js). Until it is written it offers no conversations and no models.
 */
const { EngineError } = require('../contract');

const NOT_YET = 'Claude Code conversations are not available yet';

function createEngine() {
  return {
    id: 'claude',
    label: 'Claude Code',
    loginArgs: ['auth', 'login'],
    program: async () => '',
    owns: () => false,
    listSessions: async () => [],
    onDidChangeSessions: () => ({ dispose() {} }),
    createSession: async () => { throw new EngineError('notFound', NOT_YET); },
    session: async () => { throw new EngineError('notFound', NOT_YET); },
    runningElsewhere: async () => '',
    listModels: async () => [],
    dispose: async () => {},
  };
}

module.exports = { createEngine };
