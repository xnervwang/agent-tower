// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation's replay (src/engines/claude/history.js) gives as it ran: the file open in the editor
 * or the lines selected in it, which a message carried as the editor's block, as the message's first attachments; and
 * whether a WebFetch call got the page. From a transcript of the check's own, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { historyOf } = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const ID = (n) => `00000000-4444-4444-8444-${String(n).padStart(12, '0')}`;
  const file = path.join(tmp('replay-marks'), `${ID(1)}.jsonl`);
  let at = Date.parse('2026-12-14T10:00:00.000Z');
  const rec = (o) => `${JSON.stringify({ isSidechain: false, cwd: '/w', sessionId: ID(1), timestamp: new Date(at += 1000).toISOString(), ...o })}\n`;
  const said = (uuid, parent, content) => rec({ type: 'assistant', uuid, parentUuid: parent, message: { id: `msg_${uuid.slice(-4)}`, role: 'assistant', model: 'claude-fake-1', content, stop_reason: 'end_turn' } });
  const opened = '<ide_opened_file>The user opened the file /w/src/cli.py in the IDE. This may or may not be related to the current task.</ide_opened_file>';
  const selected = '<ide_selection>The user selected the lines 3 to 5 from /w/README.md:\nline three\n\nThis may or may not be related to the current task.</ide_selection>';
  const fetch = (uuid, parent, toolId, url) => said(uuid, parent, [{ type: 'tool_use', id: toolId, name: 'WebFetch', input: { url, prompt: 'Read it' } }]);
  const result = (uuid, parent, toolId, text, toolUseResult) => rec({ type: 'user', uuid, parentUuid: parent, toolUseResult,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: text }] } });
  fs.writeFileSync(file,
    rec({ type: 'user', uuid: ID(11), parentUuid: null, origin: { kind: 'human' }, message: { role: 'user', content: [{ type: 'text', text: opened }, { type: 'text', text: 'What does it do?' }] } })
    + said(ID(12), ID(11), [{ type: 'text', text: 'It parses arguments.' }])
    + rec({ type: 'user', uuid: ID(13), parentUuid: ID(12), origin: { kind: 'human' }, message: { role: 'user', content: [{ type: 'text', text: selected }, { type: 'text', text: 'And these lines?' }] } })
    + fetch(ID(14), ID(13), 'toolu_fake_f1', 'https://example.com/')
    + result(ID(15), ID(14), 'toolu_fake_f1', 'Example Domain. This domain is for use in examples.', { code: 200, codeText: 'OK', url: 'https://example.com/' })
    + fetch(ID(16), ID(15), 'toolu_fake_f2', 'https://example.com/missing')
    + result(ID(17), ID(16), 'toolu_fake_f2', 'The server returned HTTP 404.', { code: 404, codeText: 'Not Found', url: 'https://example.com/missing' })
    + said(ID(18), ID(17), [{ type: 'text', text: 'Done.' }]));
  const evs = await historyOf(file);
  const users = evs.filter((e) => e.type === 'userMessage');
  eq(users.map((u) => [u.text, u.attachments]), [
    ['What does it do?', [{ kind: 'file', name: 'cli.py', path: '/w/src/cli.py', opened: true }]],
    ['And these lines?', [{ kind: 'selection', name: 'README.md', path: '/w/README.md', startLine: 3, endLine: 5, opened: true,
      text: 'The user selected the lines 3 to 5 from /w/README.md:\nline three\n\nThis may or may not be related to the current task.' }]],
  ], 'a replayed message gives the file open in the editor, or the lines selected in it with the text inside their block\'s <ide_selection> tags, as its first attachment, not as part of its words');
  eq(evs.filter((e) => e.type === 'toolResult').map((e) => [e.id, e.fetched]), [['toolu_fake_f1', true], ['toolu_fake_f2', false]],
    'a replayed WebFetch result says whether it got the page, by the HTTP status the transcript keeps');
};
