// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Made-up Claude Code transcripts of many shapes, for the checks that a conversation's copy (src/engines/claude/fork.js)
 * comes out the same however its transcript is read, with the places a copy is made at in each: the whole conversation,
 * from before a message (Fork session from here: `before` the message, `at` the record above it), from a record alone
 * (`at`), and a rewind, which takes the original's place. lay() writes a shape in a Claude Code folder of its own,
 * with the plan files, backups and folders its records name there.
 *
 *   checkpoints   file-history snapshots and deltas, one naming a backup that is not one; stop hooks; summaries, a
 *                 title, a last-prompt record
 *   split         a reply split into records, a tool result off the chain, progress records, a subagent's sidechain
 *   answers       tool results off the chain that answer parts of a reply: new ones, one already answered, one of a
 *                 sidechain, one of another agent, one to a part of the reply on a sidechain
 *   plans         plan names, plan mode and its tools, a message for the model, a notification and /plan, scheduled
 *                 tasks made, deleted and carried (one carry from elsewhere), the plan file as plan mode and the tools'
 *                 results name it; plans-gone is the same without the plan file
 *   compacted     compaction boundaries with a preserved segment and preserved messages, one left at the end, a
 *                 message joined to the summary by its logical parent alone
 *   branches      two processes after the same place, the last-prompt record naming the newer branch or the older;
 *                 typed, image-only, blank, model-only, interrupted and notification messages
 *   odd-lines     a byte order mark at the start and on a later line, CRLF ends, blank lines, lines that are not
 *                 records, bad UTF-8, a line longer than a read, a record written twice, one with no uuid, a line cut
 *                 short at the end
 *   marks         history suppression, session marks, organizations, a restricted owner, a worktree the records work
 *                 in, request routes, a queued and a voice call's command, a refusal fallback, a command's output
 *   empty, progress-only   nothing a copy can hold
 * Ids, times and words are made up.
 */
const fs = require('fs');
const path = require('path');

const SID = '7c1e5a90-3b2d-4f6a-9e8c-1d2b3a4c5e6f';
const u = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (s) => new Date(Date.parse('2026-12-01T09:00:00.000Z') + s * 1000).toISOString();
const W = '/w/project';

const base = (n, parent, s) => ({ parentUuid: parent ? u(parent) : null, isSidechain: false, userType: 'external', cwd: W, sessionId: SID, version: '2.1.352',
  gitBranch: 'main', entrypoint: 'claude-vscode', uuid: u(n), timestamp: at(s) });
const typed = (n, parent, content, s, more = {}) => ({ ...base(n, parent, s), type: 'user', message: { role: 'user', content }, origin: { kind: 'human' }, ...more });
const said = (n, parent, content, s, more = {}) => ({ ...base(n, parent, s), type: 'assistant', requestId: `req_${n}`,
  message: { model: 'claude-x', id: `msg_${n}`, type: 'message', role: 'assistant', content: typeof content === 'string' ? [{ type: 'text', text: content }] : content,
    stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } }, ...more });
const call = (n, parent, id, name, input, s, msg, more = {}) => said(n, parent, [{ type: 'tool_use', id, name, input }], s,
  { message: { model: 'claude-x', id: msg, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id, name, input }], stop_reason: 'tool_use' }, ...more });
const result = (n, parent, id, text, s, more = {}) => ({ ...base(n, parent, s), type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text }] },
  toolUseResult: { stdout: text }, sourceToolAssistantUUID: u(parent), ...more });
const system = (n, parent, subtype, s, more = {}) => ({ ...base(n, parent, s), type: 'system', subtype, level: 'info', ...more });
const attach = (n, parent, attachment, s, more = {}) => ({ ...base(n, parent, s), type: 'attachment', attachment, ...more });
const leafAt = (n) => ({ type: 'last-prompt', lastPrompt: `up to ${n}`, leafUuid: u(n), sessionId: SID });

