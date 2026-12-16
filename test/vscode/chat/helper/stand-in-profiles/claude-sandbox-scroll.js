// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-sandbox-scroll.js:
   get_sandbox_dialog gives SANDBOX, a sandbox that is on, with three excluded commands and long lists of restrictions,
   more than the Sandbox dialog shows at once in a window of the window test's size; get_status gives the Status
   dialog's facts of claude-status-scroll.js, for the keys that scroll that dialog too. */
const { STATUS } = require('./claude-status-scroll');

const many = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1));
const SANDBOX = Object.freeze({
  supported: true, enabled: true, enabled_in_settings: true, mode: 'regular', locked: false, overrides_locked: false,
  auto_allow_available: true, no_sandbox_allowed: true, unsandboxed_fallback: false, setting_sources: 'user,project,local',
  excluded_commands: ['npm run test:*', 'make lint', 'cargo build --release'],
  dependencies: { errors: [], warnings: [] },
  restrictions: {
    fs_deny_read: many(6, (i) => `~/.stand-in/secrets/folder-${i}`),
    fs_allow_read: many(4, (i) => `~/.stand-in/secrets/folder-${i}/public`),
    fs_allow_write: many(10, (i) => `/projects/stand-in/workspace-${i}/build`),
    fs_deny_write: many(4, (i) => `/projects/stand-in/workspace-${i}/build/release`),
    network_allowed_domains: many(12, (i) => `mirror-${i}.example.com`),
    network_denied_domains: many(4, (i) => `tracker-${i}.example.net`),
    network_managed: false,
    unix_sockets: many(3, (i) => `/run/stand-in/agent-${i}.sock`),
    ignored_glob_patterns: [],
    ignored_unix_sockets: [],
  },
});

function control(request) {
  if (request.subtype === 'get_sandbox_dialog') return SANDBOX;
  if (request.subtype === 'get_status') return STATUS;
  return undefined;
}

module.exports = { control, SANDBOX };
