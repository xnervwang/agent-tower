// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-file-name-tip]`, for the window
   test of the hover of the file a call's row names (lib/claude-file-name-tip.js). With no request to answer, the model
   reads TIPS.read in the conversation's folder, edits it, writes TIPS.made beside it, reads TIPS.top at the folder's
   top and TIPS.outside in the home folder, outside the conversation's folder, then writes Claude's plan file
   (TIPS.plan in the home folder's .claude/plans, where plan mode has the program keep a plan) and edits it. Each
   file it reads is written first. */
const fs = require('fs');
const os = require('os');
const path = require('path');

const TIPS = Object.freeze({
  read: 'tips/notes.txt',
  made: 'tips/new-notes.txt',
  top: 'tips-top.txt',
  outside: 'tips-outside/outside.txt',
  plan: 'tidy-the-notes.md',
  content: 'one\n',
  old: 'one',
  new: 'two',
  planText: '# Tidy the notes\n\n1. Sort them.\n',
  planOld: 'Sort them.',
  planNew: 'Sort them by date.',
  done: 'Read, changed and planned.',
});

/* The turn's files for conversation folder `cwd` and home folder `home`, as absolute paths. */
function filesOf(cwd, home) {
  return {
    read: path.join(cwd, TIPS.read), made: path.join(cwd, TIPS.made), top: path.join(cwd, TIPS.top),
    outside: path.join(home, TIPS.outside), plan: path.join(home, '.claude', 'plans', TIPS.plan),
  };
}

async function play(ctx) {
  const at = filesOf(ctx.cwd, process.env.HOME || os.homedir());
  for (const p of [at.read, at.top, at.outside]) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, TIPS.content); }
  /* Asks for call `name` with `input`, and gives back its id. */
  const call = (name, input) => { const id = ctx.id('toolu'); ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use'); return id; };
  const read = (file) => {
    const id = call('Read', { file_path: file });
    ctx.result(id, `     1\t${TIPS.content}`, { type: 'text', file: { filePath: file, content: TIPS.content, numLines: 1, startLine: 1, totalLines: 1 } });
  };
  const write = (file, content) => {
    const id = call('Write', { file_path: file, content });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    ctx.result(id, `File created successfully at: ${file}`, { type: 'create', filePath: file, content, structuredPatch: [], originalFile: null });
  };
  const edit = (file, from, to) => {
    const id = call('Edit', { file_path: file, old_string: from, new_string: to, replace_all: false });
    const was = fs.readFileSync(file, 'utf8');
    const lines = was.split('\n');
    const at1 = lines.findIndex((l) => l.includes(from));
    fs.writeFileSync(file, was.replace(from, to));
    ctx.result(id, `The file ${file} has been updated successfully.`, { filePath: file, oldString: from, newString: to, originalFile: was,
      structuredPatch: [{ oldStart: at1 + 1, oldLines: 1, newStart: at1 + 1, newLines: 1, lines: [`-${lines[at1]}`, `+${lines[at1].replace(from, to)}`] }], userModified: false, replaceAll: false });
  };
  ctx.answer([{ type: 'text', text: 'I will look at the notes, change them and plan the rest.' }], 'tool_use');
  read(at.read);
  edit(at.read, TIPS.old, TIPS.new);
  write(at.made, TIPS.content);
  read(at.top);
  read(at.outside);
  write(at.plan, TIPS.planText);
  edit(at.plan, TIPS.planOld, TIPS.planNew);
  ctx.answer([{ type: 'text', text: TIPS.done }], 'end_turn');
  ctx.end(TIPS.done);
}

module.exports = { play, TIPS, filesOf };
