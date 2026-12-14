// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Turns what a test run printed into GitHub annotations, which anyone can read without signing in, where the job's log
 * and its results cannot be read that way: the run's first ten FAIL lines, each under the part or step it came in, and,
 * when the run stopped before its summary line (cut short by the job's timeout, or crashed), the part or step it was in.
 * test/annotate.js reads test/check.js's output with it, test/vscode/annotate.js a window test's.
 */
const fs = require('fs');
const path = require('path');

const MAX_FAILS = 10;
const FAIL = /^  FAIL  (.*)$/;
/* How each kind of run marks the start of a part or step, and its end. */
const KINDS = {
  /* test/check.js: `── <part>`, and `<n> passed, <n> failed, <n> could not run here` at the end. */
  suite: { unit: 'part', head: /^── (.+)$/, summary: /^\d+ passed, \d+ failed, \d+ could not run here$/ },
  /* `── <name>` (test/vscode/ui.js), `  step  <name>` (test/vscode/chat/run.js). */
  window: { unit: 'step', head: /^(?:── (.+)|  step  (.+))$/, summary: /^(?:VS Code window|look run): \d+ passed/ },
};

/* GitHub's escaping of an annotation's message. */
const escape = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

/* The annotation lines for the output `text` of one run of `kind` (a key of KINDS), named `label`. */
function annotations(text, label, kind) {
  const { unit, head, summary } = KINDS[kind];
  const out = [];
  let at = '';
  let fails = 0;
  let ended = false;
  for (const line of String(text).split(/\r?\n/)) {
    const h = head.exec(line);
    if (h) { at = h[1] || h[2]; continue; }
    const f = FAIL.exec(line);
    if (f && fails < MAX_FAILS) { fails++; out.push(`::error title=${label} failed::${escape(at ? `${at}: ${f[1]}` : f[1])}`); continue; }
    if (summary.test(line)) ended = true;
  }
  if (!ended) out.push(`::error title=${label} stopped::${escape(at ? `stopped in ${unit} ${at}, before its summary line` : `stopped before its first ${unit} and before its summary line`)}`);
  return out;
}

/* Prints the annotations of each output file in `files`, read as `kind`; `label(file)` names its run. A file that was
   not written gets a warning titled `missing`. */
function print(files, kind, label, missing) {
  for (const file of files) {
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch (_) { console.log(`::warning title=${missing}::${escape(`${path.basename(file)} was not written`)}`); continue; }
    for (const line of annotations(text, label(file), kind)) console.log(line);
  }
}

module.exports = { annotations, print };