/* The places of a copy. */
const whole = { label: 'whole' };
const fork = (n, above) => ({ label: `fork before ${n}`, before: u(n), at: above ? u(above) : '' });
const rewind = (n, above) => ({ label: `rewind before ${n}`, before: u(n), at: above ? u(above) : '', takesPlace: true });
const from = (n) => ({ label: `at ${n}`, at: u(n) });

function checkpoints() {
  const A1 = `${'a'.repeat(16)}@v1`, A2 = `${'a'.repeat(16)}@v2`, C1 = `${'c'.repeat(16)}@v1`;
  const backup = (name, version) => ({ backupFileName: name, version, backupTime: at(0) });
  const snapshot = (n, files) => ({ type: 'file-history-snapshot', messageId: u(n), snapshot: { messageId: u(n), trackedFileBackups: files, timestamp: at(n) }, isSnapshotUpdate: false });
  return {
    name: 'checkpoints',
    backups: { [A1]: 'a-before\n', [A2]: 'a-after\n', [C1]: 'c-before\n' },
    lines: () => [
      { type: 'api-request-route', provider: 'bedrock', credential: 'cloud', sessionId: SID },
      typed(1, 0, 'ONE', 1), snapshot(1, {}),
      said(2, 1, 'one', 2),
      { type: 'file-history-delta', messageId: u(2), snapshotMessageId: u(1), trackingPath: 'a.txt', backup: backup(A1, 1) },
      system(3, 2, 'stop_hook_summary', 3, { hookCount: 1 }),
      typed(4, 3, 'TWO', 4), snapshot(4, { 'a.txt': backup(A2, 2) }),
      said(5, 4, 'two', 5),
      { type: 'file-history-delta', messageId: u(5), snapshotMessageId: u(4), trackingPath: 'b.txt', backup: backup(null, 1) },
      { type: 'file-history-delta', messageId: u(5), snapshotMessageId: u(1), trackingPath: 'c.txt', backup: backup(C1, 1) },
      system(6, 5, 'stop_hook_summary', 6),
      typed(7, 6, 'THREE', 7), snapshot(7, { 'a.txt': backup(A2, 2), 'd.txt': backup('not-a-backup', 1) }),
      said(8, 7, 'three', 8),
      system(9, 8, 'turn_duration', 9, { durationMs: 1000 }),
      { type: 'ai-title', aiTitle: 'Counting things', sessionId: SID },
      { type: 'summary', leafUuid: u(2), summary: 'Up to one' },
      { type: 'summary', leafUuid: u(8), summary: 'Up to three' },
      leafAt(8),
    ],
    places: [whole, fork(4, 3), fork(7, 6), fork(1, 0), rewind(4, 3), rewind(7, 6), from(5), { label: 'before one not there', before: u(99), at: u(5) },
      { label: 'at one not there', at: u(99) }],
  };
}

function split() {
  return {
    name: 'split',
    lines: () => [
      typed(1, 0, 'Read both', 1),
      call(2, 1, 't1', 'Read', { file_path: '/w/project/a' }, 2, 'mX'),
      call(3, 2, 't2', 'Read', { file_path: '/w/project/b' }, 3, 'mX'),
      { ...base(20, 3, 3), type: 'progress', data: { type: 'hook_progress', hookEvent: 'PostToolUse', hookName: 'PostToolUse:Read' }, toolUseID: 't2', parentToolUseID: 't2' },
      result(4, 3, 't2', 'b-text', 4),
      result(5, 2, 't1', 'a-text', 5),
      { ...typed(30, 0, 'A subagent\'s task', 5), isSidechain: true, agentId: 'agent1' },
      { ...said(31, 30, 'The subagent is done', 6), isSidechain: true, agentId: 'agent1' },
      said(6, 4, 'Both read.', 6),
      attach(7, 6, { type: 'todo_reminder', content: [], itemCount: 0 }, 7),
      typed(8, 7, 'Now list them', 8),
      call(9, 8, 't3', 'Bash', { command: 'ls' }, 9, 'mY'),
      said(10, 9, [{ type: 'text', text: 'Listing.' }], 9, { message: { model: 'claude-x', id: 'mY', type: 'message', role: 'assistant', content: [{ type: 'text', text: 'Listing.' }] } }),
      result(11, 10, 't3', 'a\nb', 10, { sourceToolAssistantUUID: u(9) }),
      said(12, 11, 'Two files.', 11),
    ],
    places: [whole, fork(8, 7), rewind(8, 7), from(10), from(4), from(31)],
  };
}

