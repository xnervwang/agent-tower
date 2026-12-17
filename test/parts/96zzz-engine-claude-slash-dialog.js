// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude Code engine gives the command menu's Slash commands dialog and its /feedback: the skills of
 * get_skills_dialog, as the engine reads them (program-dialogs.js skillsOf), paired with the commands the dialog lists
 * (chat/media/claude-slash-dialog.js); and the feedback field (feedback.js) saying that reports are turned off, by the
 * program for the session or by the organization, with Claude Code's words for it, so that /feedback is listed and says
 * so. The answers are shaped like those of Claude Code 2.1.347, with made-up names.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const D = require(path.join(root, 'src', 'engines', 'claude', 'program-dialogs.js'));
  const fb = require(path.join(root, 'src', 'engines', 'claude', 'feedback.js'));
  const SD = require(path.join(root, 'chat', 'media', 'claude-slash-dialog.js'));

  /* The Slash commands dialog's skills, from get_skills_dialog */
  {
    const skills = D.skillsOf({ skills: [
      { name: 'sample-plugin:tidy', display_name: 'sample-plugin:tidy', description: 'Tidy the folder', source: 'plugin', tokens: 233, state: 'on', locked_by: 'plugin', advertised: true },
      { name: 'release-notes', display_name: 'release-notes', description: 'Write release notes', source: 'project', tokens: 95, state: 'user-invocable-only', advertised: true },
      { name: 'scratch', display_name: 'scratch', description: 'Keep a scratch file', source: 'user', tokens: 8, state: 'off', advertised: false },
    ] });
    const commands = [{ name: 'sample-plugin:tidy', description: '(sample-plugin) Tidy the folder' }, { name: 'release-notes', description: 'Write release notes' }, { name: 'clear', description: 'Start a new session' }];
    const rows = SD.dialogRows(commands, skills, '');
    eq(rows.map((r) => [r.kind, r.kind === 'command' ? r.command.name : r.name, r.skill ? [r.skill.source, r.skill.tokens, r.skill.state, r.skill.lockedBy || ''] : null]), [
      ['command', 'clear', null],
      ['command', 'release-notes', ['project', 95, 'user-invocable-only', '']],
      ['command', 'sample-plugin:tidy', ['plugin', 233, 'on', 'plugin']],
      ['skill', '/scratch', ['user', 8, 'off', '']],
    ], 'each skill command with the skill the engine read for it, and a skill no command stands for (one not listed for Claude) after them by name');
  }

  /* /feedback while reports are turned off */
  {
    const OFF = "Feedback is turned off by your organization's policy or this environment's settings.";
    const off = fb.feedbackOf({ account: { apiProvider: 'bedrock' }, feedback_mode: { kind: 'disabled' } });
    eq([off.offered, off.turnedOff, off.offNotice, 'productDisabled' in off], [false, true, OFF, false], 'a program that refuses reports for the session says so, in Claude Code\'s words');
    const bedrock = { account: { apiProvider: 'bedrock' }, feedback_mode: { kind: 'bundle' } };
    const org = fb.feedbackOf(bedrock, true);
    eq([org.offered, org.turnedOff, org.offNotice, org.productDisabled], [false, true, OFF, true], 'as an organization that refuses feedback does, which Report a problem leaves the menu for');
    const taken = fb.feedbackOf(bedrock);
    eq([taken.offered, 'turnedOff' in taken, 'offNotice' in taken], [true, false, false], 'a report that is taken is not turned off');
    const older = fb.feedbackOf({ account: {} });
    eq([older.offered, 'turnedOff' in older, older.offNotice], [false, false, OFF], 'a program older than feedback_mode says neither, and Report a problem says reports are off');

    const F = fb.createFeedback();
    const c = { programInfo: () => bedrock };
    F.attach(c, { ask: async () => ({ feedback_id: 'never' }) });
    eq(c.feedback().turnedOff, undefined, 'before a turn says otherwise, reports are taken');
    F.note(c, { type: 'system', subtype: 'init', product_feedback_disabled: true, session_id: '00000000-0000-4000-8000-000000000001' });
    eq([c.feedback().offered, c.feedback().turnedOff], [false, true], "a turn's system/init that says the organization refuses feedback turns it off");
    eq(await c.submitFeedback('x'), { error: 'Claude Code does not take reports in this session.' }, 'and no report is sent then');
    F.note(c, { type: 'system', subtype: 'init', product_feedback_disabled: false, session_id: '00000000-0000-4000-8000-000000000001' });
    eq([c.feedback().offered, c.feedback().turnedOff], [true, undefined], 'and on again when a later one says it takes it');
  }
};
