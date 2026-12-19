// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long conversation's history made up for timing keys on a long log. Its shape is invented, not measured from any
 * conversation: per turn of the user's, four to twelve tool calls (three in four of them shell commands), now and then
 * a run of reply text between them and a short thought, and a reply at the end, with lengths drawn from these made-up
 * quantiles (characters):
 *   the user's message   p10 40, p50 300, p90 2000, p99 12000
 *   reply text           p10 60, p50 250, p90 1200, p99 4000; one reply in twenty-five has a table, one in twenty-five code
 *   a command's input    p10 80, p50 300, p90 1500, p99 6000
 *   a command's output   p10 100, p50 800, p90 6000, p99 40000
 * The words are made up too; the same arguments give the same events. history(engine, { rows }) makes about `rows`
 * rows of the chat's view, counted as lib/big-history-events.js counts them.
 */
const { TOOLS } = require('./big-history-events');

const WORDS = ('the page reads each row of the log and draws it once the reply is written while the tool gives back '
  + 'its output so that a long conversation stays where the reader left it and the box keeps what was typed until '
  + 'it goes to the agent with the files named in it').split(' ');
const FILES = ['src/index.js', 'src/ui/panel.js', 'src/host/history.js', 'test/panel.test.js', 'media/page.js', 'media/page.css'];
const Q = {
  user: [40, 300, 2000, 12000],
  text: [60, 250, 1200, 4000],
  input: [80, 300, 1500, 6000],
  output: [100, 800, 6000, 40000],
};

function numbers(seed) {
  let x = (seed >>> 0) || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}

function history(engine = 'claude', opts = {}) {
  const tools = TOOLS[engine] || TOOLS.claude;
  const rows = Number.isInteger(opts.rows) && opts.rows > 0 ? opts.rows : 10000;
  const rnd = numbers(opts.seed || 11);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  /* A length from quantiles [p10, p50, p90, p99], interpolated on a log scale. */
  const len = ([a, b, c, d]) => {
    const u = rnd();
    const at = [[0, a / 3], [0.1, a], [0.5, b], [0.9, c], [0.99, d], [1, d * 1.2]];
    for (let i = 1; i < at.length; i++) if (u <= at[i][0]) {
      const [u0, v0] = at[i - 1], [u1, v1] = at[i];
      return Math.max(1, Math.round(Math.exp(Math.log(v0) + (Math.log(v1) - Math.log(v0)) * ((u - u0) / (u1 - u0)))));
    }
    return d;
  };
  const words = (n) => { let s = ''; while (s.length < n) s += `${pick(WORDS)} `; return s.slice(0, n).trim() || 'ok'; };
  const prose = (n) => { const w = words(n); return `${w[0].toUpperCase()}${w.slice(1)}.`; };
  const lines = (n) => { const out = []; let k = 0; while (k < n) { const l = `${pick(FILES)}:${Math.floor(rnd() * 900)}: ${words(30 + Math.floor(rnd() * 60))}`; out.push(l); k += l.length + 1; } return out.join('\n'); };
  const start = Number.isFinite(opts.at) ? opts.at : Date.UTC(2026, 0, 5, 9, 0, 0);
  const out = [];
  let at = start, n = 0, turn = 0, made = 0;
  while (made < rows) {
    turn += 1;
    const turnId = `turn-${turn}`;
    at += 60000;
    out.push({ type: 'turnStart', turnId, at });
    out.push({ type: 'userMessage', text: prose(len(Q.user)), at });
    made += 1;
    const calls = 4 + Math.floor(rnd() * 9);
    for (let i = 0; i < calls && made < rows; i++) {
      if (rnd() < 0.15) { out.push({ type: 'reasoning', delta: prose(40 + Math.floor(rnd() * 100)), at: at += 300 }); made += 1; }
      if (i && rnd() < 0.3) { out.push({ type: 'text', delta: prose(len(Q.text)), at: at += 300 }); made += 1; }
      const id = `call-${++n}`;
      const c = rnd() < 0.75 ? tools.shell(`bash -c '${words(len(Q.input)).replace(/'/g, '')}'`) : rnd() < 0.5 ? tools.read(pick(FILES)) : tools.edit(pick(FILES), words(20), words(24));
      out.push({ type: 'toolCall', id, ...c, at: at += 400 });
      out.push({ type: 'toolResult', id, content: lines(len(Q.output)), isError: rnd() < 0.1, at: at += 600 + Math.floor(rnd() * 3000) });
      made += 1;
    }
    const k = rnd();
    let reply = prose(len(Q.text));
    if (k < 0.04) reply += `\n\n| Row | Kind | Time |\n|---|---|---|\n${Array.from({ length: 4 }, (_, i) => `| ${i + 1} | ${pick(WORDS)} | ${Math.floor(rnd() * 900)} ms |`).join('\n')}`;
    else if (k < 0.08) reply += `\n\n\`\`\`js\nconst v = read(rows[${turn}]);\n\`\`\``;
    out.push({ type: 'text', delta: reply, at: at += 1200 });
    made += 1;
    out.push({ type: 'usage', input: 20000 + turn * 120, output: 900, contextUsed: 20000 + turn * 120, costUsd: 0.02, at: at += 10 });
    out.push({ type: 'turnEnd', turnId, reason: 'endTurn', at: at += 10 });
    made += 1;
  }
  return out;
}

module.exports = { history };
