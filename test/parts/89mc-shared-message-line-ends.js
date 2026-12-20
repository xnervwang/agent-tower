// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The text message.py send asks Agent Tower to send is what it read on standard input, without the line breaks around
 * it. Windows PowerShell ends what it pipes into a program with \r\n, and the window that confirms the request looks
 * for the text in the command the conversation ran, which has no \r there; so \r\n, \n and \r all count as line breaks
 * at either end. A line break inside the text is kept as it came. Run in the two plugins that carry message.py, with the
 * request it would write captured instead of written.
 */
const cp = require('child_process');
const path = require('path');

const PLUGINS = Object.freeze({ claude: ['chat/claude-plugin/agent-work-plan', 'CLAUDE_CODE_SESSION_ID'],
  antigravity: ['chat/antigravity-plugin/agent-work-plan', 'ANTIGRAVITY_CONVERSATION_ID'] });
const SESSION = 'c0ffee00-0000-4000-8000-0000000000d4';

module.exports = async ({ eq, note, tmp, root }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: message.py was not run'); return; }
  const home = tmp('message-line-ends');
  const CODE = 'import importlib.util, json, os, sys\n'
    + 'spec = importlib.util.spec_from_file_location("message_cli", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)\n'
    + 'got = []\n'
    + 'm.request_message = lambda kind, session, **kw: got.append(kw.get("text")) or {"outcome": "submitted"}\n'
    + 'm.describe = lambda r, how: "done"\n'
    + 'code = m.main(["message.py", "send", "--to", "codex:t1"])\n'
    + 'sys.stdout.write(json.dumps([code, got]))';
  for (const [agent, [folder, selfEnv]] of Object.entries(PLUGINS)) {
    const send = (bytes) => {
      const r = cp.spawnSync(python, ['-B', '-c', CODE, path.join(root, folder, 'hooks', 'message.py')], { input: Buffer.from(bytes, 'utf8'),
        env: { ...process.env, HOME: home, USERPROFILE: home, AGENT_WORK_PLAN_HOME: path.join(home, '.agent-work-plan'), PYTHONDONTWRITEBYTECODE: '1', [selfEnv]: SESSION },
        timeout: 60000 });
      try { return JSON.parse(String(r.stdout).trim().split('\n').pop()); } catch (_) { return { out: String(r.stdout), err: String(r.stderr).slice(-300) }; }
    };
    eq([send('hello from B\r\n'), send('hello from B\n'), send('\r\nhello from B\r\n\r\n'), send('line one\r\nline two\r\n'), send('plain')],
      [[0, ['hello from B']], [0, ['hello from B']], [0, ['hello from B']], [0, ['line one\r\nline two']], [0, ['plain']]],
      `${agent}'s message.py sends the text without the \\r\\n or \\n around it, Windows PowerShell's line break included, and keeps the ones inside`);
  }
};
