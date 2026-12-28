// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line naming the skills a turn read on an OpenCode page, for test/vscode/chat/run.js on the run's fake backend
 * (lib/opencode-turns.js), in the run's dark theme. A turn calls OpenCode's skill tool for release-notes and for
 * deploy-check, each result naming the skill and its SKILL.md as the engine reads them from OpenCode's (src/opencode/
 * mapper.js skillOf), and reads CHANGELOG.md: under the reply, after Copy and Bookmark, "Skills: release-notes ·
 * deploy-check", each name a link to its SKILL.md (lib/turn-skills.js checkLine). The tab is closed after.
 */
const oc = require('./opencode-turns');
const { pointerAway } = require('./pointer-away');
const { readLines, checkLine } = require('./turn-skills');

const ASK = 'Write the release notes and check the deploy.';
const REPLY = 'Release notes written; the deploy check passed.';
const FOLDER = '/work/app/.opencode/skills';
const SKILLS = Object.freeze(['release-notes', 'deploy-check']);

/* t: { page, call, check, shot, until } */
async function run(t) {
  const { page, check, shot, until } = t;
  const c = await oc.open(t);
  if (!c) return;
  try {
    const steps = [{ type: 'text', delta: 'I will load the skills first.', replyId: 'msg_ts_a' }];
    SKILLS.forEach((name, i) => {
      steps.push({ type: 'toolCall', id: `ts-${i}`, name: 'skill', input: { name }, replyId: 'msg_ts_a' },
        { type: 'toolResult', id: `ts-${i}`, content: `<skill_content name="${name}">\n# Skill: ${name}\n</skill_content>`, isError: false,
          display: { title: `Loaded skill: ${name}`, kind: 'other', skill: { name, file: `${FOLDER}/${name}/SKILL.md` } } });
    });
    steps.push({ type: 'toolCall', id: 'ts-read', name: 'read', input: { filePath: '/work/app/CHANGELOG.md' }, replyId: 'msg_ts_b' },
      { type: 'toolResult', id: 'ts-read', content: '<file>\n00001| # Changes\n</file>', isError: false });
    await c.play(steps, REPLY, ASK);
    const ended = await c.ended(REPLY);
    if (!check(!!ended, 'the OpenCode turn that loads two skills and reads a file ends', ended || await c.state())) return;
    oc.drewCleanly(check, ended, 'the OpenCode turn that loads two skills');
    const lines = await until(async () => { const l = await c.f.evaluate(readLines).catch(() => []); return l.length ? l : null; }, 10000, 200) || await c.f.evaluate(readLines);
    const line = checkLine(check, lines, SKILLS.map((n) => [n, `${FOLDER}/${n}/SKILL.md`]), 'OpenCode');
    check(!!line && line.lines === 1, 'OpenCode: the line has room on one line beside the buttons', line);
    await pointerAway(page, c.f, until);
    await shot('turn-skills-opencode', { on: page, part: oc.EDITOR, features: ['turn-skills-line'],
      expect: `An OpenCode page in a dark theme: your message, the rows "skill release-notes", "skill deploy-check" and a read of CHANGELOG.md, the reply "${REPLY}", and under it at the right the Copy and Bookmark icons followed by "Skills:" in grey and "release-notes · deploy-check" in the blue of a link, on one line. Not: the names over the icons, cut off, or outside the page.` });
  } finally {
    await c.close();
  }
}

module.exports = { run };
