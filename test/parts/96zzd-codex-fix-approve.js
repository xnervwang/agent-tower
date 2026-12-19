// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Codex engine gives the page for approvals, questions and automatic review, held against what Codex's own
 * panel does with the same requests, against the stand-in app-server with test/fake-codex/fix-approve.js (and
 * test/fake-codex/approvals.js for approving a denied action):
 *
 *   a network approval offers Allow once, Allow this conversation, the first rule that allows a host as Always allow,
 *   Deny and Deny and stop the turn, whatever Codex lists, and gives the address to link when it is a web one;
 *   a command approval offers no Allow this conversation, and no Allow similar commands for a prefix that runs over
 *   lines; a permissions request names its paths; an MCP connector's tool approval carries its risk, its question in
 *   Codex's panel's words with the tool to set in bold, and its parameters one by one; an approval that names no tool
 *   and a page to open wait as Codex's panel says they do; a question says which request it came from, and a blocking
 *   one dismissed stops the turn; a review's row gives its parts apart in Codex's panel's words; twelve denials keep
 *   the latest ten, and approving one records it without a row; a turn Codex stops for biology is said so; a held
 *   reply's words; the suggestion of Approve for me for a ChatGPT sign-in; and a turn's end carries its reviews,
 *   memory citations and skills.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extras = [path.join(root, 'test', 'fake-codex', 'fix-approve.js'), path.join(root, 'test', 'fake-codex', 'approvals.js')].join(path.delimiter);
  const { createEngine } = require(path.join(dir, 'index.js'));
  const a = require(path.join(dir, 'approvals.js'));
  const n = require(path.join(dir, 'native.js'));
  const logDir = tmp('codex-fix-approve-log');
  const log = path.join(logDir, 'requests.jsonl');
  const sent = (method) => (fs.existsSync(log) ? readJsonLines(log) : []).filter((r) => r.method === method).map((r) => r.params);
  const channel = (env = {}) => ({ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extras, FAKE_CODEX_LOG: log, ...env } });
  const until = async (fn, tries = 500) => { for (let i = 0; i < tries && !fn(); i++) await wait(10); return fn(); };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const answerOf = (evs) => { const t = evs.filter((e) => e.type === 'text').map((e) => e.delta).join(''); try { return JSON.parse(t); } catch (_) { return t; } };
  const ask = async (conv, text, type = 'permission') => {
    const evs = watch(conv);
    const end = conv.send(text);
    await until(() => evs.some((e) => e.type === type) || evs.some((e) => e.type === 'turnEnd'));
    return { evs, end, ev: evs.find((e) => e.type === type) };
  };

  const engine = createEngine({ channels: () => [channel()], env: process.env });
  try {
    const conv = await engine.createSession('/w');

    await section('a network approval', async () => {
      let { evs, end, ev } = await ask(conv, 'net-rules');
      const choices = (ev.request.choices || []).map((c) => [c.id, c.label, c.description || '']);
      eq(choices, [['accept', 'Allow once', ''], ['acceptForSession', 'Allow this conversation', ''], ['applyNetworkPolicyAmendment:allow:example.com', 'Always allow', ''],
        ['decline', 'Deny', ''], ['cancel', 'Deny and stop the turn', '']],
      'a network approval gives the first rule that allows a host as Always allow, without a description, no Always deny, and not the answers Codex lists, as Codex\'s panel does');
      eq(ev.request.destinationUrl, 'https://example.com', 'and the web address it asks to connect to, for the page to link');
      conv.respondPermission(ev.requestId, 'applyNetworkPolicyAmendment:allow:example.com');
      await end;
      eq(answerOf(evs).decision, { applyNetworkPolicyAmendment: { network_policy_amendment: { host: 'example.com', action: 'allow' } } }, 'Always allow sends Codex that rule');
      ({ evs, end, ev } = await ask(conv, 'net-socks'));
      eq([ev.request.destinationUrl, ev.request.title], [undefined, 'Allow Codex to connect to proxy.example?'], 'a host reached otherwise than over the web has no address to link');
      conv.respondPermission(ev.requestId, 'decline');
      await end;
    });

    await section('a command approval', async () => {
      let { evs, end, ev } = await ask(conv, 'run-listed');
      eq(ev.request.choices.map((c) => c.id), ['accept', 'decline', 'cancel'],
        'a command approval has no Allow this conversation, whatever Codex lists, as Codex\'s panel\'s command card has none');
      conv.respondPermission(ev.requestId, 'accept');
      await end;
      ({ evs, end, ev } = await ask(conv, 'run-newline'));
      eq(ev.request.choices.map((c) => c.id), ['accept', 'decline', 'cancel'], 'a prefix that runs over two lines gives no Allow similar commands');
      conv.respondPermission(ev.requestId, 'decline');
      await end;
      eq(answerOf(evs).decision, 'decline', 'and Deny is still Codex\'s decline');
    });

    await section('a permissions request', async () => {
      const { end, ev } = await ask(conv, 'perm-paths');
      eq([ev.request.title, ev.request.paths], ['Allow Codex to view the contents of /w/src/app.js and edit the contents of /w/docs?', ['/w/src/app.js', '/w/docs']],
        'a permissions request names each path it asks about, in the order its question does, for the page to draw them');
      conv.respondPermission(ev.requestId, 'deny');
      await end;
    });

    await section('an MCP connector\'s tool to approve', async () => {
      const { evs, end, ev } = await ask(conv, 'mcp-connector');
      const r = ev.request;
      eq([r.heading, r.title, r.toolName, r.riskLevel, r.subtitle, r.params],
        ['Ledger', 'Allow Ledger to run delete_rows tool?', 'delete_rows', 'high', 'Deletes rows for good',
          [{ name: 'count', label: 'Rows', value: 2 }, { name: 'ids', label: 'ids', value: ['a', 'b'] }]],
        'a connector\'s tool asks Codex\'s panel\'s question, names the tool to set in bold, says it is high risk and lists its parameters one by one');
      conv.respondPermission(ev.requestId, 'always');
      await end;
      eq(answerOf(evs), { action: 'accept', content: {}, _meta: { persist: 'always' } }, 'Always allow still asks Codex to keep it');
      const plain = a.mcpApprovalOf({ serverName: 'ledger', message: 'Allow the ledger MCP server to run tool "delete_rows"?', requestedSchema: { type: 'object', properties: {} },
        _meta: { codex_approval_kind: 'mcp_tool_call', persist: ['session'], tool_name: 'delete_rows', tool_params: { count: 2 } } });
      eq([plain.request.heading, plain.request.title, plain.request.toolName, plain.request.riskLevel, plain.request.params],
        ['Ledger', 'Allow the ledger MCP server to run tool "delete_rows"?', undefined, undefined, [{ name: 'count', label: 'Count', value: 2 }]],
        'one that names no connector keeps the server\'s name and Codex\'s question, as Codex\'s panel shows such a request');
    });

    await section('what an approval and a page to open wait for', async () => {
      let { evs, end, ev } = await ask(conv, 'mcp-unnamed');
      eq([ev.request.tool, conv.waitingKind, conv.waitingTool], ['', 'permission', ''], 'an MCP tool\'s approval that names no server waits for a permission naming no tool');
      conv.respondPermission(ev.requestId, 'deny');
      await end;
      ({ evs, end, ev } = await ask(conv, 'url'));
      eq([ev.request.tool, ev.request.url, conv.waitingKind, conv.waitingTool], ['', 'https://ledger.example.com/login', 'choice', ''],
        'a server asking to open a page waits for the user to choose, not for a tool\'s approval');
      conv.respondPermission(ev.requestId, 'decline');
      await end;
      eq(a.urlRequestOf({ serverName: 'ledger', mode: 'url', url: 'https://x.example/' }).tool, '', 'its request names no tool');
    });

    await section('a question', async () => {
      let { evs, end, ev } = await ask(conv, 'ask-free', 'question');
      eq(ev.source, 'requestUserInput', 'a question the model asks says it came from requestUserInput');
      conv.respondQuestion(ev.requestId, { action: 'cancel' });
      await end;
      eq([answerOf(evs), sent('turn/interrupt').length], [{ answers: {} }, 0], 'dismissing one Codex would answer by itself answers it with nothing and leaves the turn running');
      ({ evs, end, ev } = await ask(conv, 'ask-blocking', 'question'));
      conv.respondQuestion(ev.requestId, { action: 'cancel' });
      const ended = await end;
      eq([sent('turn/interrupt').length, ended && ended.reason], [1, 'aborted'], 'dismissing one the user has to answer stops the turn, as Codex\'s panel does');
      ({ evs, end, ev } = await ask(conv, 'form', 'question'));
      eq(ev.source, 'elicitation', 'an MCP server\'s form says it came from an elicitation');
      conv.respondQuestion(ev.requestId, { action: 'cancel' });
      await end;
      eq(sent('turn/interrupt').length, 1, 'and cancelling a form does not stop the turn');
      const w = n.questionWaitOf('item/tool/requestUserInput', { questions: [] });
      eq([w.blocking, w.timeout && w.timeout.ms], [false, 90000], 'an input request that does not say isBlocking is answered by itself, as Codex\'s panel takes it');
    });

    await section('denials kept for /approve', async () => {
      const evs = watch(conv);
      await conv.send('denials');
      const kept = conv.deniedReviews();
      eq([kept.length, kept[0] && kept[0].reviewId, kept[kept.length - 1] && kept[kept.length - 1].reviewId], [10, 'den-12', 'den-3'], 'the ten latest denials are kept, as /approve lists them');
      eq(await conv.approveDenied('den-12'), true, 'approving one resolves');
      eq([evs.some((e) => e.type === 'other' && e.kind === 'autoReviewApproval'), conv.deniedReviews().length], [false, 9],
        'and no row is added to the conversation for it; the page says it in a toast, as Codex\'s panel does');
    });

    await section('a turn stopped for biology', async () => {
      for (const t of ['bio-code', 'bio-words']) {
        const evs = watch(conv);
        await conv.send(t);
        const row = evs.find((e) => e.type === 'other' && e.kind === 'bioPolicy');
        eq(row && [row.title, row.status, evs.indexOf(row) < evs.findIndex((e) => e.type === 'turnEnd')], ['This content can’t be shown', 'failed', true],
          `a turn stopped ${t === 'bio-code' ? 'with the bio_policy code' : 'with the words of a biology refusal'} gets the row of a biology stop before its end`);
        eq(row && /blog post and Model Spec\.$/.test(row.text), true, 'in the words of Codex\'s panel');
      }
    });

    await section('the turn\'s reviews, memories and skills', async () => {
      const evs = watch(conv);
      await conv.send('figures', { mentions: [{ kind: 'skill', name: 'release', path: '/home/u/.codex/skills/release/SKILL.md' }] });
      const end = evs.find((e) => e.type === 'turnEnd');
      eq(end && end.autoReviewStats, { acceptedCount: 1, rejectedCount: 1, totalDurationMs: 1000,
        commands: [{ command: 'cat README.md', decision: 'accepted', durationMs: 400, rationale: 'Reading is fine.' },
          { command: '/bin/rm rm -rf /w/out', decision: 'rejected', durationMs: 600, rationale: null }] },
      'the turn\'s end counts its reviewed commands as Codex\'s panel\'s Auto-review stats do');
      eq(end && end.memoryCitations, [{ path: '/home/u/.codex/memories/notes.md', lineStart: 3, lineEnd: 5, note: 'The user prefers small commits.' }], 'and the memories its reply cited');
      eq(end && end.skills, [{ name: 'fix-tests', path: '/home/u/.codex/skills/fix-tests' }, { name: 'release', path: '/home/u/.codex/skills/release' }],
        'and the skills it used: one picked in the message, one a command read');
      const rows = evs.filter((e) => e.type === 'other' && e.kind === 'item/autoApprovalReview/completed');
      eq(rows.map((r) => [r.title, r.action, r.verdict, r.explain]), [
        ['Auto-review approved', 'cat README.md', 'Auto-review approved', 'Reading is fine.'],
        ['Command declined by auto-review: /bin/rm rm -rf /w/out', '/bin/rm rm -rf /w/out', 'Auto-review denied', 'This action wasn’t approved'],
        ['Auto-review approved', 'Send input to process 7: ', 'Auto-review approved', 'This action was approved']],
      'each review\'s row gives its action, how it went and why, apart');
    });

    await section('the words of a review', async () => {
      const done = (review, action) => a.reviewOf('item/autoApprovalReview/completed', { reviewId: 'r', review, action });
      const approved = done({ status: 'approved', rationale: 'Fine to read.' }, { type: 'command', command: 'cat a' });
      eq([approved.text, approved.command], ['cat a\nFine to read.', 'cat a'], 'a review with a rationale gives the rationale alone under the action, as Codex\'s panel does');
      eq(done({ status: 'approved' }, { type: 'applyPatch', files: [] }).action, 'Editing 0 files', 'a patch of no files is "Editing 0 files"');
      const high = done({ status: 'denied', riskLevel: 'high' }, { type: 'command', command: 'rm -rf /' });
      eq([high.title, high.verdict, high.authorization], ['Command declined by auto-review: rm -rf /', 'Auto-review denied high risk',
        'Requires explicit authorization because this action is considered high risk'], 'a denied command says why it needs the user, as Codex\'s panel does');
      eq(done({ status: 'denied' }, { type: 'applyPatch', files: ['/w/a.txt'] }).authorization, 'Requires explicit authorization', 'a denied file change too');
      eq(a.endedByReviewOf(undefined).text, 'This turn reached the limit for denied requests. Add more context or ask Codex to continue without the blocked action.',
        'a turn automatic review ended with no denial known names no action');
      eq([a.endedByReviewOf({ action: { type: 'mcpToolCall', toolName: 'delete_test_user' } }).text.split('\n')[0],
        a.endedByReviewOf({ action: { type: 'mcpToolCall', toolName: 'list_pr_files' } }).text.split('\n')[0]],
      ['“Delete test user” was blocked', '“List PR files” was blocked'], 'an MCP tool without a title is named in a sentence, as Codex\'s panel names it');
    });

    await section('a held reply', async () => {
      eq(a.bufferingOf({ showBufferingUi: true, fasterModel: 'gpt-y' }).text.startsWith("If you'd rather not wait"), true, 'its words have a straight apostrophe, as Codex\'s panel writes them');
    });

    await section('the suggestion of Approve for me', async () => {
      const plain = a.createNudge({ withoutCredits: () => true });
      plain.note('allowOnce', true);
      plain.note('allowOnce', true);
      eq(plain.note('allowOnce', false), null, 'an approval that does not count, given outside Codex\'s default mode, brings nothing');
      eq(plain.note('allowOnce', true).text, 'Codex can automatically approve eligible actions while it works. Approve for me is in the approval mode menu.',
        'for a ChatGPT sign-in on the openai provider it does not say it may use more credits');
      const priced = a.createNudge();
      priced.note('allowOnce', true);
      priced.note('allowOnce', true);
      eq(/This may use more credits\./.test(priced.note('allowOnce', true).text), true, 'otherwise it does');
      const again = () => [1, 2, 3].map(() => !!priced.note('allowOnce', true));
      eq(again(), [false, false, false], 'no approval counts while the suggestion stands');
      eq([priced.dismiss(), again()], [true, [false, false, true]], 'once it is answered the count starts again from 0, and the third approval after it suggests Approve for me again');
      eq([priced.dismiss(true), again(), again(), priced.dismiss()], [true, [false, false, false], [false, false, false], false],
        'after Keep manual approvals no approval counts, and none suggests it again');
      const signed = createEngine({ channels: () => [channel({ FAKE_FIX_CHATGPT: '1', FAKE_CODEX_MODE: 'auto' })], env: process.env });
      try {
        const c = await signed.createSession('/w');
        await c._picksRead();
        await until(() => ((signed.accountInfo(c.id) || {}).rows || []).some((r) => r.label === 'Email'));
        const evs = watch(c);
        const end = c.send('three');
        for (let i = 1; i <= 3; i++) {
          await until(() => evs.filter((e) => e.type === 'permission').length >= i);
          c.respondPermission(evs.filter((e) => e.type === 'permission')[i - 1].requestId, 'accept');
        }
        await end;
        const row = evs.find((e) => e.type === 'other' && e.kind === 'autoReviewNudge');
        eq(row && /more credits/.test(row.text), false, 'a conversation signed in with ChatGPT on the openai provider gets it without that sentence');
        c.dispose();
      } finally { await signed.dispose(); }
    });
    conv.dispose();
  } finally {
    await engine.dispose();
  }
};
