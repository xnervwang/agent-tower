// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * plan_common.Tail.bytes_after: the bytes of a transcript after an offset, up to where the file ended when the tail was
 * opened, read through the same cached windows that lines() uses. plan_common.js runs from a copy of the Claude Code
 * plugin (which node build/copies.js makes from shared/plugin/), where the agent's plan_agent.js is beside it.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const plugin = tmp('tail-plugin');
  fs.cpSync(path.join(root, 'chat', 'claude-plugin', 'agent-work-plan'), plugin, { recursive: true });
  const hooks = path.join(plugin, 'hooks');
  const file = path.join(tmp('tail-bytes'), 'transcript.jsonl');
  const script = `
const fs = require('fs');
const path = require('path');
const C = require(path.join(${JSON.stringify(hooks)}, 'plan_common.js'));
const p = ${JSON.stringify(file)};
const lines = [];
for (let i = 0; i < 40000; i += 1) lines.push('{"n": ' + i + '}\\n');
const data = Buffer.from(lines.join(''));
fs.writeFileSync(p, data);
const size = data.length;
const out = {};
const t = new C.Tail(p);
out.end = t.bytes_after(size).length === 0 && t.bytes_after(size + 10).length === 0;
out.near = t.bytes_after(size - 7).equals(data.subarray(size - 7));
out.held = t.size - t.start;
out.far = t.bytes_after(1000).equals(data.subarray(1000));
out.whole = t.bytes_after(0).equals(data) && t.bytes_after(-5).equals(data);
const t2 = new C.Tail(p);
let first;
for (const l of t2.lines()) if (l) { first = l; break; }
out.after_lines = t2.bytes_after(size - 100).equals(data.subarray(size - 100)) && first === '{"n": 39999}';
fs.appendFileSync(p, '{"n": "later"}\\n');
out.opened_end = t2.bytes_after(size - 3).equals(data.subarray(size - 3));
process.stdout.write(JSON.stringify(out));
`;
  const r = cp.spawnSync(process.execPath, ['-e', script], { encoding: 'utf8' });
  let got = {};
  try { got = JSON.parse(r.stdout); } catch (_) { got = { error: r.stderr || r.stdout }; }
  eq(got.end, true, 'Tail.bytes_after gives nothing at or past the end the file had when the tail was opened');
  eq(got.near && got.held > 0 && got.held < 400000, true, 'and the bytes after an offset near the end come from the first window it reads, not the whole file', got);
  eq(got.far, true, 'an offset far back is reached by growing the cached tail', got);
  eq(got.whole, true, 'offset 0, or below it, gives the whole file', got);
  eq(got.after_lines, true, 'it reuses the bytes lines() already read', got);
  eq(got.opened_end, true, 'bytes written after the tail was opened are not part of it', got);
};
