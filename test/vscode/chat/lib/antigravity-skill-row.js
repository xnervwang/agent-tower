// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The skill a turn loaded on an Antigravity page, for test/vscode/chat/run.js on the stand-in agy (lib/agy.js), whose
 * `skill` turn reads the SKILL.md of release-notes in ~/.agents/skills and replies. agy has no call of its own for a
 * skill: it reads the file. The page draws that read as the skill's row, as a Claude Code page heads a call of its
 * Skill tool: "Skill", then "release-notes", with no file name or folder after it, the name a link to the file as a read's
 * row has one (media/agent-own.js agySkillRow).
 * With Focus view off, so that the row is in sight; the setting, the channel and the tab are put back.
 */
const path = require('path');
const agy = require('./agy');
const { helpers } = require('./window');

const EDITOR = '#workbench\\.parts\\.editor';
const ASK = 'skill release-notes Write the release notes.';

/* The call rows of the log: each one's name, the words after it, and the folder part shown after them, if any. */
function readRows() {
  return [...document.querySelectorAll('#log .tool.tl')].filter((r) => !r.hidden && r.getBoundingClientRect().height > 0).map((r) => {
    const text = (sel) => { const n = r.querySelector(sel); return n && !n.hidden && n.getBoundingClientRect().width > 0 ? n.textContent.replace(/\s+/g, ' ').trim() : ''; };
    return { name: text('.tool-name'), summary: text('.tool-summary'), dir: text('.tool-dir'), state: [...r.classList].find((c) => c.startsWith('state-')) || '' };
  });
}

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
    await k.channel({ FAKE_AGY_LOG: path.join(root, 'antigravity-skill-row.jsonl') });
    const o = await k.open();
    id = o.id;
    if (!check(!!o.f, 'antigravity skill row: New Antigravity Conversation opens a page', o.id)) return;
    const f = o.f;
    await k.send(f, ASK);
    const rows = await until(async () => {
      const r = await f.evaluate(readRows).catch(() => []);
      const replied = await f.evaluate(() => /following release-notes/.test(document.getElementById('log').textContent)).catch(() => false);
      return replied && r.length && r[r.length - 1].state === 'state-done' ? r : null;
    }, 30000, 200);
    const seen = rows || await f.evaluate(readRows).catch(() => []);
    const row = seen[seen.length - 1] || {};
    check(!!rows && row.name === 'Skill' && row.summary === 'release-notes' && !row.dir,
      'antigravity skill row: agy\'s read of the skill\'s SKILL.md is the row "Skill" and the skill\'s name, with no file name or folder after it', seen);
    await page.mouse.move(2, 450);
    await shot('antigravity-skill-row', { on: page, part: EDITOR, features: ['antigravity-skill-row'],
      expect: `An Antigravity page in a dark theme: your message "${ASK}", under it one call row whose name is "Skill" followed by "release-notes" in the colour of a link to the SKILL.md it read, with a dot of a call that ended well; then agy's reply "following release-notes". Not: a row named "read" or "Read SKILL.md", a file name SKILL.md, a folder path after the name, or words cut off or overlapping.` });
  } finally {
    if (id) await k.close(id);
    await setting('agentTower.chat.focusView', focusWas === undefined ? null : focusWas).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
