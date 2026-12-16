// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's SendToProject, by which the program's /send-to-project posts a message as the user in a Claude Project
 * (src/engines/claude/cloud.js, chat/media/claude-cloud.js): the engine and the page read its input alike; the request
 * the engine makes of the program's can_use_tool carries the input to the page, which asks the panel's question of it;
 * and an allow says the message was read where it was shown only for such an input, read to its end and unchanged. The
 * requests are shaped like those of Claude Code 2.1.347 run with stream-json; the projects, messages and ids are made
 * up.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const cloud = require(path.join(root, 'src', 'engines', 'claude', 'cloud.js'));
  const page = require(path.join(root, 'chat', 'media', 'claude-cloud.js'));
  const { permissionOf } = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));

  const made = { message_from: 'drafted', proposal: { summary: 'Notes from this session' }, project_name: 'Garden notes', attach_git_remote: true, detected_origin: 'example-org/garden' };
  const there = { message_from: 'typed', proposal: { summary: 'Pick this up' }, project_name: 'Kettle', project_id: 'proj_0a1b2c3d' };
  const inputs = [
    made, there,
    { ...made, attach_git_remote: false },
    { ...made, message_from: 'pasted' },
    { ...made, proposal: { summary: 'x', instructions: 'y' } },
    { ...made, proposal: { summary: '' } },
    { ...made, proposal: null },
    { ...made, project_name: null },
    null, [], 'text',
  ];
  eq(inputs.map((i) => cloud.sendToProjectOf(i)), inputs.map((i) => page.sendToProjectOf(i)), 'the engine and the page read a SendToProject input alike');
  eq(cloud.sendToProjectOf(made), { words: 'Notes from this session', from: 'drafted', projectName: 'Garden notes', creates: true, attachedOrigin: 'example-org/garden' },
    'a project made here takes the folder\'s origin');
  eq(cloud.sendToProjectOf(there), { words: 'Pick this up', from: 'typed', projectName: 'Kettle', creates: false, attachedOrigin: '' }, 'a project that has an id is not made again');

  /* The program's can_use_tool request, as the engine makes it a request of the page's. */
  const req = permissionOf({ subtype: 'can_use_tool', tool_name: 'SendToProject', input: made, tool_use_id: 'toolu_fake_1', display_name: 'SendToProject' });
  eq([req.kind, req.tool, JSON.parse(req.detail)], ['other', 'SendToProject', made], 'the request carries the call\'s whole input to the page');
  const asked = page.projectAsk(req);
  eq(asked && [asked.question, asked.words, asked.originLine.startsWith('This folder’s GitHub origin, example-org/garden, ')],
    ['Create the Claude Project “Garden notes” and send this message?', 'Notes from this session', true], 'the page asks the panel\'s question of the request the engine makes');
  const plain = permissionOf({ subtype: 'can_use_tool', tool_name: 'SendToProject', input: { ...made, proposal: { summary: 'x', extra: 1 } }, tool_use_id: 'toolu_fake_2' });
  eq(page.projectAsk(plain), null, 'an input of another shape is asked about as any call');

  /* What an allow adds. */
  eq(cloud.approvalOf('SendToProject', made, { readToEnd: true }), { approvalSurface: 'host_dialog' }, 'a message read to its end is said to have been read where it was shown');
  eq(cloud.approvalOf('SendToProject', there, { readToEnd: true }), { approvalSurface: 'host_dialog' }, 'a typed message too');
  eq(cloud.approvalOf('SendToProject', made, { readToEnd: false }), {}, 'a message not read to its end is not');
  eq(cloud.approvalOf('SendToProject', made), {}, 'nor one whose answer does not say');
  eq(cloud.approvalOf('SendToProject', made, { readToEnd: true, edited: true }), {}, 'nor one whose input the answer changes');
  eq(cloud.approvalOf('SendToProject', { ...made, message_from: 'pasted' }, { readToEnd: true }), {}, 'nor an input of another shape');
  eq(cloud.approvalOf('Bash', { command: 'ls' }, { readToEnd: true }), {}, 'nor any other call');
};