function plans(name, withFile) {
  const slug = { slug: 'calm-river-delta' };
  return {
    name,
    plans: withFile ? { 'calm-river-delta.md': '# The plan\n' } : {},
    lines: (config) => {
      const plan = path.join(config, 'plans', 'calm-river-delta.md');
      return [
        typed(1, 0, 'Plan it', 1, { ...slug, permissionMode: 'plan' }),
        attach(2, 1, { type: 'plan_mode', reminderType: 'full', isSubAgent: false, planFilePath: plan, planExists: true }, 1, slug),
        call(3, 2, 'p1', 'ExitPlanMode', { plan: '# The plan' }, 2, 'mP', slug),
        result(4, 3, 'p1', 'User approved the plan', 3, { ...slug, toolUseResult: { plan: '# The plan', filePath: plan } }),
        attach(5, 4, { type: 'plan_mode_exit', planFilePath: plan, planExists: true }, 3, slug),
        said(6, 5, 'Planned.', 4, slug),
        typed(7, 6, 'Remind me', 5, slug),
        call(8, 7, 'tc1', 'CronCreate', { cron: '0 9 * * *', prompt: 'check' }, 6, 'mC', slug),
        result(9, 8, 'tc1', 'scheduled', 7, { ...slug, toolUseResult: { id: 'cron-1', durable: false } }),
        said(10, 9, 'Scheduled.', 8, slug),
        typed(11, 10, 'Again', 9, slug),
        call(12, 11, 'tc2', 'CronCreate', { cron: '0 10 * * *', prompt: 'again' }, 10, 'mC2', slug),
        result(13, 12, 'tc2', 'scheduled', 11, { ...slug, toolUseResult: { id: 'cron-2' } }),
        attach(14, 13, { type: 'session_cron_carry', tasks: [{ id: 'cron-0', cron: '*/5 * * * *', prompt: 'old' }], ended: ['cron-2', 3] }, 11, slug),
        call(15, 14, 'tc3', 'CronDelete', { id: 'cron-1' }, 12, 'mD', slug),
        result(16, 15, 'tc3', 'deleted', 13, { ...slug, toolUseResult: { success: true } }),
        call(17, 16, 'pe', 'EnterPlanMode', {}, 14, 'mE', slug),
        result(18, 17, 'pe', 'Entered plan mode', 15, slug),
        attach(24, 18, { type: 'plan_mode', reminderType: 'sparse', isSubAgent: false, planFilePath: plan, planExists: false }, 15, slug),
        said(19, 24, 'In plan mode again.', 16, slug),
        typed(25, 19, 'For the model only', 16, { ...slug, isMeta: true, permissionMode: 'default' }),
        typed(26, 25, 'A task finished', 16, { ...slug, origin: { kind: 'task-notification' }, permissionMode: 'default' }),
        attach(27, 26, { type: 'session_cron_carry', tasks: [{ id: 'cron-7', cron: '0 0 * * *', prompt: 'elsewhere' }], ended: [] }, 16, { ...slug, remoteSourced: true }),
        typed(20, 27, 'Write it down', 17, { ...slug, permissionMode: 'default' }),
        call(21, 20, 'w1', 'Write', { file_path: '/w/project/notes.md', content: 'x' }, 18, 'mW', slug),
        result(22, 21, 'w1', 'written', 19, { ...slug, toolUseResult: { type: 'create', filePath: '/w/project/notes.md', content: 'x' } }),
        call(28, 22, 'w2', 'Write', { file_path: plan, content: '# The plan, again' }, 19, 'mW2', slug),
        result(29, 28, 'w2', 'written', 19, { ...slug, toolUseResult: { type: 'update', filePath: plan, content: '# The plan, again' } }),
        said(23, 29, 'Written.', 20, slug),
        typed(30, 23, '<command-name>/plan</command-name>', 21, slug),
        said(31, 30, 'Planning.', 22, slug),
      ];
    },
    places: [whole, fork(7, 6), fork(11, 10), fork(20, 27), fork(30, 23), rewind(11, 10), rewind(20, 27), rewind(30, 23), from(18), from(5), from(3), from(4),
      from(26), from(24)],
  };
}

