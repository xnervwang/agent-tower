// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' log says once how to install an agent whose program is not found. Each part that reads that agent
 * (its models, its conversations, its account, its usage, its work plan) fails with the same long error
 * (src/engines/codex/program-check.js notInstalled, chat/src/antigravity/program.js), which the log would otherwise
 * hold whole a dozen times over: after its first time in a window it is a short line naming the agent.
 *
 *   createInstallSaid()   a function of a log line to the line to write
 */
const NOT_INSTALLED = /\b(Codex|Antigravity) is not installed: no [^\n]*$/;
const SHORT = (who) => `${who} is not installed (how to install it is in the first line of this log that says so)`;

function createInstallSaid() {
  const said = new Set();
  return (line) => {
    const l = String(line);
    const m = NOT_INSTALLED.exec(l);
    if (!m) return l;
    if (!said.has(m[1])) { said.add(m[1]); return l; }
    return `${l.slice(0, m.index)}${SHORT(m[1])}`;
  };
}

module.exports = { createInstallSaid };
