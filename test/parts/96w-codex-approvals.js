// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's approvals that come as MCP elicitations and what its automatic review says, against the stand-in app-server
 * with test/fake-codex/approvals.js: an MCP tool call's approval as a permission request with the answers Codex keeps
 * for the tool, a server's own form still a question, a server asking to open a page as an Action required card, the suggestion of Approve for me after the third approval by
 * hand in Codex's default mode and none in its Read only or granular mode, again after three more once it is answered or withdrawn and never after Keep manual approvals,
 * a review's row in the words of Codex's panel, a denied action approved for a retry, and a request nobody has to answer answered when its time is up.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'approvals.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-approvals-log'), 'requests.jsonl');
  const requests = () => readJsonLines(log);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const channel = { name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log } };
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const replyOf = (evs) => evs.filter((e) => e.type === 'text').map((e) => e.delta).join('');
  /* An engine whose stand-in reports the settings of Codex's mode `mode` for its conversations (FAKE_CODEX_MODE: auto,
     Codex's default, or granular; Read only's for ''), for `fn`. */
  const inMode = async (mode, fn) => {
    const eng = createEngine({ channels: () => [{ ...channel, env: { ...channel.env, ...(mode ? { FAKE_CODEX_MODE: mode } : {}) } }], env: process.env });
    try { await fn(eng); } finally { await eng.dispose(); }
  };

  const engine = createEngine({ channels: () => [channel], env: process.env });
  try {
    await section('an MCP tool call to approve', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      const end = conv.send('mcp-persist');
      await until(() => evs.some((e) => e.type === 'permission'));
      const ask = evs.find((e) => e.type === 'permission');
      eq(ask && [ask.request.heading, ask.request.title, ask.request.tool, ask.request.detail, ask.request.choices.map((c) => c.label)],
        ['Ledger', 'Allow the ledger MCP server to run tool "delete_rows"?', 'mcp__ledger__delete_rows', 'Rows: 2', ['Allow once', 'Allow this conversation', 'Always allow', 'Deny']],
        'Codex asking to approve an MCP tool\'s call is a permission request headed by the server, asking Codex\'s question, with the call\'s parameters and the answers Codex keeps for the tool');
      eq(evs.some((e) => e.type === 'question'), false, 'and not a form to fill in');
      eq(ask && ask.toolId, 'mcp-1', 'it names the call it asks about, the running call of that server\'s tool, for the page to mark that call as waiting');
      eq([conv.status, conv.waitingKind, conv.waitingTool], ['waiting', 'permission', 'mcp__ledger__delete_rows'], 'the conversation waits for a permission, named as Codex\'s hooks name the tool');
      conv.respondPermission(ask.requestId, 'session');
      await end;
      eq(replyOf(evs), 'The tool call was {"action":"accept","content":{},"_meta":{"persist":"session"}}.', 'Allow this conversation tells Codex to keep the answer for the conversation');
      eq(evs.find((e) => e.type === 'permissionSettled'), { type: 'permissionSettled', requestId: ask.requestId, decision: 'allowSession', choice: 'session' },
        'and the request settles as allowed for the conversation');

      evs.length = 0;
      const again = conv.send('mcp-persist');
      await until(() => evs.some((e) => e.type === 'permission'));
      conv.respondPermission(evs.find((e) => e.type === 'permission').requestId, 'always');
      await again;
      eq(replyOf(evs), 'The tool call was {"action":"accept","content":{},"_meta":{"persist":"always"}}.', 'Always allow tells Codex to keep it in its settings');

      evs.length = 0;
      const third = conv.send('mcp-persist');
      await until(() => evs.some((e) => e.type === 'permission'));
      conv.respondPermission(evs.find((e) => e.type === 'permission').requestId, 'deny');
      await third;
      eq(replyOf(evs), 'The tool call was {"action":"decline","content":null,"_meta":null}.', 'a plain Deny declines the call');

      evs.length = 0;
      const ended = conv.send('mcp-ended');
      await until(() => evs.some((e) => e.type === 'permission'));
      const late = evs.find((e) => e.type === 'permission');
      eq(late && 'toolId' in late, false, 'a call of that tool that has ended is not the one asked about');
      conv.respondPermission(late.requestId, 'deny');
      await ended;
      conv.dispose();
    });

    await section('a server\'s own form', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      const end = conv.send('mcp-form');
      await until(() => evs.some((e) => e.type === 'question'));
      const q = evs.find((e) => e.type === 'question');
      eq([!!q, evs.some((e) => e.type === 'permission'), q && Object.keys(q.schema.properties)], [true, false, ['currency']], 'a form the server asks the user to fill in stays a question');
      eq(q && q.server, 'ledger', "it names the server whose form it is, which Codex's page answers with Accept, Deny or Cancel");
      conv.respondQuestion(q.requestId, { action: 'accept', content: { currency: 'EUR' } });
      await end;
      eq(replyOf(evs), 'The form was {"action":"accept","content":{"currency":"EUR"},"_meta":null}.', 'and its answer reaches the server');
      for (const action of ['decline', 'cancel']) {
        evs.length = 0;
        const again = conv.send('mcp-form');
        await until(() => evs.some((e) => e.type === 'question'));
        conv.respondQuestion(evs.find((e) => e.type === 'question').requestId, { action });
        await again;
        eq([replyOf(evs), evs.some((e) => e.type === 'turnEnd' && e.reason === 'aborted')], [`The form was {"action":"${action}","content":null,"_meta":null}.`, false],
          `${action === 'decline' ? 'Deny declines' : 'Cancel cancels'} the form with nothing in it, and the turn goes on`);
      }
      conv.dispose();
    });

    await section('a server asking to open a page', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      const end = conv.send('mcp-url');
      await until(() => evs.some((e) => e.type === 'permission'));
      const ask = evs.find((e) => e.type === 'permission');
      eq(ask && [ask.request.heading || null, ask.request.title, ask.request.summary || null, ask.request.detail || null, ask.request.url, ask.request.message, ask.request.choices.map((c) => c.label)],
        [null, 'MCP server \u201cledger\u201d asks you to open a link', null, null, 'https://ledger.example.com/login', 'Sign in to the ledger to continue.', ['Open in browser', 'I\u2019m done, continue', 'Decline']],
        'a server asking the user to open a page is the Claude Code panel\'s card, with the server\'s words and the page\'s address');
      conv.respondPermission(ask.requestId, 'accept');
      await end;
      eq(replyOf(evs), 'The page was {"action":"accept","content":null,"_meta":null}.', 'I\u2019m done, continue accepts the request');
      conv.dispose();
    });

    await section('the suggestion of Approve for me', () => inMode('auto', async (eng) => {
      const conv = await eng.createSession('/w');
      /* Codex's panel counts nothing until it has read the conversation's settings. */
      await conv._picksRead();
      const evs = watch(conv);
      const end = conv.send('three');
      const nudges = () => evs.filter((e) => e.type === 'other' && e.kind === 'autoReviewNudge');
      for (let i = 1; i <= 3; i++) {
        await until(() => evs.filter((e) => e.type === 'permission').length >= i);
        if (i < 3) eq(nudges().length, 0, `no suggestion after ${i} approval${i === 1 ? '' : 's'}`);
        conv.respondPermission(evs.filter((e) => e.type === 'permission')[i - 1].requestId, 'allowOnce');
      }
      await end;
      eq(nudges().map((e) => e.title), ['Want fewer approval prompts?'], 'the third approval by hand in Codex\'s default mode suggests Approve for me, as Codex\'s panel does');
      evs.length = 0;
      const more = conv.send('three');
      for (let i = 1; i <= 3; i++) {
        await until(() => evs.filter((e) => e.type === 'permission').length >= i);
        conv.respondPermission(evs.filter((e) => e.type === 'permission')[i - 1].requestId, 'allowOnce');
      }
      await more;
      eq(nudges().length, 0, 'none more while it stands, as Codex\'s panel counts no approval while its card is up');
      conv.dispose();
    }));

    await section('the suggestion of Approve for me again once answered or withdrawn, and never after Keep manual approvals', () => inMode('auto', async (eng) => {
      const conv = await eng.createSession('/w');
      await conv._picksRead();
      const evs = watch(conv);
      const rows = () => evs.filter((e) => e.type === 'other' && e.kind === 'autoReviewNudge');
      const nudges = () => rows().filter((e) => e.withdrawn !== true);
      /* The ids of the suggestions whose row came again marked withdrawn, for the page to take their cards away. */
      const withdrawn = () => rows().filter((e) => e.withdrawn === true).map((e) => e.id);
      const asks = () => evs.filter((e) => e.type === 'permission');
      /* A turn of three requests to run a command, each allowed once by hand as it shows: how many suggestions it
         brought, none of them before the third approval. */
      const three = async (what) => {
        const from = asks().length;
        const had = nudges().length;
        const end = conv.send('three');
        for (let i = 1; i <= 3; i++) {
          await until(() => asks().length >= from + i);
          if (i === 3) eq(nudges().length, had, `${what}: no suggestion after two approvals`);
          conv.respondPermission(asks()[from + i - 1].requestId, 'allowOnce');
        }
        await end;
        return nudges().length - had;
      };
      eq(await three('at first'), 1, 'three approvals by hand in Codex\'s default mode suggest Approve for me');
      eq(withdrawn(), [], 'a suggestion nobody answered is not taken back');
      conv.dismissNudge();
      eq(withdrawn(), [nudges()[0].id], 'once answered, its row comes again with its id, marked withdrawn, so that the page takes its card away and a page drawn again draws none');
      conv.dismissNudge();
      eq(withdrawn().length, 1, 'with no suggestion standing, nothing is taken back');
      eq(await three('once answered'), 1, 'once the suggestion is answered, the count starts again, and three more approvals suggest Approve for me again, as Codex\'s panel does');
      eq(new Set(nudges().map((e) => e.id)).size, 2, 'each suggestion has a row of its own, which the page draws as a card of its own');
      /* Codex's app-server exits while the suggestion stands: the next message goes on in a new one. */
      const pid = conv._server.pid;
      process.kill(pid);
      await until(() => conv._server.exited);
      eq(await three('in a new app-server'), 1, 'a suggestion that stands is withdrawn when the conversation goes on in a new app-server, as Codex\'s panel withdraws it when its connection changes, and the count starts again');
      eq(conv._server.pid !== pid, true, 'those approvals were given in the new app-server');
      eq(withdrawn(), nudges().slice(0, 2).map((e) => e.id), 'and its row comes again marked withdrawn, so that the page takes away the card it drew, as Codex\'s panel takes its card away then');
      conv.dismissNudge(true);
      eq(withdrawn(), nudges().map((e) => e.id), 'Keep manual approvals takes the suggestion that stands back too');
      eq([await three('after Keep manual approvals'), await three('after Keep manual approvals, again')], [0, 0],
        'after Keep manual approvals no approval counts, and none suggests Approve for me again');
      conv.dispose();
    }));

    await section('no suggestion of Approve for me in Codex\'s Read only or granular mode, and the count from a change of mode', async () => {
      const WORKSPACE = { type: 'workspaceWrite', writableRoots: ['/w'], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false };
      const GRANULAR = { granular: { sandbox_approval: false, rules: false, skill_approval: false, request_permissions: true, mcp_elicitations: true } };
      const nudges = (evs) => evs.filter((e) => e.type === 'other' && e.kind === 'autoReviewNudge').length;
      /* `n` requests of the conversation's own to run a command, each allowed once by hand when it shows. */
      const allow = async (conv, evs, tag, n) => {
        for (let k = 1; k <= n; k++) {
          const requestId = `${tag}-${k}`;
          const answer = conv._onServerRequest('item/commandExecution/requestApproval', { threadId: conv.id, itemId: `${tag}-c${k}`, kind: 'command', command: `echo ${k}`, cwd: '/w' }, requestId, null);
          await until(() => evs.some((e) => e.type === 'permission' && e.requestId === requestId));
          conv.respondPermission(requestId, 'allowOnce');
          await answer;
        }
      };
      /* Codex reporting that the conversation's settings changed, as when another client changes them. */
      const settings = (conv, approvalPolicy) => conv._onNotification('thread/settings/updated', { threadId: conv.id,
        threadSettings: { approvalPolicy, approvalsReviewer: 'user', sandboxPolicy: WORKSPACE } });
      for (const [name, mode] of [['Read only', ''], ['granular', 'granular']]) {
        await inMode(mode, async (eng) => {
          const conv = await eng.createSession('/w');
          await conv._picksRead();
          const evs = watch(conv);
          eq((conv.options().find((o) => o.id === 'mode') || {}).value, 'ask', `a conversation in Codex's ${name} mode is in Ask for approval`);
          await allow(conv, evs, mode || 'ro', 3);
          eq(nudges(evs), 0, `three approvals by hand in Codex's ${name} mode suggest nothing, as Codex's panel counts them only in its default mode`);
          conv.dispose();
        });
      }
      await inMode('', async (eng) => {
        const conv = await eng.createSession('/w');
        await conv._picksRead();
        const evs = watch(conv);
        await allow(conv, evs, 'before', 2);
        settings(conv, 'on-request');
        await allow(conv, evs, 'after', 2);
        eq(nudges(evs), 0, 'once the conversation is in Codex\'s default mode, the approvals given before, in Read only, are not counted');
        settings(conv, GRANULAR);
        await allow(conv, evs, 'granular', 2);
        settings(conv, 'on-request');
        eq(nudges(evs), 0, 'nor those given in its granular mode');
        await allow(conv, evs, 'back', 1);
        eq(nudges(evs), 1, 'and the change of mode clears no count: the third approval given in the default mode suggests Approve for me, as Codex\'s panel counts it');
        conv.dispose();
      });
    });

    await section('no suggestion of Approve for me while the Windows sandbox has the conversation run in Read only', () => inMode('auto', async (eng) => {
      const conv = await eng.createSession('/w');
      const evs = watch(conv);
      /* As windows-sandbox.js tells it while Codex's Windows sandbox is not set up: the conversation, in Codex's default
         mode, runs in Read only. */
      await until(() => { conv._sandboxReadOnly(true); const p = conv.policy(); return !!p && p.profile === ':read-only'; });
      eq(conv.policy() && conv.policy().profile, ':read-only', 'the conversation runs in Read only while the Windows sandbox is not set up');
      const end = conv.send('three');
      for (let i = 1; i <= 3; i++) {
        await until(() => evs.filter((e) => e.type === 'permission').length >= i);
        conv.respondPermission(evs.filter((e) => e.type === 'permission')[i - 1].requestId, 'allowOnce');
      }
      await end;
      eq(evs.filter((e) => e.type === 'other' && e.kind === 'autoReviewNudge').length, 0,
        'three approvals by hand while the Windows sandbox is not set up suggest nothing, as Codex\'s panel suggests Approve for me only in its default mode');
      conv.dispose();
    }));

    await section('a review that denies an action', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      await conv.send('denied');
      const rows = evs.filter((e) => e.type === 'other' && /^item\/autoApprovalReview\//.test(e.kind));
      const last = rows[rows.length - 1];
      eq(rows.map((e) => [e.id, e.title, e.status]), [['autoReview:rv-1', 'Auto-reviewing', 'running'], ['autoReview:rv-1', "Command declined by auto-review: /bin/bash -lc 'rm -rf /tmp/cache'", 'failed']],
        'a review is one row; a denied command is titled as Codex\'s panel titles it');
      eq(last && last.text, 'Why it was denied\nDeleting files outside the workspace was not asked for.', 'its text gives the reviewer\'s rationale under Codex\'s panel\'s heading');
      eq(conv.deniedReviews().map((d) => [d.reviewId, d.riskLevel]), [['rv-1', 'high']], 'the conversation keeps the denied action');
      eq(await conv.approveDenied('rv-1'), true, 'approving it for a retry resolves');
      const turnId = (evs.find((e) => e.type === 'turnStart') || {}).turnId;
      eq(sent('thread/approveGuardianDeniedAction').slice(-1)[0], { threadId: conv.id, event: { id: 'rv-1', target_item_id: 'call-1', turn_id: turnId,
        status: 'denied', risk_level: 'high', user_authorization: 'low', rationale: 'Deleting files outside the workspace was not asked for.',
        action: { type: 'command', source: 'unified_exec', command: "/bin/bash -lc 'rm -rf /tmp/cache'", cwd: '/w' } } },
      'Codex is sent its own account of the assessment, in the snake case it reads back');
      eq([evs.some((e) => e.type === 'other' && e.kind === 'autoReviewApproval'), conv.deniedReviews().length], [false, 0],
        'no row is added for the approval, which Codex\'s panel says in a toast, and the action is no longer waiting for one');
      let refused = '';
      try { await conv.approveDenied('rv-1'); } catch (e) { refused = e.message; }
      eq(!!refused, true, 'a review it no longer knows is refused');
      conv.dispose();
    });

    await section('a request nobody has to answer', async () => {
      const n = require(path.join(dir, 'native.js'));
      eq([n.questionWaitOf('item/tool/requestUserInput', { isBlocking: false, autoResolutionMs: null, questions: [] }).timeout,
        n.questionWaitOf('item/tool/requestUserInput', { isBlocking: true, questions: [] }).timeout],
      [{ ms: 90000, answer: { answers: {} }, action: 'cancel' }, undefined],
      'an input request that is not isBlocking is answered with no answers after 90 s, as Codex\'s panel answers it; a blocking one waits');
    eq([n.questionWaitOf('item/tool/requestUserInput', { isBlocking: false, autoResolutionMs: null, questions: [] }).autoResolveMs,
      n.questionWaitOf('item/tool/requestUserInput', { isBlocking: false, autoResolutionMs: 30000, questions: [] }).autoResolveMs],
    [undefined, 30000], 'the page counts down only when Codex gives a countdown: without autoResolutionMs the request has none');
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      const end = conv.send('countdown');
      await until(() => evs.some((e) => e.type === 'question'));
      const q = evs.find((e) => e.type === 'question');
      eq([q.blocking, q.autoResolveMs, conv.status], [false, 5000, 'working'], 'an elicitation with a countdown says so and leaves the conversation working');
      const t0 = Date.now();
      for (let i = 0; i < 800 && !evs.some((e) => e.type === 'questionSettled'); i++) await wait(10);
      await end;
      const settled = evs.find((e) => e.type === 'questionSettled');
      eq([replyOf(evs), settled && { ...settled, at: typeof settled.at }, Date.now() - t0 >= 4000],
        ['The form was {"action":"decline","content":null,"_meta":null}.', { type: 'questionSettled', requestId: q.requestId, action: 'decline', timedOut: true, at: 'number' }, true],
        'when its countdown ends unanswered, the conversation declines it, as Codex\'s panel does, and says it timed out, when');
      conv.dispose();
    });

    await section('a turn stopped for a safety reason, and a rerouted request', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      const end = await conv.send('cyber');
      const row = evs.find((e) => e.type === 'other' && e.kind === 'cyberPolicy');
      eq(row && [row.title, row.text, evs.indexOf(row) < evs.findIndex((e) => e.type === 'turnEnd')],
        ['This content can’t be shown', 'We take extra care with some cybersecurity requests. If you’re doing authorized security work, apply for Daybreak to get broader access.', true],
        'a turn Codex stops for its cyber policy says so before its end, in the words of Codex\'s panel');
      eq(end && end.reason, 'error', 'and the turn still ends with its error');
      evs.length = 0;
      await conv.send('rerouted');
      eq(evs.filter((e) => e.type === 'other').map((e) => [e.kind, e.title]), [['model/rerouted', 'Your request was routed to GPT-safe.']],
        'the warning Codex sends with a rerouted request is not shown again beside the row that says it, nor any other warning, as on Codex\'s page');
      conv.dispose();
    });

    await section('a turn automatic review ends', async () => {
      const conv = await engine.createSession('/w');
      const evs = watch(conv);
      await conv.send('limit');
      const others = evs.filter((e) => e.type === 'other');
      eq(others.filter((e) => e.kind === 'guardianWarning').length, 0, 'automatic review\'s own warnings are not rows of their own beside the rows of its reviews');
      const ended = others.find((e) => e.kind === 'tooManyDenials');
      eq(ended && [ended.title, ended.text], ['Turn ended by Auto-review', 'A command was blocked\nNot asked for.\nThis turn reached the limit for denied requests. Add more context or ask Codex to continue without the blocked action.'],
        'a turn ended after too many denials says so as Codex\'s panel does: what was blocked, why, and what to do');
      conv.dispose();
    });

    await section('the words of a review and of a held reply', async () => {
      const a = require(path.join(dir, 'approvals.js'));
      eq([
        a.reviewOf('item/autoApprovalReview/completed', { reviewId: 'r', review: { status: 'approved' }, action: { type: 'applyPatch', files: ['/w/a.txt'], cwd: '/w' } }).title,
        a.reviewOf('item/autoApprovalReview/completed', { reviewId: 'r', review: { status: 'denied', riskLevel: 'low' }, action: { type: 'networkAccess', host: 'x.io', target: 'https://x.io', port: 443, protocol: 'https' } }).title,
        a.reviewOf('item/autoApprovalReview/completed', { reviewId: 'r', review: { status: 'denied', riskLevel: 'high' }, action: { type: 'mcpToolCall', server: 'ledger', toolName: 'delete_rows' } }).title,
        a.reviewOf('item/autoApprovalReview/completed', { reviewId: 'r', review: { status: 'timedOut' }, action: { type: 'mcpToolCall', server: 'ledger', toolName: 'delete_rows' } }).title,
        a.reviewOf('item/autoApprovalReview/completed', { reviewId: 'r', review: { status: 'denied' }, action: { type: 'applyPatch', files: ['/w/a.txt'], cwd: '/w' } }).title,
      ], ['Auto-review approved', 'Auto-review denied', 'Auto-review denied high risk', 'Auto-review timed out', 'File change declined by auto-review: /w/a.txt'], 'each outcome has its own title');
      eq([
        a.actionText({ type: 'applyPatch', files: ['/w/a.txt', '/w/b.txt'] }),
        a.actionText({ type: 'networkAccess', target: 'https://x.io' }),
        a.actionText({ type: 'mcpToolCall', server: 'ledger', toolName: 'delete_rows' }),
        a.actionText({ type: 'requestPermissions', reason: 'Fetch the rates' }),
      ], ['Editing 2 files', 'Network access to https://x.io', 'MCP delete_rows on ledger', 'Permission request: Fetch the rates'], 'and each action is summed up as Codex\'s panel sums it up');
      eq(a.bufferingOf({ model: 'gpt-x', showBufferingUi: true, fasterModel: 'gpt-y', reasons: [], useCases: [] }).title, 'Giving this request a little extra thought',
        'a reply held for a safety check is said as Codex\'s panel says it');
      eq(a.mcpApprovalOf({ serverName: 'ledger', message: 'Fill this in', requestedSchema: { type: 'object', properties: { x: { type: 'string' } } }, _meta: { codex_approval_kind: 'mcp_tool_call' } }), null,
        'an approval elicitation with fields to fill in is not taken for a plain approval');
    });
  } finally {
    await engine.dispose();
  }
};