function answers() {
  return {
    name: 'answers',
    lines: () => [
      typed(1, 0, 'Read them', 1),
      call(2, 1, 't1', 'Read', { n: 1 }, 2, 'mX'),
      call(3, 2, 't2', 'Read', { n: 2 }, 2, 'mX'),
      said(4, 3, [{ type: 'tool_use', id: 't3', name: 'Read', input: { n: 3 } }, { type: 'tool_use', id: 't4', name: 'Read', input: { n: 4 } }], 3,
        { message: { model: 'claude-x', id: 'mX', type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: 't3', name: 'Read', input: { n: 3 } },
          { type: 'tool_use', id: 't4', name: 'Read', input: { n: 4 } }] } }),
      { ...base(20, 4, 3), type: 'progress', data: { type: 'hook_progress', hookEvent: 'PostToolUse' }, toolUseID: 't3', parentToolUseID: 't3' },
      result(5, 20, 't3', 'c', 4, { sourceToolAssistantUUID: u(4) }),
      result(6, 20, 't2', 'b', 5, { sourceToolAssistantUUID: u(3) }),
      result(7, 20, 't3', 'c again', 5, { sourceToolAssistantUUID: u(4) }),
      result(8, 2, 't1', 'a', 5),
      { ...result(11, 20, 't4', 'from a sidechain', 6, { sourceToolAssistantUUID: u(4) }), isSidechain: true },
      { ...result(12, 20, 't4', 'from another agent', 6, { sourceToolAssistantUUID: u(4) }), agentId: 'agent2' },
      { ...said(15, 4, 'A part of the reply on a sidechain', 3, { message: { model: 'claude-x', id: 'mX', type: 'message', role: 'assistant', content: [{ type: 'text', text: 'aside' }] } }),
        isSidechain: true },
      { ...result(16, 20, 't4', 'to that part', 6, { sourceToolAssistantUUID: u(15) }), isSidechain: true },
      said(9, 5, 'Read all.', 7),
      typed(13, 9, 'And?', 8),
      said(14, 13, 'Done.', 9),
    ],
    places: [whole, fork(13, 9), rewind(13, 9), from(9), from(5)],
  };
}

function compacted() {
  const summary = (n, parent, text, s) => ({ ...typed(n, parent, text, s), isCompactSummary: true, isVisibleInTranscriptOnly: true, origin: undefined });
  return {
    name: 'compacted',
    lines: () => [
      typed(1, 0, 'ONE', 1), said(2, 1, 'one', 2), typed(3, 2, 'TWO', 3), said(4, 3, 'two', 4),
      system(10, 0, 'compact_boundary', 5, { logicalParentUuid: u(4), content: 'Conversation compacted',
        compactMetadata: { trigger: 'auto', preTokens: 12345, preservedSegment: { headUuid: u(3), anchorUuid: u(11), tailUuid: u(4) } } }),
      summary(11, 10, 'This session is being continued from a previous conversation.', 5),
      typed(12, 11, 'THREE', 6), said(13, 12, 'three', 7),
      system(14, 0, 'compact_boundary', 8, { logicalParentUuid: u(13), content: 'Conversation compacted',
        compactMetadata: { trigger: 'manual', preTokens: 999, preservedMessages: { anchorUuid: u(15), uuids: [u(12), u(13)], allUuids: [u(12), u(13)] }, runningTurnSends: [u(12)] } }),
      summary(15, 14, 'Summary two.', 8),
      typed(16, 0, 'FOUR', 9, { logicalParentUuid: u(15) }), said(17, 16, 'four', 10),
      system(18, 17, 'compact_boundary', 11, { content: 'Conversation compacted', compactMetadata: { trigger: 'auto', preTokens: 5 } }),
    ],
    places: [whole, fork(12, 11), fork(16, 15), fork(3, 2), rewind(16, 15), rewind(12, 11), from(13), from(4), from(18)],
  };
}

