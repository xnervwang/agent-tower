// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-styleset]`, for the window test of
   the cards' look (lib/claude-styleset.js). The model asks, one after the other and each waiting for its answer:
   - to Write STYLE.write, a file the folder does not hold;
   - to Edit STYLE.edit, replacing STYLE.old with STYLE.new;
   - to run STYLE.command with Bash, offering a rule for it in the project's local settings, so that the second answer
     names a place the user can change;
   - to call the editor's getDiagnostics (STYLE.tool), with no arguments;
   - the two questions of STYLE.questions with AskUserQuestion;
   and then ends the turn. An allow runs a Write or an Edit on the folder; the command and getDiagnostics answer with
   made-up words. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const STYLE = Object.freeze({
  write: 'look/plan.txt',
  content: 'first line\nsecond line\n',
  edit: 'look/plan.txt',
  old: 'second line',
  new: 'second line, revised',
  command: 'mkdir -p look/out && touch look/out/ready.txt',
  description: 'Create the output folder and a marker file',
  rule: 'mkdir -p look/out',
  tool: 'mcp__claude-vscode__getDiagnostics',
  questions: [
    { question: 'Which drink?', header: 'Drink', multiSelect: false, options: [{ label: 'Tea', description: 'Hot leaf tea' }, { label: 'Coffee', description: 'Brewed coffee' }] },
    { question: 'Which colour?', header: 'Color', multiSelect: false, options: [{ label: 'Red', description: 'Warm' }, { label: 'Blue', description: 'Cool' }] },
  ],
  done: 'All five asked.',
});

/* Asks to run `name` with `input`, `extra` added to the request, and resolves the answer. */
async function asks(ctx, name, input, extra) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, input, tool_use_id: toolId, ...extra });
  return { toolId, allowed: !!answer && answer.behavior === 'allow', answer };
}

async function play(ctx) {
  const at = (rel) => path.join(ctx.cwd, rel);
  const refused = (id) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: DECLINED, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base() });
  ctx.answer([{ type: 'text', text: 'I will write the plan, revise it, make the output folder, read the problems and ask two questions.' }], 'tool_use');

  const file = at(STYLE.write);
  const w = await asks(ctx, 'Write', { file_path: file, content: STYLE.content }, { display_name: 'Write', description: path.basename(file) });
  if (w.allowed) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, STYLE.content);
    ctx.result(w.toolId, `File created successfully at: ${file}`, { type: 'create', filePath: file, content: STYLE.content, structuredPatch: [], originalFile: null });
  } else refused(w.toolId);

  const e = await asks(ctx, 'Edit', { file_path: file, old_string: STYLE.old, new_string: STYLE.new, replace_all: false }, { display_name: 'Edit', description: path.basename(file) });
  if (e.allowed && fs.existsSync(file)) {
    const before = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, before.replace(STYLE.old, STYLE.new));
    ctx.result(e.toolId, `The file ${file} has been updated.`, { filePath: file, oldString: STYLE.old, newString: STYLE.new, originalFile: before,
      structuredPatch: [{ oldStart: 2, oldLines: 1, newStart: 2, newLines: 1, lines: [`-${STYLE.old}`, `+${STYLE.new}`] }], userModified: false, replaceAll: false });
  } else refused(e.toolId);

  const b = await asks(ctx, 'Bash', { command: STYLE.command, description: STYLE.description }, { display_name: 'Bash', description: STYLE.description,
    permission_suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: STYLE.rule }], behavior: 'allow', destination: 'localSettings' }] });
  if (b.allowed) ctx.result(b.toolId, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  else refused(b.toolId);

  const d = await asks(ctx, STYLE.tool, {}, { permission_suggestions: [{ type: 'addRules', rules: [{ toolName: STYLE.tool }], behavior: 'allow', destination: 'session' }] });
  if (d.allowed) ctx.result(d.toolId, [{ type: 'text', text: '[]' }], [{ type: 'text', text: '[]' }]);
  else refused(d.toolId);

  const q = await asks(ctx, 'AskUserQuestion', { questions: STYLE.questions }, {});
  const answers = q.allowed && q.answer.updatedInput && q.answer.updatedInput.answers ? q.answer.updatedInput.answers : null;
  if (answers) {
    const content = `User has answered your questions: ${Object.entries(answers).map(([k, v]) => `"${k}"="${v}"`).join(', ')}. You can now continue with the user's answers in mind.`;
    ctx.result(q.toolId, content, { questions: STYLE.questions, answers });
  } else refused(q.toolId);

  ctx.answer([{ type: 'text', text: STYLE.done }], 'end_turn');
  ctx.end(STYLE.done);
}

module.exports = { play, STYLE };
