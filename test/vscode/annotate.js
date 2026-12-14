// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Usage: node test/vscode/annotate.js <output of a window test run>...
 *
 * Turns what test/vscode/run.js or test/vscode/chat/run.js printed into GitHub annotations, which anyone can read
 * without signing in, where the job's log and its results cannot be read that way. For each file: its first ten FAIL
 * lines, and, when the run stopped before its summary line (a step that never finished, cut short by the job's
 * timeout), the step it was in. Prints nothing for a run that reached its summary with no FAIL line. Always exits 0.
 */
const fs = require('fs');
const path = require('path');

const MAX_FAILS = 10;
/* The line each test prints as a step starts: `── <name>` (ui.js), `  step  <name>` (chat/run.js). */
const STEP = /^(?:── (.+)|  step  (.+))$/;
const FAIL = /^  FAIL  (.*)$/;
const SUMMARY = /^(?:VS Code window|look run): \d+ passed/;

/* GitHub's escaping of an annotation's message. */
const escape = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

/* The annotation lines for the output `text` of one run, named `label`. */
function annotations(text, label) {
  const lines = String(text).split(/\r?\n/);
  const out = [];
  let step = '';
  let fails = 0;
  let ended = false;
  for (const line of lines) {
    const s = STEP.exec(line);
    if (s) { step = s[1] || s[2]; continue; }
    const f = FAIL.exec(line);
    if (f && fails < MAX_FAILS) { fails++; out.push(`::error title=${label} failed::${escape(step ? `${step}: ${f[1]}` : f[1])}`); continue; }
    if (SUMMARY.test(line)) ended = true;
  }
  if (!ended) out.push(`::error title=${label} stopped::${escape(step ? `stopped in step ${step}, before its summary line` : 'stopped before its first step and before its summary line')}`);
  return out;
}

if (require.main === module) {
  for (const file of process.argv.slice(2)) {
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch (_) { console.log(`::warning title=window test output::${escape(`${path.basename(file)} was not written`)}`); continue; }
    for (const line of annotations(text, `window test (${path.basename(file, path.extname(file))})`)) console.log(line);
  }
}

module.exports = { annotations };
