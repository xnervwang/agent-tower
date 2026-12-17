// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The version of its program a Claude Code conversation gives the chat page for the foot of its command menu
 * (src/engines/claude/conversation.js programVersion, src/engines/contract.js): '' before its program has answered
 * initialize, then that answer's claude_code_version, already there when the program's commands come; named among the
 * fields the conversation host reads for the windows (remoteFields), since a window holds the host's copy. Against the
 * stand-in program of 96b-engine-claude.js, which answers as Claude Code 2.1.346 does, with made-up ids, in a Claude
 * Code folder of the check's own.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const fake = path.join(tmp('program-version-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('program-version-config') };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const engine = createEngine({ env, storageDir: tmp('program-version-storage'), channels: () => [{ name: 'Fake', program: process.execPath, args: [fake] }], log: () => {} });
  try {
    const c = await engine.createSession(tmp('program-version-cwd'), {});
    eq([c.programVersion(), c.remoteFields.includes('programVersion')], ['', true],
      'before its program has started the conversation knows no version; it names the version among the fields the conversation host reads for the windows');
    /* What programVersion() says as the commands event comes, which is when the chat page is sent the commands. */
    let atCommands = null;
    const off = c.on((ev) => { if (ev && ev.type === 'commands' && atCommands === null) atCommands = c.programVersion(); });
    const end = await c.send('hello');
    off();
    eq([end && end.type, atCommands, c.programVersion()], ['turnEnd', '2.1.346', '2.1.346'],
      'once its program has answered initialize, the version that answer gives, already when its commands come, and still after the turn');
  } finally {
    try { await engine.dispose(); } catch (_) { /* gone */ }
  }
};
