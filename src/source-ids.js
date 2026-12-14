// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: vscode-agent-tower src/source-ids.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * OpenCode's two source ids, and the rules for them in docs/protocol.md, section "Source ids". 'opencode' is the agent's
 * name, like 'claude-code' and 'codex'; 'opencode-plus' is OpenCode's earlier id.
 *
 * The chat pages register OpenCode's conversations as 'opencode' and write source-ids.json in the shared folder, built
 * with record(), so that readers in other processes take that id too (chat/src/host/source-id.js).
 *
 * Older plans, title records and transcripts still name 'opencode-plus', so all readers treat the two ids as one
 * source. canonical() maps either id to the id in use (opencodeId()), so Agent Tower's session list finds and writes a
 * conversation's data under that id. The registry in src/sources.js finds the source under either id. The shared Python
 * code follows the same rules in shared/plugin/hooks/source_ids.py.
 *
 * No editor API here: the tests load this file directly.
 */
const fs = require('fs');
const path = require('path');
const { sharedHome } = require('./files');

const OPENCODE = 'opencode';
const OPENCODE_EARLIER = 'opencode-plus';
const OPENCODE_IDS = [OPENCODE, OPENCODE_EARLIER];
const FILE = 'source-ids.json';
const FORMAT = 1;

let read = { sig: null, id: OPENCODE_EARLIER, file: '' };

/** The id OpenCode's conversations are written with now: OPENCODE once source-ids.json says so, else the earlier one. */
function opencodeId() {
  const file = path.join(sharedHome(), FILE);
  let sig = '';
  try { const st = fs.statSync(file); sig = `${st.ino}:${st.size}:${st.mtimeMs}`; } catch (_) { return OPENCODE_EARLIER; }
  if (sig !== read.sig || file !== read.file) {
    let id = OPENCODE_EARLIER;
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (d && d.format === FORMAT && OPENCODE_IDS.includes(d.opencode)) id = d.opencode;
    } catch (_) { /* unreadable: the earlier id */ }
    read = { sig, id, file };
  }
  return read.id;
}

const isOpencode = (id) => OPENCODE_IDS.includes(id);
const canonical = (id) => (isOpencode(id) ? opencodeId() : id);
const same = (a, b) => a === b || (isOpencode(a) && isOpencode(b));

/** The record source-ids.json holds once OpenCode's conversations use the new id; `at` is the time in epoch milliseconds. */
const record = (at) => ({ format: FORMAT, opencode: OPENCODE, at });

module.exports = { OPENCODE, OPENCODE_EARLIER, OPENCODE_IDS, FILE, FORMAT, opencodeId, isOpencode, canonical, same, record };