function branches(name, leaf) {
  return {
    name,
    lines: () => [
      typed(1, 0, 'First question', 1), said(2, 1, 'First answer', 2),
      typed(3, 2, 'Asked in the panel', 3), typed(4, 2, 'Asked in Agent Tower', 4),
      said(5, 3, 'Answer in the panel', 5), leafAt(5), said(6, 4, 'Answer in Agent Tower', 9), leafAt(6),
      typed(7, 6, '   ', 10),
      typed(8, 7, [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } }], 11),
      said(9, 8, 'An image.', 12),
      typed(10, 9, 'For the model only', 13, { isMeta: true }),
      typed(11, 10, '[Request interrupted by user]', 14),
      typed(12, 11, '<task-notification>done</task-notification>', 15, { origin: { kind: 'task-notification' } }),
      said(13, 12, 'Noted.', 16),
      leafAt(leaf),
    ],
    places: [whole, fork(4, 2), fork(3, 2), rewind(8, 7), from(5)],
  };
}

function oddLines() {
  const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
  /* The line of `rec` with the bytes `bad` where its text has `@@`. */
  const withBytes = (rec, bad) => { const [a, b] = JSON.stringify(rec).split('@@'); return Buffer.concat([Buffer.from(a), Buffer.from(bad), Buffer.from(b)]); };
  return {
    name: 'odd-lines',
    end: '',
    lines: () => [
      Buffer.concat([BOM, Buffer.from(JSON.stringify(typed(1, 0, 'ONE', 1)))]),
      '', '   ',
      `${JSON.stringify(said(2, 1, 'one', 2))}\r`,
      '[1,2,3]', '42', '"just a string"', 'null', '{not a record',
      { type: 'queue-operation', operation: 'enqueue', content: 'later', sessionId: SID, timestamp: at(2) },
      withBytes(typed(3, 2, 'TW@@O', 3), [0xe2, 0x82]),
      Buffer.from([0xe2, 0x82]),
      Buffer.concat([BOM, Buffer.from(JSON.stringify(said(4, 3, 'two', 4)))]),
      { type: 'user', message: { role: 'user', content: 'a record with no uuid' }, timestamp: at(4) },
      typed(5, 4, 'THREE', 5),
      said(6, 5, 'three, written first', 6),
      said(6, 5, 'three', 6),
      call(7, 6, 'big', 'Read', { file_path: '/w/project/big.txt' }, 7, 'mBig'),
      result(8, 7, 'big', `${'x'.repeat(5 << 20)}\u00e9`, 8),
      withBytes(said(9, 8, 'read it @@', 9), [0xf0, 0x9f, 0x98]),
      { type: 'custom-title', customTitle: 'Odd', sessionId: SID },
      `{"type":"user","uuid":"${u(10)}","parentUuid":"${u(9)}","message":{"role":"user","content":"cut sh`,
    ],
    places: [whole, fork(5, 4), rewind(5, 4), from(8), fork(3, 2)],
  };
}

