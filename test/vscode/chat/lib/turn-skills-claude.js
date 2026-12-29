// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line naming the skills a turn read on a Claude Code page, for test/vscode/chat/run.js on the stand-in claude
 * program with the turns of helper/stand-in-turns/turn-skills.js, in the run's dark theme. A turn loads release-notes
 * and deploy-check with the Skill tool and reads CHANGELOG.md: under its reply, after Copy and Bookmark, "Skills:
 * release-notes · deploy-check", each name a link to the SKILL.md Claude Code loaded (lib/turn-skills.js checkLine), and
 * a click on release-notes opens that file. A turn you begin with the slash command of release-notes, in which the model
 * reads deploy-check's SKILL.md with Read and loads release-notes again and code-review-writing with the Skill tool
 * (slashTurn()): "Skills: release-notes · deploy-check · code-review-writing", the skill you typed first, each a link
 * to its SKILL.md, and a click on release-notes opens the SKILL.md of the skill you typed. Then, with the window
 * narrowed until the log is about 300px wide, a turn that loads five skills: its line goes on onto more lines beside
 * the buttons, each name whole, and the first turn's line stays in sight with that reply's buttons hidden. The
 * window's size, the file's tab and the channel are put back.
 *
 * runFocus(), with Focus view on, which folds the turn's calls into one line: the slash turn's line as above, under
 * its reply. Then /release-notes sent while another turn runs (queuedTurn()): it waits in the queue under the log and,
 * once that turn has ended, is played as a turn of its own, as Claude Code plays such a command, whose line names
 * release-notes alone, its link the SKILL.md the record after the command gives, and the turn that ran while it waited
 * has no line. The conversation runs with its transcript and the stand-in's lifecycle profile
 * (stand-in-profiles/claude-midturn.js), as the program reports a queued message. The setting is put back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');
const { helpers } = require('./window');
const { readLines, checkLine } = require('./turn-skills');
const TURN = require('../helper/stand-in-turns/turn-skills');
const { MID } = require('../helper/stand-in-turns/claude-midturn');

const TAG = '[turn:turn-skills]';
const ASK = 'Write the release notes and check the deploy.';
/* The log's width the narrow window leaves, as narrow as the narrow page the line was laid out for. */
const NARROW = 300;
const suffix = (name) => `/.claude/skills/${name}/SKILL.md`;
const SLASH_ASK = `/${TURN.SLASH[0]} ${TAG} slash`;
/* The turn that runs while the command waits, held at GATE during its second command, and the command sent meanwhile,
   whose turn says QUEUED_REPLY back. */
const GATE = 'turn-skills-queued';
const RUNNING_ASK = `[turn:claude-midturn] gate=${GATE} Check the retries.`;
const QUEUED_REPLY = 'Notes added.';
const QUEUED_ASK = `/${TURN.SLASH[0]} [turn:echo] ${QUEUED_REPLY}`;

/* The open editor tabs of a file whose path ends with `end`, and closing them. */
const fileTabs = (call, end) => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.replace(/\\\\/g, "/").endsWith(arg)).length;`, end);
const closeFile = (call, end) => call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.replace(/\\\\/g, "/").endsWith(arg))); return true;`, end).catch(() => false);

/*
 * Sends the turn you begin with /release-notes in conversation `c` (t3-replies-common.js open()), the skill's SKILL.md
 * written in the working folder first so that the stand-in takes the command as Claude Code does, and checks its
 * line, the `n`th of the log, `what` naming the page in the checks' words; then a click on the name of the skill you
 * typed opens its SKILL.md, whose tab is closed again. The line (readLines), or null.
 */
