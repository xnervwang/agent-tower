// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:turn-skills]`, for the window test of the
   line under a turn's last reply that names the skills the turn read (lib/turn-skills-claude.js). The model loads two
   skills with the Skill tool, release-notes then deploy-check, and reads CHANGELOG.md, then replies; with "five" after
   the tag it loads five skills (FIVE) and replies. Each skill's SKILL.md is written first, in .claude/skills of the
   working folder, and after each Skill call's result the program's message that gives the skill's folder follows, as
   Claude Code sends it. */
const fs = require('fs');
const path = require('path');

const TWO = Object.freeze(['release-notes', 'deploy-check']);
const FIVE = Object.freeze(['release-notes', 'deploy-check', 'code-review-writing', 'cr-create-and-publish', 'blind-review']);
const REPLY = 'Release notes written; the deploy check passed.';
const DONE = 'Done.';

/* The SKILL.md of skill `name` in folder `cwd`. */
const skillFile = (cwd, name) => path.join(cwd, '.claude', 'skills', name, 'SKILL.md');

async function play(ctx, words) {
  const five = /\bfive\b/.test(words);
  const call = (name, input) => { const id = ctx.id('toolu'); ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use'); return id; };
  for (const name of five ? FIVE : TWO) {
    const file = skillFile(ctx.cwd, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `---\nname: ${name}\ndescription: The ${name} steps.\n---\n\nFollow the ${name} steps.\n`);
    const id = call('Skill', { skill: name });
    ctx.result(id, `Launching skill: ${name}`, { success: true, commandName: name });
    const message = { role: 'user', content: [{ type: 'text', text: `Base directory for this skill: ${path.dirname(file)}\n\nFollow the ${name} steps.` }] };
    ctx.out({ type: 'user', message, parent_tool_use_id: null, isSynthetic: true, ...ctx.base() });
    ctx.keep({ type: 'user', message, isMeta: true, sourceToolUseID: id });
  }
  if (!five) {
    const log = path.join(ctx.cwd, 'CHANGELOG.md');
    fs.writeFileSync(log, '# Changes\n\n- Totals are right.\n');
    const id = call('Read', { file_path: log });
    ctx.result(id, '     1\t# Changes', { type: 'text', file: { filePath: log, content: '# Changes\n', numLines: 1, startLine: 1, totalLines: 3 } });
  }
  const reply = five ? DONE : REPLY;
  ctx.answer([{ type: 'text', text: reply }], 'end_turn');
  ctx.end(reply);
}

module.exports = { play, TWO, FIVE, REPLY, DONE, skillFile };
