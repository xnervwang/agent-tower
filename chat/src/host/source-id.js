// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages register their OpenCode conversations under the source id 'opencode' (docs/protocol.md, "Source ids").
 * Conversations recorded earlier carry 'opencode-plus', OpenCode's earlier id; the readers in ../src/source-ids.js
 * treat the two as one source.
 *
 * decide() runs once at activation, before the source registers and before OpenCode starts. It writes 'opencode' to
 * source-ids.json in the shared folder unless the file already names it: readers in other processes take the id in use
 * from that file, and use the earlier id while it is missing.
 *
 * current() returns the id. Processes started by this extension get it in AGENT_TOWER_OPENCODE_ID through pluginEnv()
 * in src/workplan/index.js. They use it in preference to source-ids.json.
 */
const fs = require('fs');
const path = require('path');
const ids = require('../../../src/source-ids');
const { writeAtomic, sharedHome } = require('../../../src/files');

const ENV = 'AGENT_TOWER_OPENCODE_ID';

function decide({ log = () => {}, now = Date.now } = {}) {
  if (ids.opencodeId() !== ids.OPENCODE) {
    try {
      fs.mkdirSync(sharedHome(), { recursive: true });
      writeAtomic(path.join(sharedHome(), ids.FILE), JSON.stringify(ids.record(now())) + '\n');
    } catch (e) {
      log(`source id: writing ${ids.FILE}: ${(e && e.message) || e}`);
    }
  }
  return ids.OPENCODE;
}

const current = () => ids.OPENCODE;
/** Whether `key` is "<one of OpenCode's ids>:<session id>"; gives the session id, or ''. */
const sessionOfKey = (key) => {
  if (typeof key !== 'string') return '';
  const i = key.indexOf(':');
  return i > 0 && ids.isOpencode(key.slice(0, i)) && i < key.length - 1 ? key.slice(i + 1) : '';
};

module.exports = { decide, current, sessionOfKey, ENV };
