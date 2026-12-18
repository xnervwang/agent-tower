// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation lib/cx-row-fold.js opens in Codex's own page and in Agent Tower's, written by
 * test/corpus/codex-work-items.js: one turn with one row of each kind that opens (a command whose output is longer than
 * its box, a command that failed, a command too long for two lines, a file change, an MCP call, and two images the
 * model looked at), with a short line of commentary between each so that no two of them are drawn as one group.
 * cx-compare, which pictures the cases of every module but work-items, pictures this one too.
 */
const fs = require('fs');
const path = require('path');
const { conversation } = require(path.join(__dirname, '..', '..', '..', 'corpus', 'codex-work-items.js'));

const DAY = 86400000;
const ID = '019b2c10-0000-7000-8000-000000000001';
const CASE = 'row-fold';
const USER = 'Fold and unfold each kind of row.';
const SEQ = 'seq 1 120';
const LINT = 'npm run lint';
/* A command too long for two lines of its card at any width the window gives the page. */
const LONG = `node scripts/report.js ${Array.from({ length: 12 }, (_, i) => `--input data/2026-11-${String(i + 1).padStart(2, '0')}/orders.csv`).join(' ')} --output out/report.html --group-by region,channel,product`;
const SEQ_OUT = `${Array.from({ length: 120 }, (_, i) => String(i + 1)).join('\n')}\n`;
const DIFF = '@@ -11,3 +11,5 @@\n // line 11 of the parser\n-function parse(input) { return input.split(","); }\n+function parse(input) {\n+  return input.match(/("[^"]*"|[^,]+)/g) || [];\n+}\n // line 13 of the parser\n';
const PICTURES = ['fold-red.png', 'fold-blue.png'];

/* A small picture of one colour, as a PNG file. */
function png(w, h, rgb) {
  const zlib = require('zlib');
  const crc = (buf) => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(w).fill(rgb).flat())]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

function cases({ cwd, now }) {
  fs.mkdirSync(path.join(cwd, 'src'), { recursive: true });
  /* Larger than either page draws them in the row, so that each page has a bigger view to open. */
  fs.writeFileSync(path.join(cwd, PICTURES[0]), png(900, 600, [220, 40, 40]));
  fs.writeFileSync(path.join(cwd, PICTURES[1]), png(600, 900, [40, 80, 220]));
  const c = conversation({ id: ID, cwd, start: now - 2 * DAY });
  c.turn({ user: USER, steps: [
    { say: 'First the numbers.', phase: 'commentary' },
    { command: SEQ, output: SEQ_OUT },
    { say: 'Then the checks.', phase: 'commentary' },
    { command: LINT, output: 'src/parser.js:12: unexpected token\n1 problem\n', exit: 1 },
    { say: 'Then the report.', phase: 'commentary' },
    { command: LONG, output: 'wrote out/report.html\n' },
    { say: 'Then the parser.', phase: 'commentary' },
    { patch: [{ path: 'src/parser.js', update: DIFF }] },
    { say: 'Then the demo tool.', phase: 'commentary' },
    { mcp: { server: 'demo', tool: 'echo', args: { text: 'hello from the model' }, content: [{ type: 'text', text: 'echo: hello from the model' }] } },
    { say: 'Then the two pictures.', phase: 'commentary' },
    { view: PICTURES[0] },
    { view: PICTURES[1] },
    { say: 'Each row is there.', phase: 'final_answer' },
  ] });
  return [{ name: CASE, rollouts: [{ id: c.id, lines: c.lines }], ready: USER, note: 'opened by cx-row-fold, which presses each row' }];
}

module.exports = { cases, ID, CASE, USER, SEQ, LINT, LONG };
