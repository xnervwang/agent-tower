// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96u-codex-cards.js, loaded through FAKE_CODEX_EXTRA. Each turn asks
 * one thing and replies with the JSON of the answer it got, so a check reads exactly what Codex was sent.
 *
 *   turn/start "ask-other"     an input request as Codex sends one by default: a question with options, each with a
 *                              description, and isOther set; and a question with no options
 *   turn/start "run-plain"     a command approval that lists no decisions and proposes no rule
 *   turn/start "run-reason"    the same with a reason
 *   turn/start "run-prefix"    a command approval that proposes a rule for commands starting `npm test`
 *   turn/start "net"           a command approval for a host that is not on the network allowlist, proposing to
 *                              always allow it
 *   turn/start "edit-two"      a file change approval for two files
 *   turn/start "perm-net"      a permissions request for network access, with a reason
 *   turn/start "perm-fs"       a permissions request for network access and folders to read, write, or both
 *   turn/start "perm-none"     a permissions request that asks for nothing
 */
const textOf = (params) => ((params.input || []).find((c) => c.type === 'text') || {}).text || '';

async function run(threadId, turnId, text, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  const reply = (r) => n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: JSON.stringify(r) }, completedAtMs: Date.now() });
  const end = () => n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
  const base = { threadId, turnId, startedAtMs: Date.now() };
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  if (text === 'ask-other') {
    reply(await fake.ask('item/tool/requestUserInput', { ...base, itemId: 'q1', isBlocking: true, autoResolutionMs: null, questions: [
      { id: 'colour', header: 'Colour', question: 'Which colour?', isOther: true, isSecret: false,
        options: [{ label: 'Red', description: 'Warm' }, { label: 'Blue', description: 'Cool' }, { label: 'Green', description: '' }] },
      { id: 'name', header: 'Name', question: 'What should it be called?', isOther: false, isSecret: false, options: null },
    ] }));
  } else if (text === 'run-plain' || text === 'run-reason') {
    reply(await fake.ask('item/commandExecution/requestApproval', { ...base, itemId: 'c1', command: 'make test', cwd: '/w',
      reason: text === 'run-reason' ? 'Run the tests outside the sandbox?' : null }));
  } else if (text === 'run-prefix') {
    reply(await fake.ask('item/commandExecution/requestApproval', { ...base, itemId: 'c2', command: 'npm test -- --watch', cwd: '/w', reason: null,
      proposedExecpolicyAmendment: ['npm', 'test'] }));
  } else if (text === 'net') {
    reply(await fake.ask('item/commandExecution/requestApproval', { ...base, itemId: 'c3', command: 'curl https://example.com', cwd: '/w', reason: 'network',
      networkApprovalContext: { host: 'example.com', protocol: 'https' }, proposedNetworkPolicyAmendments: [{ host: 'example.com', action: 'allow' }] }));
  } else if (text === 'edit-two') {
    const changes = [{ path: '/w/a.txt', kind: { type: 'add' }, diff: 'one\n' }, { path: '/w/b.txt', kind: { type: 'add' }, diff: 'two\n' }];
    n('item/started', { item: { type: 'fileChange', id: 'f1', status: 'inProgress', changes }, startedAtMs: Date.now() });
    reply(await fake.ask('item/fileChange/requestApproval', { ...base, itemId: 'f1', reason: null }));
  } else if (text === 'perm-net') {
    reply(await fake.ask('item/permissions/requestApproval', { ...base, itemId: 'p1', cwd: '/w', reason: 'Fetch the package docs',
      permissions: { network: { enabled: true }, fileSystem: null } }));
  } else if (text === 'perm-fs') {
    const entry = (access, p) => ({ access, path: { type: 'path', path: p } });
    reply(await fake.ask('item/permissions/requestApproval', { ...base, itemId: 'p2', cwd: '/w', reason: null,
      permissions: { network: { enabled: true }, fileSystem: { entries: [entry('read', '/w/docs'), entry('write', '/w/docs'), entry('write', '/w/out'), entry('read', '/w/ref')] } } }));
  } else if (text === 'perm-none') {
    reply(await fake.ask('item/permissions/requestApproval', { ...base, itemId: 'p3', cwd: '/w', reason: null, permissions: { network: null, fileSystem: null } }));
  }
  end();
}

const TEXTS = new Set(['ask-other', 'run-plain', 'run-reason', 'run-prefix', 'net', 'edit-two', 'perm-net', 'perm-fs', 'perm-none']);

function handle(method, params, fake) {
  if (method === 'turn/start' && TEXTS.has(textOf(params))) {
    const turnId = `turn-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => { run(params.threadId, turnId, textOf(params), fake); });
    return true;
  }
  return false;
}

module.exports = { handle };
