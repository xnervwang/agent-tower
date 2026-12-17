// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-call-rows]`, for the window test of a
   Claude Code page's call rows (lib/claude-call-rows.js). The model asks to run a Monitor, which runs once allowed; runs
   a command of two parts and one of one; reads a file by three paths that are not tidy and one in a folder whose name
   holds U+2066; greps a file, edits a notebook and edits a file; then asks to run a command with U+202E, which is
   refused. With "edit" after the tag it asks to edit another file instead, which is refused. Each file is written first. */
const fs = require('fs');
const path = require('path');

const LRI = String.fromCharCode(0x2066);
const RLO = String.fromCharCode(0x202e);
const ROWS = Object.freeze({
  monitor: Object.freeze({ description: 'Ping localhost twice', timeout_ms: 300000, command: 'ping -c 2 127.0.0.1' }),
  task: 'b7xk2q9mw',
  two: Object.freeze({ command: "printf 'beta-two\\n' > beta.txt && cat beta.txt", description: 'Write and show beta' }),
  one: Object.freeze({ command: 'echo alpha-one', description: 'Print alpha-one' }),
  notes: 'rows/created/a/notes.txt',
  untidy: Object.freeze(['rows/created//a/notes.txt', 'rows/created/./a/notes.txt', 'rows/created/../created/a/notes.txt']),
  bidiFolder: `rows/x${LRI}y`,
  rates: 'rows/rates.py',
  notebook: 'rows/calc.ipynb',
  other: 'rows/other.py',
  bidiCommand: `echo 'ab${RLO}cd' > bidi.txt`,
  done: 'The rows are drawn.',
});
const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const STARTED = `Monitor started (task ${ROWS.task}, expires in 5m unless the source ends first; you get one notice at expiry - re-arm if you still need the watch). You will be notified on each event. Keep working - do not poll or sleep. Events may arrive while you are waiting for the user - an event is not their reply.`;

async function play(ctx, words) {
  const at = (rel) => `${ctx.cwd}/${rel}`;
  const put = (rel, text) => { fs.mkdirSync(path.dirname(at(rel)), { recursive: true }); fs.writeFileSync(at(rel), text); };
  const call = (name, input) => { const id = ctx.id('toolu'); ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use'); return id; };
  const refuse = (id) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINED, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
  const ask = (id, name, input) => ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: id, permission_suggestions: [] });
  if (/\bedit\b/.test(words)) {
    put(ROWS.other, 'VALUE = 10\n');
    const input = { file_path: at(ROWS.other), old_string: 'VALUE = 10', new_string: 'VALUE = 11', replace_all: false };
    const id = call('Edit', input);
    await ask(id, 'Edit', input);
    refuse(id);
    ctx.answer([{ type: 'text', text: ROWS.done }], 'end_turn');
    ctx.end(ROWS.done);
    return;
  }
  put(ROWS.notes, 'alpha\n');
  put(`${ROWS.bidiFolder}/note.txt`, 'hello\n');
  put(ROWS.rates, 'RATE_A = 1\nRATE_B = 2\n');
  put(ROWS.notebook, JSON.stringify({ cells: [{ cell_type: 'code', id: 'c1', metadata: {}, outputs: [], execution_count: null, source: ['x = 1'] }], metadata: {}, nbformat: 4, nbformat_minor: 5 }));
  const watch = call('Monitor', ROWS.monitor);
  await ask(watch, 'Monitor', ROWS.monitor);
  ctx.result(watch, STARTED, { taskId: ROWS.task, timeoutMs: 300000, persistent: false });
  for (const [input, printed] of [[ROWS.two, 'beta-two'], [ROWS.one, 'alpha-one']]) ctx.result(call('Bash', input), printed, { stdout: printed, stderr: '', interrupted: false });
  for (const rel of [...ROWS.untidy, `${ROWS.bidiFolder}/note.txt`]) {
    const id = call('Read', { file_path: at(rel) });
    ctx.result(id, '     1\thello', { type: 'text', file: { filePath: at(rel), content: 'hello\n', numLines: 1, startLine: 1, totalLines: 1 } });
  }
  ctx.result(call('Grep', { pattern: 'RATE', path: at(ROWS.rates) }), `Found 1 file\n${at(ROWS.rates)}`);
  ctx.result(call('NotebookEdit', { notebook_path: at(ROWS.notebook), cell_id: 'c1', new_source: 'x = 2' }), 'Updated cell c1 with x = 2');
  const edit = call('Edit', { file_path: at(ROWS.rates), old_string: 'RATE_B = 2', new_string: 'RATE_B = 20', replace_all: false });
  fs.writeFileSync(at(ROWS.rates), 'RATE_A = 1\nRATE_B = 20\n');
  ctx.result(edit, `The file ${at(ROWS.rates)} has been updated successfully.`, { filePath: at(ROWS.rates), oldString: 'RATE_B = 2', newString: 'RATE_B = 20', originalFile: 'RATE_A = 1\nRATE_B = 2\n',
    structuredPatch: [{ oldStart: 2, oldLines: 1, newStart: 2, newLines: 1, lines: ['-RATE_B = 2', '+RATE_B = 20'] }], userModified: false, replaceAll: false });
  const bidi = { command: ROWS.bidiCommand, description: 'Write text with a right-to-left override' };
  const cmd = call('Bash', bidi);
  await ask(cmd, 'Bash', bidi);
  refuse(cmd);
  ctx.answer([{ type: 'text', text: ROWS.done }], 'end_turn');
  ctx.end(ROWS.done);
}

module.exports = { play, ROWS };
