// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long conversation's history as an engine replays it, made up for the checks of a long replay: the AgentEvents of
 * enough turns to make about `rows` items of the chat's view (chat/src/ui/view-model.js), shaped as Claude Code's,
 * Codex's or OpenCode's own are. Each turn has the user's message, a thought, a remark, calls of the agent's own tools
 * with what they gave back (shell output, a file read, an edit, a search, a to-do list), and a long reply with
 * Markdown: a heading, lists, a code block, a table and a picture's reference. The same arguments give the same events.
 */

/* The calls of each agent's tools, named and given as its engine sends them. */
const TOOLS = {
  claude: {
    shell: (command) => ({ name: 'Bash', input: { command, description: `Run ${command.split(' ')[0]}` } }),
    read: (file) => ({ name: 'Read', input: { file_path: file } }),
    edit: (file, a, b) => ({ name: 'Edit', input: { file_path: file, old_string: a, new_string: b } }),
    search: (pattern) => ({ name: 'Grep', input: { pattern, path: 'src' } }),
    todos: (todos) => ({ name: 'TodoWrite', input: { todos: todos.map((t) => ({ content: t.content, status: t.status, activeForm: t.content })) } }),
  },
  codex: {
    shell: (command) => ({ name: 'shell', input: { command, cwd: '/work/repo' } }),
    read: (file) => ({ name: 'read', input: { path: file } }),
    edit: (file, a, b) => ({ name: 'apply_patch', input: { patchText: `*** Begin Patch\n*** Update File: ${file}\n@@\n-${a}\n+${b}\n*** End Patch`, path: file, offset: 12 } }),
    search: (pattern) => ({ name: 'shell', input: { command: `rg -n ${pattern} src`, cwd: '/work/repo' } }),
    todos: (todos) => ({ name: 'todowrite', input: { todos } }),
  },
  opencode: {
    shell: (command) => ({ name: 'bash', input: { command, description: `Run ${command.split(' ')[0]}` } }),
    read: (file) => ({ name: 'read', input: { filePath: file } }),
    edit: (file, a, b) => ({ name: 'edit', input: { filePath: file, oldString: a, newString: b } }),
    search: (pattern) => ({ name: 'grep', input: { pattern, path: 'src' } }),
    todos: (todos) => ({ name: 'todowrite', input: { todos } }),
  },
};

const WORDS = ('the page reads each row of the log and draws it once the reply is written while the tool gives back '
  + 'its output so that a long conversation stays where the reader left it and the box keeps what was typed until '
  + 'it goes to the agent with the files named in it').split(' ');
const FILES = ['src/index.js', 'src/ui/panel.js', 'src/host/history.js', 'test/panel.test.js', 'media/page.js', 'media/page.css'];

/* A generator of numbers in [0, 1) from `seed`, the same each time. */
function numbers(seed) {
  let x = (seed >>> 0) || 1;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
}

function history(engine = 'opencode', opts = {}) {
  const tools = TOOLS[engine] || TOOLS.opencode;
  const rows = Number.isInteger(opts.rows) && opts.rows > 0 ? opts.rows : 4000;
  const rnd = numbers(opts.seed || 7);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const words = (n) => Array.from({ length: n }, () => pick(WORDS)).join(' ');
  const sentence = (n) => { const w = words(n); return `${w[0].toUpperCase()}${w.slice(1)}.`; };
  const para = (n) => Array.from({ length: n }, () => sentence(8 + Math.floor(rnd() * 14))).join(' ');
  const code = (n) => Array.from({ length: n }, (_, i) => `  const v${i} = read(rows[${i}]) + ${Math.floor(rnd() * 100)};`).join('\n');
  const start = Number.isFinite(opts.at) ? opts.at : Date.UTC(2026, 0, 5, 9, 0, 0);
  const out = [];
  let at = start;
  let n = 0;
  let turn = 0;
  let made = 0;
  const call = (c, result, isError = false) => {
    const id = `call-${++n}`;
    out.push({ type: 'toolCall', id, ...c, at: at += 400 });
    out.push({ type: 'toolResult', id, content: result, isError, at: at += 600 + Math.floor(rnd() * 3000) });
    made += 1;
  };
  while (made < rows) {
    turn += 1;
    const turnId = `turn-${turn}`;
    at += 60000;
    out.push({ type: 'turnStart', turnId, at });
    out.push({ type: 'userMessage', text: turn % 9 === 0 ? `${para(6)}\n\n${para(5)}\n\n${para(4)}` : para(1 + Math.floor(rnd() * 3)), at });
    out.push({ type: 'reasoning', delta: para(2 + Math.floor(rnd() * 4)), at: at += 800 });
    out.push({ type: 'text', delta: sentence(10), at: at += 300 });
    made += 3;
    const file = pick(FILES);
    call(tools.shell(`git status --short ${file}`), Array.from({ length: 6 + Math.floor(rnd() * 30) }, (_, i) => ` M ${pick(FILES)}:${i}`).join('\n'));
    call(tools.read(file), Array.from({ length: 40 + Math.floor(rnd() * 160) }, (_, i) => `${i + 1}\t${words(6 + Math.floor(rnd() * 8))}`).join('\n'));
    call(tools.search(pick(WORDS)), Array.from({ length: 3 + Math.floor(rnd() * 12) }, () => `${pick(FILES)}:${Math.floor(rnd() * 900)}: ${words(7)}`).join('\n'));
    call(tools.edit(file, words(4), words(5)), `Edited ${file}.`);
    if (turn % 3 === 0) call(tools.todos([{ content: sentence(4), status: 'completed' }, { content: sentence(5), status: 'in_progress' }, { content: sentence(3), status: 'pending' }]), 'Updated the list.');
    if (turn % 4 === 0) call(tools.shell('npm test'), `${Array.from({ length: 20 }, () => `ok ${words(5)}`).join('\n')}\nnot ok ${words(4)}\nexit 1`, true);
    const reply = [
      `## ${sentence(4).slice(0, -1)}`,
      para(3 + Math.floor(rnd() * 5)),
      Array.from({ length: 3 + Math.floor(rnd() * 4) }, () => `- \`${pick(FILES)}\`: ${sentence(9)}`).join('\n'),
      '```js',
      `function step${turn}(rows) {`,
      code(6 + Math.floor(rnd() * 20)),
      '}',
      '```',
      '| Row | Kind | Time |\n|---|---|---|\n' + Array.from({ length: 4 }, (_, i) => `| ${i + 1} | ${pick(WORDS)} | ${Math.floor(rnd() * 900)} ms |`).join('\n'),
      `![the page after step ${turn}](/work/repo/shots/step-${turn}.png)`,
      para(2 + Math.floor(rnd() * 3)),
    ].join('\n\n');
    out.push({ type: 'text', delta: reply, at: at += 1200 });
    made += 1;
    out.push({ type: 'usage', input: 20000 + turn * 120, output: 900 + Math.floor(rnd() * 2000), contextUsed: 20000 + turn * 120, costUsd: 0.02, at: at += 10 });
    out.push({ type: 'turnEnd', turnId, reason: 'endTurn', at: at += 10 });
    made += 1;
  }
  return out;
}

module.exports = { history, TOOLS };
