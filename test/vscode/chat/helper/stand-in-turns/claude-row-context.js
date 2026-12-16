// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-context]`, for the window test of
   the unchanged lines an edit's or a write's row shows around its change (lib/claude-row-context.js). The model asks,
   one after the other and each waiting for its answer:
   - to Edit CONFIG.file, held as CONFIG.before, replacing CONFIG.old with CONFIG.new: its third line of five;
   - to Edit PLAN.file, held as PLAN.before, replacing PLAN.old with PLAN.new: lines 4 to 18 given, of which lines 4 and
     18 change, a blank line next to each;
   - to Write NOTES.file, held as NOTES.before, with NOTES.after: its fifth line of eight changed;
   - to Edit PLAN.file again, replacing DENIED.old with DENIED.new, which the test declines.
   An allow writes the file with the input the answer gives, as the program would run the call, and the call's result
   is the program's account of it, its structuredPatch in hunks with three unchanged lines on each side of a change as
   Claude Code gives them (hunksOf); a deny is the error the program gives a declined call, with no account. The model
   then replies DONE. */
const fs = require('fs');
const path = require('path');

/* The lines of `a` turned into those of `b` as the program's structuredPatch gives them: hunks { oldStart, oldLines,
   newStart, newLines, lines }, each line marked ' ', '-' or '+', with `context` unchanged lines on each side of a change,
   two changes closer than twice that in one hunk. */
function hunksOf(a, b, context = 3) {
  const lines = (t) => { const l = String(t).split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };
  const x = lines(a);
  const y = lines(b);
  const L = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = [];
  for (let i = 0, j = 0; i < x.length || j < y.length;) {
    if (i < x.length && j < y.length && x[i] === y[j]) { ops.push({ k: ' ', t: x[i], o: i, n: j }); i++; j++; } else if (i < x.length && (j >= y.length || L[i + 1][j] >= L[i][j + 1])) { ops.push({ k: '-', t: x[i], o: i, n: j }); i++; } else { ops.push({ k: '+', t: y[j], o: i, n: j }); j++; }
  }
  const changed = ops.map((o, i) => (o.k === ' ' ? -1 : i)).filter((i) => i >= 0);
  const spans = [];
  for (const i of changed) {
    const last = spans[spans.length - 1];
    if (last && i - last[1] - 1 <= 2 * context) last[1] = i; else spans.push([i, i]);
  }
  return spans.map(([from, to]) => {
    const part = ops.slice(Math.max(0, from - context), Math.min(ops.length, to + context + 1));
    return { oldStart: part[0].o + 1, oldLines: part.filter((o) => o.k !== '+').length, newStart: part[0].n + 1, newLines: part.filter((o) => o.k !== '-').length,
      lines: part.map((o) => o.k + o.t) };
  });
}

const CONFIG = Object.freeze({
  file: 'context/config.js',
  before: '// Settings of the expense tracker.\nconst NAME = "expense-tracker";\nconst VERSION = "0.4.0";\nconst LIMIT = 10;\nmodule.exports = { NAME, VERSION, LIMIT };\n',
  old: 'const VERSION = "0.4.0";',
  new: 'const VERSION = "0.5.0";',
});
const PLAN_OLD = 'RATE = 0.05\n\ndef monthly(total):\n    return total / 12\n\ndef yearly(total):\n    return total * 12\n\ndef weekly(total):\n    return total / 52\n\ndef daily(total):\n    return total / 365\n\nLIMIT = 100';
const PLAN = Object.freeze({
  file: 'context/plan.py',
  before: `# Monthly budget helpers.\nimport math\n\n${PLAN_OLD}\nNAME = "budget"\n`,
  old: PLAN_OLD,
  new: PLAN_OLD.replace('RATE = 0.05', 'RATE = 0.07').replace('LIMIT = 100', 'LIMIT = 120'),
});
const NOTES = Object.freeze({
  file: 'context/notes.txt',
  before: 'alpha\nbravo\ncharlie\ndelta\necho\nfoxtrot\ngolf\nhotel\n',
  after: 'alpha\nbravo\ncharlie\ndelta\necho two\nfoxtrot\ngolf\nhotel\n',
});
const DENIED = Object.freeze({ old: 'NAME = "budget"', new: 'NAME = "planner"' });
const DONE = 'The version, the rate, the limit and the notes are updated; the name stays.';
/* What Claude Code answers a call the user declined. */
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

/* Asks to run `name` with `input` and waits for the answer; an allow runs `apply` with the input it gives, and the
   call's result gives the program's account of it as Claude Code does; a deny gives the error it gives. */
async function call(ctx, name, input, apply) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, display_name: name, input, tool_use_id: toolId, description: path.basename(input.file_path),
    permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  if (!answer || answer.behavior !== 'allow') {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINE, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
    return false;
  }
  const used = { ...input, ...(answer.updatedInput || {}) };
  const before = fs.existsSync(used.file_path) ? fs.readFileSync(used.file_path, 'utf8') : null;
  apply(used);
  const now = fs.readFileSync(used.file_path, 'utf8');
  const structuredPatch = hunksOf(before || '', now);
  const account = name === 'Write'
    ? { type: before === null ? 'create' : 'update', filePath: used.file_path, content: used.content, structuredPatch, originalFile: before }
    : { filePath: used.file_path, oldString: used.old_string, newString: used.new_string, originalFile: before, structuredPatch, userModified: false, replaceAll: false };
  ctx.result(toolId, `The file ${used.file_path} has been updated.`, account);
  return true;
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const edit = (i) => fs.writeFileSync(i.file_path, fs.readFileSync(i.file_path, 'utf8').replace(i.old_string, i.new_string));
  ctx.answer([{ type: 'text', text: 'I will raise the version, the rate and the limit, update the notes and rename the plan.' }], 'tool_use');
  await call(ctx, 'Edit', { file_path: at(CONFIG.file), old_string: CONFIG.old, new_string: CONFIG.new, replace_all: false }, edit);
  await call(ctx, 'Edit', { file_path: at(PLAN.file), old_string: PLAN.old, new_string: PLAN.new, replace_all: false }, edit);
  await call(ctx, 'Write', { file_path: at(NOTES.file), content: NOTES.after }, (i) => fs.writeFileSync(i.file_path, i.content));
  await call(ctx, 'Edit', { file_path: at(PLAN.file), old_string: DENIED.old, new_string: DENIED.new, replace_all: false }, edit);
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, hunksOf, CONFIG, PLAN, NOTES, DENIED, DONE };
