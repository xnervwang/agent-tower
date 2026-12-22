// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The text message.js send asks Agent Tower to send is what it read on standard input, without the line breaks around
 * it. Windows PowerShell ends what it pipes into a program with \r\n, and the window that confirms the request looks
 * for the text in the command the conversation ran, which has no \r there; so \r\n, \n and \r all count as line breaks
 * at either end. A line break inside the text is kept as it came. Run in the two plugins that carry message.js, with the
 * request it would write captured instead of written (message.js calls request_message and describe through its
 * exports for that).
 */
const cp = require('child_process');
const path = require('path');

const PLUGINS = Object.freeze({ claude: ['chat/claude-plugin/agent-work-plan', 'CLAUDE_CODE_SESSION_ID'],
  antigravity: ['chat/antigravity-plugin/agent-work-plan', 'ANTIGRAVITY_CONVERSATION_ID'] });
const SESSION = 'c0ffee00-0000-4000-8000-0000000000d4';

module.exports = async ({ eq, tmp, root }) => {
  const home = tmp('message-line-ends');
  const CODE = "const path = require('path');\n"
    + 'const m = require(process.argv[1]);\n'
    + "const { run_cli } = require(path.join(path.dirname(process.argv[1]), 'pycompat.js'));\n"
    + 'const got = [];\n'
    + "m.request_message = (kind, session, options) => { got.push(options.text); return { outcome: 'submitted' }; };\n"
    + "m.describe = () => 'done';\n"
    + "const code = run_cli(m.main, { argv: ['send', '--to', 'codex:t1'] });\n"
    + "process.stdout.write('\\n' + JSON.stringify([code, got]));";
  for (const [agent, [folder, selfEnv]] of Object.entries(PLUGINS)) {
    const send = (bytes) => {
      const r = cp.spawnSync(process.execPath, ['-e', CODE, path.join(root, folder, 'hooks', 'message.js')], { input: Buffer.from(bytes, 'utf8'),
        env: { ...process.env, HOME: home, USERPROFILE: home, AGENT_WORK_PLAN_HOME: path.join(home, '.agent-work-plan'), [selfEnv]: SESSION },
        timeout: 60000 });
      try { return JSON.parse(String(r.stdout).trim().split('\n').pop()); } catch (_) { return { out: String(r.stdout), err: String(r.stderr).slice(-300) }; }
    };
    eq([send('hello from B\r\n'), send('hello from B\n'), send('\r\nhello from B\r\n\r\n'), send('line one\r\nline two\r\n'), send('plain')],
      [[0, ['hello from B']], [0, ['hello from B']], [0, ['hello from B']], [0, ['line one\r\nline two']], [0, ['plain']]],
      `${agent}'s message.js sends the text without the \\r\\n or \\n around it, Windows PowerShell's line break included, and keeps the ones inside`);
  }
};