function marks() {
  return {
    name: 'marks',
    dirs: ['repo/.claude/worktrees/wt1'],
    lines: (config) => {
      const wt = path.join(config, 'repo', '.claude', 'worktrees', 'wt1');
      const at1 = { cwd: wt };
      return [
        { type: 'history-suppression', sessionId: SID, cause: 'user', ts: at(0) },
        { type: 'curious-sprout', sessionId: SID, began: at(5), account: 'acct-1', organization: 'org-1' },
        { type: 'curious-sprout', sessionId: SID, began: at(1), account: 'acct-1', organization: 'org-1' },
        { type: 'hybrid-organization', sessionId: SID, organizationUuid: 'A1B2C3D4-0000-4000-8000-000000000001' },
        { type: 'hybrid-organization', sessionId: SID, organizationUuid: 'not-an-id' },
        { type: 'session-owner', sessionId: SID, accountUuid: 'acc-1', organizationUuid: 'org-1', restricted: ['Bash', 7], via: 'login', workspaceId: 'wrkspc_1', profileAccountUuid: 'p-1' },
        { type: 'api-request-route', provider: 'anthropic', credential: 'oauth', sessionId: SID },
        { type: 'api-request-route', provider: 'bedrock', credential: 'cloud', sessionId: SID },
        { type: 'api-request-route', provider: 'anthropic', credential: 'oauth', sessionId: SID },
        { type: 'worktree-state', sessionId: SID, worktreeSession: { originalCwd: W, worktreePath: wt, worktreeName: 'wt1', worktreeBranch: 'wt1', sessionId: SID } },
        typed(1, 0, 'ONE', 1, at1),
        said(2, 1, 'one', 2, { ...at1, requestSessionId: 'another-session' }),
        typed(3, 2, 'TWO', 3, at1),
        attach(4, 3, { type: 'queued_command', prompt: 'also this', source_uuid: u(5), commandMode: 'prompt' }, 3, at1),
        said(6, 4, 'two', 4, at1),
        system(7, 6, 'voice_call_talk', 5, { ...at1, fold: { command: { prompt: 'spoken', source_uuid: u(5) } } }),
        system(8, 7, 'model_refusal_fallback', 6, { ...at1, retracted_message_uuids: [u(6)] }),
        said(9, 8, 'again', 7, { ...at1, forkedFrom: { sessionId: 'an-older-session', messageUuid: u(99) } }),
        system(10, 9, 'local_command', 8, { ...at1, content: '<local-command-stdout>Renamed</local-command-stdout>' }),
        system(11, 10, 'local_command', 9, { ...at1, content: '<local-command-stdout>\u001b[2m\u001b[22m</local-command-stdout>' }),
        { type: 'summary', leafUuid: u(10), summary: 'Renamed it' },
      ];
    },
    places: [whole, fork(3, 2), rewind(3, 2), from(9), from(7), { label: 'at the message queued', at: u(5) }],
  };
}

const SHAPES = [checkpoints(), split(), answers(), plans('plans', true), plans('plans-gone', false), compacted(), branches('branches-newer', 13), branches('branches-older', 5),
  oddLines(), marks(),
  { name: 'empty', lines: () => [{ type: 'ai-title', aiTitle: 'Nothing', sessionId: SID }], places: [whole] },
  { name: 'progress-only', lines: () => [{ ...base(1, 0, 1), type: 'progress', data: { type: 'hook_progress' } }], places: [whole, from(1)] }];

/* The bytes of a line of a shape: a record, as JSON; a string or Buffer, as it is. */
const bytesOf = (l) => (Buffer.isBuffer(l) ? l : Buffer.from(typeof l === 'string' ? l : JSON.stringify(l)));

/* Writes `shape` in Claude Code folder `config` and gives the path of its transcript. */
function lay(config, shape) {
  const proj = path.join(config, 'projects', 'p');
  fs.mkdirSync(proj, { recursive: true });
  const own = path.join(config, 'file-history', SID);
  fs.mkdirSync(own, { recursive: true });
  for (const [name, text] of Object.entries(shape.backups || {})) fs.writeFileSync(path.join(own, name), text);
  fs.mkdirSync(path.join(config, 'plans'), { recursive: true });
  for (const [name, text] of Object.entries(shape.plans || {})) fs.writeFileSync(path.join(config, 'plans', name), text);
  for (const d of shape.dirs || []) fs.mkdirSync(path.join(config, d), { recursive: true });
  const parts = [];
  shape.lines(config).forEach((l, i) => { if (i) parts.push(Buffer.from('\n')); parts.push(bytesOf(l)); });
  parts.push(Buffer.from(shape.end === undefined ? '\n' : shape.end));
  const file = path.join(proj, `${SID}.jsonl`);
  fs.writeFileSync(file, Buffer.concat(parts));
  return file;
}

module.exports = { SHAPES, SID, lay, u, at };