async function slashTurn(t, c, n, what) {
  const { call, check, until, folder } = t;
  TURN.writeSkill(folder, TURN.SLASH[0]);
  await c.send(SLASH_ASK);
  const ended = await c.ended(TURN.SLASH_REPLY);
  if (!check(!!ended, `${what}: the turn you begin with /${TURN.SLASH[0]} ends`, ended || await c.state())) return null;
  common.drewCleanly(check, ended, what);
  /* The line once it names every skill with its file: the SKILL.md of the one you typed may come after the turn ends. */
  const whole = (l) => l.length >= n && l[n - 1].names.length === TURN.SLASH.length && l[n - 1].names.every((x) => x.path);
  const all = await until(async () => { const l = await c.f.evaluate(readLines).catch(() => []); return whole(l) ? l : null; }, 15000, 200) || await c.f.evaluate(readLines).catch(() => []);
  const line = checkLine(check, all.slice(0, n), TURN.SLASH.map((x) => [x, suffix(x)]), what);
  await c.f.locator('#log .reply-skills').nth(n - 1).locator('a.reply-skill-name').first().click({ timeout: 10000 }).catch(() => {});
  const opened = await until(async () => ((await fileTabs(call, suffix(TURN.SLASH[0]))) > 0 ? true : null), 15000, 200);
  check(!!opened, `${what}: a click on ${TURN.SLASH[0]} opens the SKILL.md of the skill you typed`, await fileTabs(call, suffix(TURN.SLASH[0])));
  await closeFile(call, suffix(TURN.SLASH[0]));
  await c.again();
  return line;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const size = await SP.sizer(page, check);
  await size.back();
  const sized = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
  const c = await common.open(t, 'turn-skills');
  if (!c) { await size.close().catch(() => {}); return; }
  const lines = (n) => until(async () => { const l = await c.f.evaluate(readLines).catch(() => []); return l.length >= n ? l : null; }, 15000, 200).then((l) => l || c.f.evaluate(readLines));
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
    const opened = await until(async () => ((await fileTabs(call, suffix('release-notes'))) > 0 ? true : null), 15000, 200);
    check(!!opened, 'Claude Code: a click on release-notes opens the SKILL.md Claude Code loaded for it', await fileTabs(call, suffix('release-notes')));
    await closeFile(call, suffix('release-notes'));
    await c.again();

    /* A turn you begin with a skill's slash command. */
    const slash = await slashTurn(t, c, 2, 'Claude Code, a skill you typed');
    check(!!slash && slash.lines === 1, 'Claude Code, a skill you typed: the line has room on one line beside the buttons', slash);
    await pointerAway(page, c.f, until);
    await shot('turn-skills-slash', { on: page, part: common.EDITOR, features: ['turn-skills-line'],
      expect: `A Claude Code page in a dark theme: your message "${SLASH_ASK}", then the rows "Read SKILL.md" (or deploy-check's SKILL.md), "Skill release-notes", "Skill code-review-writing" and "Read CHANGELOG.md", the reply "${TURN.SLASH_REPLY}", and under it at the right the Copy and Bookmark icons followed by "Skills:" in grey and "release-notes · deploy-check · code-review-writing" in the blue of a link, on one line, release-notes named once. Not: release-notes twice, a name missing, the names over the icons, cut off, or outside the page.` });

    /* Five skills in a narrow log. */
    const wide = await c.f.evaluate(() => document.getElementById('log').getBoundingClientRect().width);
    await size.to(Math.max(320, Math.round(sized[0] - (wide - NARROW))), sized[1]);
    await c.again();
    await c.send(`${TAG} five`);
    const done = await until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' && (await c.f.evaluate(readLines).catch(() => [])).length >= 3 ? s : null; }, 60000, 300);
    check(!!done, 'the turn that loads five skills ends', done || await c.state().catch(() => null));
    const all = await lines(3);
    const five = checkLine(check, all, TURN.FIVE.map((n) => [n, suffix(n)]), 'Claude Code, five skills in a narrow log');
    const log = await c.f.evaluate(() => document.getElementById('log').getBoundingClientRect().width);
    check(!!five && five.lines >= 2 && log <= NARROW + 80, 'in the narrow log the line goes on onto more lines, beside the buttons, none of its names cut', { lines: five && five.lines, log, five });
    const first = all[0];
    check(all.length === 3 && !!first && first.shown && first.names.map((n) => n.text).join(',') === TURN.TWO.join(','), 'the first turn keeps its line in sight while its reply\'s buttons are hidden', all);
    await pointerAway(page, c.f, until);
    await shot('turn-skills-narrow', { on: page, part: common.EDITOR, features: ['turn-skills-line'],
      expect: `A narrow Claude Code page in a dark theme: the last reply "${TURN.DONE}" and under it the Copy and Bookmark icons with "Skills:" after them and the names release-notes, deploy-check, code-review-writing, cr-create-and-publish and blind-review in link blue, dots between them, going on onto a second or third line that starts under "Skills:", right of the icons; each name whole on its line. Not: a name running past the page's right edge, a name cut in two, names under or over the icons.` });
  } finally {
    await size.back().catch(() => {});
    await size.close().catch(() => {});
    await c.close();
  }
}

/*
 * Sends RUNNING_ASK in conversation `c`, then QUEUED_ASK while that turn waits at its gate, and opens the gate once the
 * command waits in the queue; checks the line of the command's own turn, the `n`th of the log, `what` naming the page
 * in the checks' words, and that a click on its name opens the SKILL.md. The line (readLines), or null.
 */
