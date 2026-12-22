#!/usr/bin/env node
// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Turn a direct write to the work plan file into a pointer to the plan's own tools.
 *
 * Codex's sandbox lets a shell command or a patch write only the workspace and the temporary directory, and the plan
 * lives under CODEX_HOME. A write there therefore stops for an approval, and whoever approves it has no way to see that
 * the same change was one tool call away. The row tools also keep what a direct write does not: the clock read for
 * `since`, the lock against another writer, and the limits on a description and a question.
 *
 * So a patch that touches a plan file, or a shell command that writes into the plan directory, is refused before it
 * asks, with the tool to use instead. Reading the plan - `cat`, `sed -n`, `jq` - is left alone: it needs no approval,
 * and it is how the plan is read after a compaction.
 *
 * The Node form of guard-work-plan.py: the same answers to the same input (test/py-js/cases/codex-guard-work-plan-*.json).
 */
const { json_dumps, run_cli } = require('./pycompat');
const { shell_command } = require('./changes');
const { MCP_TOOLS, PLUGIN_DIR_NAME, read_payload, settings } = require('./plan_path');

const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const get = (d, key) => (Object.prototype.hasOwnProperty.call(d, key) && d[key] !== undefined ? d[key] : null);
const truthy = (v) => (Array.isArray(v) ? v.length > 0 : isDict(v) ? Object.keys(v).length > 0 : Boolean(v && (typeof v !== 'object' || Number(v) !== 0)));

/* Python's \b before a word that starts with a word character: no letter, digit or underscore just before it. */
const WORD_START = '(?<![\\p{L}\\p{N}_])';
const REDIRECT = /(?:^|[\s;&|(])\d?>>?\s*([^\s|;&)]+)/gu;
const TEE = new RegExp(`${WORD_START}tee\\s+(?:-a\\s+)?([^\\s|;&]+)`, 'gu');
const IN_PLACE = new RegExp(`${WORD_START}(?:cp|mv|rm|touch|truncate|install|ln|sed\\s+-i)\\s[^|;&\\n]*`, 'gu');
const OPEN_WRITE = /open\(\s*['"]([^'"]+)['"]\s*,\s*(?:mode\s*=\s*)?['"][^'"]*[wax]/gu;

/* What a shell command writes to: redirect targets, tee's files, and the whole argument list of a command that changes
   files in place (cp, mv, rm, touch, sed -i, ...). Over-inclusive on purpose for the last kind: one of those commands
   naming the plan directory anywhere is taken as writing into it. */
function shell_targets(command) {
  return [...[...command.matchAll(REDIRECT)].map((m) => m[1]), ...[...command.matchAll(TEE)].map((m) => m[1]),
    ...[...command.matchAll(IN_PLACE)].map((m) => m[0]), ...[...command.matchAll(OPEN_WRITE)].map((m) => m[1])];
}

function writes_plan(tool, tool_input) {
  const text = typeof tool_input !== 'string' ? json_dumps(tool_input, { ensure_ascii: false }) : tool_input;
  if (!text.includes(PLUGIN_DIR_NAME)) return false;
  if (['apply_patch', 'Write', 'Edit'].includes(tool)) return true;
  if (tool === 'Bash') {
    const command = shell_command(tool_input);
    /* The row command itself, run by hand, is how a person keeps the plan without the tools; let it ask. Its Python
       form and its Node form are the same command. */
    if (command.includes('plan-row.py') || command.includes('plan-row.js')) return false;
    return shell_targets(command).some((t) => t.includes(PLUGIN_DIR_NAME));
  }
  return false;
}

function main(argv, io) {
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  if (!isDict(payload) || !settings().enabled) return 0;
  const tool = get(payload, 'tool_name');
  if (!writes_plan(truthy(tool) ? String(tool) : '', get(payload, 'tool_input'))) return 0;
  io.out(`${json_dumps({ hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason: `This writes the work plan file directly, which the sandbox would stop for an approval. Use ${MCP_TOOLS} instead: `
      + 'they need no approval and keep the plan\'s times and limits. To change a title or move a row, which the '
      + 'tools do not do, ask the user to edit the file.',
  } })}\n`);
  return 0;
}

/* repr() of a str, as the self-test's lines show what each case was given. */
function strRepr(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === quote || ch === '\\') out += `\\${ch}`;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (c < 0x20 || c === 0x7f) out += `\\x${c.toString(16).padStart(2, '0')}`;
    else out += ch;
  }
  return out + quote;
}
/* str() of a case's input: a str as it is, a dict of str as Python writes one. */
const shown = (v) => (typeof v === 'string' ? v : `{${Object.keys(v).map((k) => `${strRepr(k)}: ${strRepr(v[k])}`).join(', ')}}`);

function selftest(io) {
  const plan = `/home/u/.codex/plugins/data/${PLUGIN_DIR_NAME}/01a2fa4e-0000-7000-8000-000000000003.json`;
  const cases = [
    ['apply_patch', `*** Begin Patch\n*** Update File: ${plan}\n`, true],
    ['Bash', { command: `cat ${plan}` }, false],
    ['Bash', { command: `jq . ${plan} > /tmp/x` }, false],
    ['Bash', { command: `python3 -c "open('${plan}','w').write('{}')"` }, true],
    ['Bash', { command: `echo '{}' > ${plan}` }, true],
    ['Bash', { command: `python3 /x/hooks/plan-row.py ${plan} set 1 done` }, false],
    ['Bash', { command: `/h/.agent-tower/bin/run-node /x/hooks/plan-row.js ${plan} set 1 done > /tmp/out` }, false],
    ['Bash', { command: 'echo hi > /tmp/other' }, false],
    ['Bash', { command: `cp /tmp/x ${plan}` }, true],
    ['Bash', { command: `sed -n 1,5p ${plan}` }, false],
    ['Bash', { command: `cat ${plan} | tee ${plan}.bak` }, true],
    ['apply_patch', '*** Begin Patch\n*** Update File: src/a.py\n', false],
  ];
  let bad = 0;
  for (const [tool, given, want] of cases) {
    const got = writes_plan(tool, given);
    if (got !== want) bad += 1;
    io.out(`${(got === want ? 'PASS' : 'FAIL').padEnd(4)} ${tool} ${[...shown(given)].slice(0, 70).join('').replace(/\n/g, ' ')}\n`);
  }
  io.out(`${bad ? `${bad} checks FAILED` : 'all checks pass'}\n`);
  return bad ? 1 : 0;
}

module.exports = { shell_targets, writes_plan, main, selftest };

if (require.main === module) run_cli((argv, io) => (argv.includes('--selftest') ? selftest(io) : main(argv, io)));
