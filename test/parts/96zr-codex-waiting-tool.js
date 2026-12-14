// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tool a listed Codex conversation that is open in the engine waits for an approval of (src/engines/codex/
 * waiting-tool.js): Codex's thread list does not name it, and the row of one whose chat tab is closed while it goes on in
 * the conversation host would otherwise say only "approval".
 */
const path = require('path');

const ID = '01a20000-0000-7000-8000-00000000d0a1';

module.exports = async ({ eq, root }) => {
  const file = path.join(root, 'src', 'engines', 'codex', 'waiting-tool.js');
  const features = require(path.join(root, 'src', 'engines', 'codex', 'features.js'));
  let part = null;
  try { part = require(file); } catch (_) { part = null; }
  eq(!!part && features.includes(part), true, 'the part is one of the Codex engine\'s');
  if (!part) return;
  const open = new Map([[ID, { waitingTool: 'Bash', waitingKind: 'permission' }]]);
  const p = part.create({ open });
  const row = (w, id = ID) => ({ id, status: 'waiting', waitingFor: w });
  eq([p.sessionInfo(row({ kind: 'permission', tool: '' })), p.sessionInfo(row({ kind: 'permission', tool: '' }, '01a20000-0000-7000-8000-00000000d0a2')),
    p.sessionInfo(row({ kind: 'question', tool: '' })), p.sessionInfo(row({ kind: 'permission', tool: 'apply_patch' })), p.sessionInfo({ id: ID, status: 'idle' })],
  [{ waitingFor: { kind: 'permission', tool: 'Bash' } }, null, null, null, null],
  'a row waiting for an approval gets the tool its open conversation waits for; one not open, a question, a row naming its tool and one not waiting are left alone');
};
