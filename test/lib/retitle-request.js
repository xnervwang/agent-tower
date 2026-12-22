// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a stand-in conversation of the window steps renames itself through the work plan plugin's retitle.js
 * (shared/plugin/hooks/retitle.js, which asks the window through plan_common.request_retitle in
 * shared/plugin/hooks/plan_common.js): retitle() runs the script with the Node running the stand-in, the title on
 * standard input and the conversation's id in the variable its agent sets, so that the window gets the request the
 * script writes and reads the call it came from.
 */
const { spawn } = require('child_process');

/* The Node the stand-ins run retitle.js with: the one running them. */
const NODE = process.execPath;

/* retitle.js run with Node, the title on standard input and the conversation's id in the variable `env`
   (plan_agent.SELF_ENV): { out, code } with what it printed. */
function runScript({ script, dataDir, env, sessionId, title }) {
  return new Promise((resolve) => {
    let out = '';
    let p;
    try {
      p = spawn(NODE, [script, dataDir], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', [env]: sessionId }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) { resolve({ out: `retitle.js did not start: ${e.message}`, code: 1 }); return; }
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('error', (e) => resolve({ out: `retitle.js did not start: ${e.message}`, code: 1 }));
    p.on('close', (code) => resolve({ out: out.trim() || 'retitle.js printed nothing', code: code == null ? 1 : code }));
    p.stdin.end(`${title}\n`);
  });
}

/* The rename a stand-in's call asks for: retitle.js `script` run with Node. { out, code } with what it printed and its
   exit status. */
const retitle = ({ script, dataDir, env, sessionId, title }) => runScript({ script, dataDir, env, sessionId, title });

module.exports = { retitle, runScript, NODE };