async function queuedTurn(t, c, gates, n, what) {
  const { call, check, until } = t;
  TURN.writeSkill(t.folder, TURN.SLASH[0]);
  await c.send(RUNNING_ASK);
  const running = await until(async () => { const s = await c.state().catch(() => null); return s && s.status !== 'idle' && s.log.includes('Check the retries.') ? s : null; }, 30000, 200);
  if (!check(!!running, `${what}: the turn before it runs`, await c.state().catch(() => null))) return null;
  await c.f.fill('#input', QUEUED_ASK);
  await c.f.press('#input', 'Enter');
  const queued = await until(() => c.f.evaluate((w) => { const q = document.getElementById('queued'); return q && q.getClientRects().length && q.textContent.includes(w) ? true : null; }, QUEUED_ASK).catch(() => null), 15000, 100);
  check(!!queued, `${what}: /${TURN.SLASH[0]} sent while a turn runs waits in the queue under the log`, await c.state().catch(() => null));
  fs.writeFileSync(path.join(gates, GATE), 'go');
  /* Idle with the command out of the queue, its words in the log twice: as your message and as its turn's reply. */
  const queueText = () => c.f.evaluate(() => { const q = document.getElementById('queued'); return q && q.getClientRects().length ? q.textContent : ''; }).catch(() => '');
  const ended = await until(async () => {
    const s = await c.state().catch(() => null);
    return s && s.status === 'idle' && s.log.split(QUEUED_REPLY).length - 1 >= 2 && !(await queueText()).includes(QUEUED_REPLY) ? s : null;
  }, 60000, 300);
  if (!check(!!ended && ended.log.indexOf(MID.done) >= 0 && ended.log.indexOf(MID.done) < ended.log.lastIndexOf(QUEUED_REPLY),
    `${what}: the turn before ends, then the command is played as a turn of its own`, ended || await c.state())) return null;
  common.drewCleanly(check, ended, what);
  /* The line once its name has its file, which the record after the command gives. */
  const whole = (l) => l.length >= n && l[n - 1].names.length === 1 && !!l[n - 1].names[0].path;
  const all = await until(async () => { const l = await c.f.evaluate(readLines).catch(() => []); return whole(l) ? l : null; }, 15000, 200) || await c.f.evaluate(readLines).catch(() => []);
  const line = checkLine(check, all.slice(0, n), [[TURN.SLASH[0], suffix(TURN.SLASH[0])]], what);
  check(all.length === n, `${what}: the turn that ran while it waited reads no skill and has no line`, all.map((l) => l.text));
  await c.f.locator('#log .reply-skills').nth(n - 1).locator('a.reply-skill-name').first().click({ timeout: 10000 }).catch(() => {});
  const opened = await until(async () => ((await fileTabs(call, suffix(TURN.SLASH[0]))) > 0 ? true : null), 15000, 200);
  check(!!opened, `${what}: a click on ${TURN.SLASH[0]} opens its SKILL.md`, await fileTabs(call, suffix(TURN.SLASH[0])));
  await closeFile(call, suffix(TURN.SLASH[0]));
  await c.again();
  return line;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function runFocus(t) {
  const { page, call, check, shot, until, root } = t;
  const { setting } = helpers(call);
  const focusWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  const gates = path.join(root, 'turn-skills-focus-gates');
  fs.mkdirSync(gates, { recursive: true });
  try { fs.rmSync(path.join(gates, GATE), { force: true }); } catch (_) { /* none */ }
  let c = null;
  try {
    await setting('agentTower.chat.focusView', true);
    c = await common.open(t, 'turn-skills-focus', { CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_STAND_IN_PROFILE: 'claude-midturn', T7_BG_GATES: gates });
    if (!c) return;
    const on = await until(() => c.f.evaluate(() => (document.body.classList.contains('focus-view') ? true : null)).catch(() => null), 15000, 200);
    if (!check(!!on, 'Focus view is on in the Claude Code page', on)) return;
    const line = await slashTurn(t, c, 1, 'Claude Code in Focus view, a skill you typed');
    const folded = await c.f.evaluate(() => [...document.querySelectorAll('#log .focus-line')].filter((x) => x.getClientRects().length > 0).length).catch(() => 0);
    check(folded >= 1, 'Focus view folds the turn\'s calls into a line, the skills\' line under the reply all the same', { folded, line });
    await pointerAway(page, c.f, until);
    await shot('turn-skills-focus', { on: page, part: common.EDITOR, features: ['turn-skills-line'],
      expect: `A Claude Code page in a dark theme with Focus view on: your message "${SLASH_ASK}", one folded line for the turn's calls, the reply "${TURN.SLASH_REPLY}", and under it at the right the Copy and Bookmark icons followed by "Skills:" in grey and "release-notes · deploy-check · code-review-writing" in the blue of a link, on one line. Not: the rows of the calls each in sight, the names line missing, the names over the icons, cut off, or outside the page.` });

    /* A skill's slash command sent while another turn runs. */
    const queued = await queuedTurn(t, c, gates, 2, 'Claude Code in Focus view, a skill you typed while a turn ran');
    check(!!queued && queued.lines === 1, 'Claude Code in Focus view, a skill you typed while a turn ran: the line has room on one line beside the buttons', queued);
    await pointerAway(page, c.f, until);
    await shot('turn-skills-queued', { on: page, part: common.EDITOR, features: ['turn-skills-line'],
      expect: `A Claude Code page in a dark theme with Focus view on: your message "${RUNNING_ASK}", a folded line for its commands and its reply "${MID.done}" with no Skills: line under it; then your message "${QUEUED_ASK}", its reply "${QUEUED_REPLY}", and under that reply at the right the Copy and Bookmark icons followed by "Skills:" in grey and "release-notes" in the blue of a link. Not: the command inside the turn before it, a Skills: line under "${MID.done}", the names line missing under "${QUEUED_REPLY}", or the queue under the log still showing the command.` });
  } finally {
    if (c) await c.close();
    await setting('agentTower.chat.focusView', focusWas === undefined ? null : focusWas).catch(() => {});
  }
}

module.exports = { run, runFocus };
