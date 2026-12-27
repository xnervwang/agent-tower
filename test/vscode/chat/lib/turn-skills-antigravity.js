// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line naming the skills a turn read on an Antigravity page, for test/vscode/chat/run.js on the stand-in agy
 * (lib/agy.js), in the run's dark theme. Its `skills` turn reads the SKILL.md of release-notes and of deploy-check in
 * ~/.agents/skills, as agy loads a skill, and a.js, then replies: under the reply, after Copy and Bookmark, "Skills:
 * release-notes · deploy-check", each name a link to the SKILL.md agy read (lib/turn-skills.js checkLine). With Focus
 * view off, so that the rows are in sight; the setting, the channel and the tab are put back.
 */
const path = require('path');
const agy = require('./agy');
const { helpers } = require('./window');
const { readLines, checkLine } = require('./turn-skills');

const EDITOR = '#workbench\\.parts\\.editor';
const SKILLS = Object.freeze(['release-notes', 'deploy-check']);
const ASK = `skills ${SKILLS.join(' ')}: Write the release notes and check the deploy.`;
const REPLY = `used ${SKILLS.join(' and ')}`;

/* t: { page, call, check, shot, until, root } */
async function run(t) {
  const { page, call, check, shot, until, root } = t;
  const { setting } = helpers(call);
  const k = agy.kit(t);
  const was = await k.was();
  const focusWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  let id = '';
  try {
    await setting('agentTower.chat.focusView', false);
    await k.channel({ FAKE_AGY_LOG: path.join(root, 'turn-skills-antigravity.jsonl') });
    const o = await k.open();
    id = o.id;
    if (!check(!!o.f, 'turn skills: New Antigravity Conversation opens a page', o.id)) return;
    const f = o.f;
    await k.send(f, ASK);
    const lines = await until(async () => {
      const done = await f.evaluate((w) => document.body.dataset.status === 'idle' && document.getElementById('log').textContent.includes(w), REPLY).catch(() => false);
      const l = done ? await f.evaluate(readLines).catch(() => []) : [];
      return l.length ? l : null;
    }, 30000, 200) || await f.evaluate(readLines).catch(() => []);
    const line = checkLine(check, lines, SKILLS.map((n) => [n, `/.agents/skills/${n}/SKILL.md`]), 'Antigravity');
    check(!!line && line.lines === 1, 'Antigravity: the line has room on one line beside the buttons', line);
    await page.mouse.move(2, 450);
    await shot('turn-skills-antigravity', { on: page, part: EDITOR, features: ['turn-skills-line'],
      expect: `An Antigravity page in a dark theme: your message "${ASK}", the rows "Skill release-notes", "Skill deploy-check" and a read of a.js, agy's reply "${REPLY}", and under it at the right the Copy and Bookmark icons followed by "Skills:" in grey and "release-notes · deploy-check" in the blue of a link, on one line. Not: the names over the icons, cut off, or outside the page.` });
  } finally {
    if (id) await k.close(id);
    await setting('agentTower.chat.focusView', focusWas === undefined ? null : focusWas).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
