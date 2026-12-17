// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-command-lines]`, for the window test of
   shell commands of several lines folded by their lines in their boxes (lib/claude-command-lines.js). The model runs
   four commands, each printing a line: twelve echo lines; a script written with a here-document and then run; three
   lines, one of them long; and two hundred echo lines; then it ends the turn. The messages are what Claude Code
   2.1.346 sends, as src/engines/claude/mapper.js reads them. The ids and words are made up. */
const echo = (n, word) => Array.from({ length: n }, (_, i) => `echo ${word}-${i + 1}`).join('\n');
const LINES = Object.freeze({
  twelve: Object.freeze({ command: echo(12, 'line'), description: 'Print twelve lines' }),
  script: Object.freeze({
    command: ["cat > /tmp/check.py << 'EOF'", ...Array.from({ length: 10 }, (_, i) => `print('check ${i + 1}')`), 'EOF', 'python3 /tmp/check.py'].join('\n'),
    description: 'Write and run a script',
  }),
  wide: Object.freeze({
    command: `echo first\necho ${Array.from({ length: 30 }, (_, i) => `alpha-beta-gamma-${i + 1}`).join(' ')}\necho last`,
    description: 'Print a long line',
  }),
  many: Object.freeze({ command: echo(200, 'row'), description: 'Print two hundred lines' }),
  printed: 'done',
  done: 'LINES DRAWN',
});

async function play(ctx) {
  const call = (name, input) => { const id = ctx.id('toolu'); ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use'); return id; };
  for (const key of ['twelve', 'script', 'wide', 'many']) {
    const c = LINES[key];
    ctx.result(call('Bash', { command: c.command, description: c.description }), LINES.printed, { stdout: LINES.printed, stderr: '', interrupted: false });
  }
  ctx.answer([{ type: 'text', text: LINES.done }], 'end_turn');
  ctx.end(LINES.done);
}

module.exports = { play, LINES };
