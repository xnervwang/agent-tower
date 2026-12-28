// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line naming the skills a turn read on a Claude Code page, for test/vscode/chat/run.js on the stand-in claude
 * program with the turns of helper/stand-in-turns/turn-skills.js, in the run's dark theme. A turn loads release-notes
 * and deploy-check with the Skill tool and reads CHANGELOG.md: under its reply, after Copy and Bookmark, "Skills:
 * release-notes · deploy-check", each name a link to the SKILL.md Claude Code loaded (lib/turn-skills.js checkLine), and
 * a click on release-notes opens that file. Then, with the window narrowed until the log is about 300px wide, a turn
 * that loads five skills: its line goes on onto more lines beside the buttons, each name whole, and the first turn's line
 * stays in sight with that reply's buttons hidden. The window's size, the file's tab and the channel are put back.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');
const { readLines, checkLine } = require('./turn-skills');
const TURN = require('../helper/stand-in-turns/turn-skills');

const TAG = '[turn:turn-skills]';
const ASK = 'Write the release notes and check the deploy.';
/* The log's width the narrow window leaves, as narrow as the narrow page the line was laid out for. */
const NARROW = 300;
const suffix = (name) => `/.claude/skills/${name}/SKILL.md`;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const size = await SP.sizer(page, check);
  await size.back();
  const sized = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
  const c = await common.open(t, 'turn-skills');
  if (!c) { await size.close().catch(() => {}); return; }
  const lines = (n) => until(async () => { const l = await c.f.evaluate(readLines).catch(() => []); return l.length >= n ? l : null; }, 15000, 200).then((l) => l || c.f.evaluate(readLines));
  const fileTabs = (end) => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.replace(/\\\\/g, "/").endsWith(arg)).length;`, end);
  const closeFile = (end) => call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.replace(/\\\\/g, "/").endsWith(arg))); return true;`, end).catch(() => false);
  try {
    await c.send(`${TAG} ${ASK}`);
    const ended = await c.ended(TURN.REPLY);
    if (!check(!!ended, 'the turn that loads two skills and reads a file ends', ended || await c.state())) return;
    common.drewCleanly(check, ended, 'the turn that loads two skills');
    const two = checkLine(check, await lines(1), TURN.TWO.map((n) => [n, suffix(n)]), 'Claude Code');
    check(!!two && two.lines === 1, 'Claude Code: the line has room on one line beside the buttons', two);
    await pointerAway(page, c.f, until);
    await shot('turn-skills-claude', { on: page, part: common.EDITOR, features: ['turn-skills-line'],
      expect: `A Claude Code page in a dark theme: your message "${ASK}", then the rows "Skill release-notes", "Skill deploy-check" and "Read CHANGELOG.md", the reply "${TURN.REPLY}", and under it at the right the Copy and Bookmark icons followed by "Skills:" in grey and "release-notes · deploy-check" in the blue of a link, on one line. Not: the names over the icons, cut off, outside the page, or the line on the left away from the icons.` });

    /* A click on the first name opens its SKILL.md. */
    await c.f.click('#log .reply-skills a.reply-skill-name', { timeout: 10000 }).catch(() => {});
    const opened = await until(async () => ((await fileTabs(suffix('release-notes'))) > 0 ? true : null), 15000, 200);
    check(!!opened, 'Claude Code: a click on release-notes opens the SKILL.md Claude Code loaded for it', await fileTabs(suffix('release-notes')));
    await closeFile(suffix('release-notes'));
    await c.again();

    /* Five skills in a narrow log. */
    const wide = await c.f.evaluate(() => document.getElementById('log').getBoundingClientRect().width);
    await size.to(Math.max(320, Math.round(sized[0] - (wide - NARROW))), sized[1]);
    await c.again();
    await c.send(`${TAG} five`);
    const done = await until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' && (await c.f.evaluate(readLines).catch(() => [])).length >= 2 ? s : null; }, 60000, 300);
    check(!!done, 'the turn that loads five skills ends', done || await c.state().catch(() => null));
    const all = await lines(2);
    const five = checkLine(check, all, TURN.FIVE.map((n) => [n, suffix(n)]), 'Claude Code, five skills in a narrow log');
    const log = await c.f.evaluate(() => document.getElementById('log').getBoundingClientRect().width);
    check(!!five && five.lines >= 2 && log <= NARROW + 80, 'in the narrow log the line goes on onto more lines, beside the buttons, none of its names cut', { lines: five && five.lines, log, five });
    const first = all[0];
    check(all.length === 2 && !!first && first.shown && first.names.map((n) => n.text).join(',') === TURN.TWO.join(','), 'the first turn keeps its line in sight while its reply\'s buttons are hidden', all);
    await pointerAway(page, c.f, until);
    await shot('turn-skills-narrow', { on: page, part: common.EDITOR, features: ['turn-skills-line'],
      expect: `A narrow Claude Code page in a dark theme: the last reply "${TURN.DONE}" and under it the Copy and Bookmark icons with "Skills:" after them and the names release-notes, deploy-check, code-review-writing, cr-create-and-publish and blind-review in link blue, dots between them, going on onto a second or third line that starts under "Skills:", right of the icons; each name whole on its line. Not: a name running past the page's right edge, a name cut in two, names under or over the icons.` });
  } finally {
    await size.back().catch(() => {});
    await size.close().catch(() => {});
    await c.close();
  }
}

module.exports = { run };
