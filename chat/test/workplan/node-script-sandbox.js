// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A folder for one of the OpenCode plugin's Node scripts on its own: the script and pycompat.js copied from the
 * plugin's hooks folder, beside stand-ins for the modules it requires. A stand-in is the body of a module; it can call
 * record(name, ...args), which writes the call to calls.jsonl in the folder, and the test reads the calls back.
 *
 *   const box = sandbox(t, 'message-tool.js', { 'messaging.js': 'exports.describe = ...' });
 *   box.run(argv, stdin)    main(argv, io) in this process: { code, out, err }
 *   box.spawn(argv, stdin)  the script started as a program with this Node: { code, out, err }
 *   box.calls()             the calls the stand-ins recorded since the last box.calls(), in order: [[name, ...args], ...]
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOOKS = path.join(__dirname, '..', '..', 'opencode-plugin', 'agent-work-plan', 'hooks');

const RECORD = `const record = (name, ...args) => require('fs').appendFileSync(require('path').join(__dirname, 'calls.jsonl'),
  JSON.stringify([name, ...args]) + '\\n');
`;

function sandbox(t, script, stands = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-nodescript-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of [script, 'pycompat.js']) fs.copyFileSync(path.join(HOOKS, name), path.join(dir, name));
  for (const [name, body] of Object.entries(stands)) fs.writeFileSync(path.join(dir, name), `'use strict';\n${RECORD}${body}\n`);
  const file = path.join(dir, script);
  const log = path.join(dir, 'calls.jsonl');
  return {
    dir,
    run(argv, stdin = '') {
      const out = [];
      const err = [];
      const io = { argv, env: process.env, stdin: () => stdin, out: (s) => out.push(String(s)), err: (s) => err.push(String(s)) };
      let code;
      try {
        const got = require(file).main(argv, io);
        code = typeof got === 'number' ? got : 0;
      } catch (e) {
        if (e && e.name === 'SystemExit') code = e.code;
        else throw e;
      }
      return { code, out: out.join(''), err: err.join('') };
    },
    spawn(argv, stdin = '') {
      const r = cp.spawnSync(process.execPath, [file, ...argv], { input: stdin, encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
      return { code: r.status, out: r.stdout, err: r.stderr };
    },
    calls() {
      if (!fs.existsSync(log)) return [];
      const lines = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
      fs.rmSync(log);
      return lines;
    },
  };
}

module.exports = { HOOKS, sandbox };
