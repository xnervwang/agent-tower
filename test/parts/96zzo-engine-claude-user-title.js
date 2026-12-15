// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A title the user gave a Claude Code conversation in Agent Tower is never replaced by the one Claude Code generates
 * (src/engines/claude/sessions.js userTitleOf): with no rename in the part of the transcript the engine reads, the
 * record beside the plan that says the user set the title names the conversation, in its list row (summarize) and in
 * the conversation's own title (history.js historyOf). A rename in the transcript still comes first, and a title the
 * extension recorded does not count.
 */
const fs = require('fs');
const path = require('path');

const ID = '7c000000-0000-4000-8000-0000000000b7';

module.exports = async ({ eq, tmp, root }) => {
  const sessions = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const history = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const config = tmp('user-title-config');
  const project = path.join(config, 'projects', '-w');
  fs.mkdirSync(project, { recursive: true });
  const file = path.join(project, `${ID}.jsonl`);
  const at = (s) => `2026-12-15T00:00:0${s}.000Z`;
  const lines = [
    { type: 'user', message: { role: 'user', content: 'Write the release notes' }, timestamp: at(1), cwd: '/w', sessionId: ID, uuid: 'u1', parentUuid: null },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] }, timestamp: at(2), cwd: '/w', sessionId: ID, uuid: 'a1', parentUuid: 'u1' },
    { type: 'ai-title', aiTitle: 'Release notes draft', sessionId: ID },
  ];
  const write = (extra = []) => fs.writeFileSync(file, [...lines, ...extra].map((l) => JSON.stringify(l)).join('\n') + '\n');
  const plans = sessions.planDirOf(config);
  fs.mkdirSync(plans, { recursive: true });
  const record = (r) => { if (r) fs.writeFileSync(path.join(plans, `${ID}.title.json`), JSON.stringify(r)); else fs.rmSync(path.join(plans, `${ID}.title.json`), { force: true }); };
  const titled = async () => {
    const row = sessions.summarize(file);
    const events = await history.historyOf(file);
    const t = events.find((e) => e && e.type === 'title');
    return [row && row.title, row && row.titleFrom, t ? t.title : ''];
  };

  write();
  record(null);
  eq(await titled(), ['Release notes draft', 'ai', 'Release notes draft'], 'with no rename and no record, the title Claude Code gave names the conversation');

  record({ format: 1, title: 'Notes for 1.4', by: 'user', at: 1, steward: '' });
  eq(await titled(), ['Notes for 1.4', 'custom', 'Notes for 1.4'],
    'the title the user gave in Agent Tower names it in the list and in the conversation, though Claude Code wrote its own after it');
  eq(sessions.userTitleOf(file), 'Notes for 1.4', 'read from the record beside the plan');

  record({ format: 1, title: 'Notes for 1.4', by: 'extension', at: 1, steward: '' });
  eq((await titled())[1], 'ai', 'a title the extension recorded is not the user\'s, and Claude Code\'s own stays');

  record({ format: 1, title: 'Notes for 1.4', by: 'user', at: 1, steward: '' });
  write([{ type: 'custom-title', customTitle: 'Renamed in a terminal', sessionId: ID }, { type: 'ai-title', aiTitle: 'Later generated name', sessionId: ID }]);
  eq(await titled(), ['Renamed in a terminal', 'custom', 'Renamed in a terminal'], 'a rename in the transcript comes first, and no generated title after it replaces it');

  record({ format: 'x', title: 'Odd', by: 'user' });
  write();
  eq([sessions.userTitleOf(file), sessions.userTitleOf(path.join(project, 'not-a-session.jsonl'))], ['', ''], 'a record that is not one, or a file that is not a session, gives none');
};
