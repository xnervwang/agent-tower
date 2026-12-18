// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' side of Codex's approvals, questions and stopping, against the Codex engine and the stand-in
 * app-server (test/fake-codex/approvals.js, approvals-page.js and stop.js, in the shapes of Codex 0.177.4), through the
 * window's conversation (chat/src/host/model-choice.js), the host's part (chat/src/host/codex-composer.js), the page's
 * model (chat/src/ui/view-model.js) and the page part's own reading of it (chat/media/codex-composer.js): Open link of a
 * server's Action required card; /approve and the approval of a denied action; the suggestion of Approve for me and its
 * two buttons; automatic review's rows folded into Worked for; the banners of a cybersecurity stop and of a
 * precaution; and, with only background commands left, no turn to stop, and Stop all background terminals.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const { withModelChoice } = require(path.join(root, 'chat', 'src', 'host', 'model-choice.js'));
  const composerPart = require(path.join(root, 'chat', 'src', 'host', 'codex-composer.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const CX = require(path.join(root, 'chat', 'media', 'codex-composer.js'));
  const C = require(path.join(root, 'chat', 'media', 'composer.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extras = ['approvals-page.js', 'approvals.js', 'stop.js'].map((f) => path.join(root, 'test', 'fake-codex', f)).join(path.delimiter);
  const log = path.join(tmp('codex-approvals-ui-log'), 'requests.jsonl');
  const sent = (method) => readJsonLines(log)
    .filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (!fn() && Date.now() < end) await wait(10); return fn(); };
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extras, FAKE_CODEX_LOG: log } }], env: process.env });

  const opened = [];
  const vscode = { Uri: { parse: (u) => ({ toString: () => u }) }, env: { openExternal: async (u) => { opened.push(u.toString()); return true; } }, window: {} };
  const kept = new Map();
  const memo = { get: (k, d) => (kept.has(k) ? kept.get(k) : d), update: async (k, v) => { kept.set(k, v); } };

  /* One conversation as a chat tab has it: the window's wrapper, the host's part, what the part posts, and the page's
     model of what the conversation sent. */
  async function tab(eng = engine) {
    const inner = await eng.createSession('/w');
    const conv = withModelChoice(inner, { needsChoice: false });
    const evs = [];
    let state = vm.initialState();
    conv.on((ev) => { evs.push(ev); state = vm.reduce(state, ev, Date.now()); });
    const page = [];
    let commandsChanged = 0;
    const part = composerPart.createCodexComposer({ conversation: conv, engine: () => eng, post: (m) => page.push(m), vscode, memo, onCommands: () => { commandsChanged++; } });
    part.onMessage({ type: 'codexReady' });
    return { inner, conv, evs, page, part, items: () => state.items, head: () => vm.head(state), changes: () => commandsChanged,
      last: (type) => [...page].reverse().find((m) => m.type === type), done: () => { part.dispose(); conv.dispose(); } };
  }

  try {
    await section('a server asking to open a page', async () => {
      const t = await tab();
      const end = t.conv.send('mcp-url');
      await until(() => t.evs.some((e) => e.type === 'permission'));
      const item = t.items().find((it) => it.kind === 'permission');
      eq(item && [item.request.url, item.request.choices.map((c) => c.id)], ['https://ledger.example.com/login', ['open', 'accept', 'decline']],
        'the card keeps the page to open, Open in browser, I\u2019m done, continue and Decline');
      eq(CX.httpsUrl(item.request.url), 'https://ledger.example.com/login', 'which the page may open');
      t.part.onMessage({ type: 'codexOpenUrl', url: item.request.url });
      await until(() => opened.length > 0);
      eq(opened, ['https://ledger.example.com/login'], 'Open in browser opens it in the browser');
      t.conv.respondPermission(item.requestId, 'accept');
      await end;
      eq(t.evs.filter((e) => e.type === 'text').map((e) => e.delta).join(''), 'The page was {"action":"accept","content":null,"_meta":null}.', 'and I\u2019m done, continue then accepts the request');
      t.done();
    });

    await section('automatic review folded into Worked for, and /approve', async () => {
      const t = await tab();
      await t.conv.send('reviewed');
      const folds = CX.reviewFolds(t.items());
      const fold = [...folds.values()][0];
      const titles = t.items().filter((it) => fold && fold.ids.includes(it.id)).map((it) => it.title);
      eq([folds.size, titles, fold && fold.denied], [1, ['Auto-review approved', "Command declined by auto-review: /bin/bash -lc 'rm -rf /var/tmp/ledger-cache'"], 1],
        'the turn\'s two reviews fold into one Worked for line, which counts the denied one');
      eq(CX.foldWords(fold, false, 0, (ms) => `${Math.round(ms / 1000)}s`).denied, '1 denied action', 'and says so');
      await t.conv.setOption('mode', 'ask');
      await wait(30);
      eq([(await t.conv.deniedReviews()).length, t.part.pageCommands().some((c) => c.name === 'approve')], [1, false],
        'outside Approve for me mode the page is not given /approve, though Codex has denied an action');
      const before = t.changes();
      await t.conv.setOption('mode', 'auto-review');
      await until(() => t.part.pageCommands().some((c) => c.name === 'approve'));
      eq([t.part.pageCommands().find((c) => c.name === 'approve'), t.changes() > before], [{ name: 'approve', description: 'Approve a recent auto-review denial', icon: 'shield' }, true],
        'in Approve for me mode the page is given /approve once Codex has denied an action');
      await t.part.run('approve');
      const list = t.last('codexDenials');
      eq(list && list.denials.map((d) => [d.reviewId, d.action, d.rationale]), [['rv-no', "/bin/bash -lc 'rm -rf /var/tmp/ledger-cache'", 'Deleting files outside the workspace was not asked for.']],
        '/approve lists the denied action and why');
      t.part.onMessage({ type: 'codexApproveDenied', reviewId: 'rv-no' });
      await until(() => t.last('codexApproveDone'));
      eq([sent('thread/approveGuardianDeniedAction').map((p) => [p.threadId, p.event.id]), t.last('codexApproveDone'),
        t.evs.some((e) => e.type === 'other' && e.kind === 'autoReviewApproval')],
        [[[t.conv.id, 'rv-no']], { type: 'codexApproveDone', reviewId: 'rv-no', ok: true, text: 'Approval recorded' }, false],
        'picking it asks Codex to approve it for a retry, the page is told to say Approval recorded in a toast, and no row is added to the conversation');
      await until(() => !t.part.pageCommands().some((c) => c.name === 'approve'));
      eq(t.part.pageCommands().some((c) => c.name === 'approve'), false, 'and /approve is gone with nothing left to approve');
      t.page.length = 0;
      t.part.onMessage({ type: 'codexApproveDenied', reviewId: 'rv-gone' });
      await until(() => t.last('codexApproveDone'));
      eq([t.last('codexApproveDone'), t.page.filter((m) => m.type === 'note')], [{ type: 'codexApproveDone', reviewId: 'rv-gone', ok: false, text: 'Could not record auto-review approval' }, []],
        'one Codex cannot approve is said in a toast of Codex\'s words alone, with no reason and no note');
      t.done();
    });

    await section('the suggestion of Approve for me', async () => {
      /* The stand-in reports Codex's default mode, the one mode in which Codex's panel counts approvals. */
      const auto = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extras, FAKE_CODEX_LOG: log, FAKE_CODEX_MODE: 'auto' } }], env: process.env });
      try {
        const t = await tab(auto);
        await t.inner._picksRead();
        const end = t.conv.send('three');
        for (let i = 1; i <= 3; i++) {
          await until(() => t.evs.filter((e) => e.type === 'permission').length >= i);
          t.conv.respondPermission(t.evs.filter((e) => e.type === 'permission')[i - 1].requestId, 'allowOnce');
        }
        await end;
        const nudge = t.items().find((it) => it.kind === 'other' && it.otherKind === 'autoReviewNudge');
        eq(nudge && [nudge.title, CX.nudgeText(nudge.text)], ['Want fewer approval prompts?', 'Codex can automatically approve eligible actions while it works. This may use more credits.'],
          'the third approval by hand gives the row the page draws with its buttons');
        eq(t.last('codexNudge'), { type: 'codexNudge', off: false }, 'the page is told the user has not chosen to keep manual approvals');
        await t.conv.setOption('mode', 'auto-review');
        eq((t.conv.options().find((o) => o.id === 'mode') || {}).value, 'auto-review', 'Approve for me puts the conversation in that mode');
        t.part.onMessage({ type: 'codexNudgeOff' });
        await wait(10);
        eq([t.last('codexNudge'), kept.get(composerPart.NUDGE_OFF_KEY)], [{ type: 'codexNudge', off: true }, true], 'Keep manual approvals is kept');
        t.done();
        const u = await tab();
        eq(u.last('codexNudge'), { type: 'codexNudge', off: true }, 'and another conversation\'s page is told so');
        u.done();
      } finally { await auto.dispose(); }
    });

    await section('a cybersecurity stop and a precaution', async () => {
      const t = await tab();
      await t.conv.send('cyber');
      let b = CX.stopBanner(t.items());
      eq(b && [b.kind, b.item.title, b.item.text], ['cyberPolicy', 'This content can’t be shown',
        'We take extra care with some cybersecurity requests. If you’re doing authorized security work, apply for Daybreak to get broader access.'], 'a cybersecurity stop is told in its banner');
      await t.conv.send('misalign');
      b = CX.stopBanner(t.items());
      eq(b && [b.kind, b.item.title], ['misalignmentPolicyViolation', 'Chat ended as a precaution'], 'a precaution is told in its own');
      t.done();
    });

    await section('only background commands left', async () => {
      const t = await tab();
      const turn = t.conv.send('stop: command');
      await until(() => t.evs.some((e) => e.type === 'toolCall' && e.name === 'shell'));
      eq(t.head().status, 'working', 'while the turn runs the page has a turn to stop');
      const stopped = t.conv.abort();
      eq(typeof (stopped && stopped.then), 'function', 'abort() gives its promise through the window\'s conversation');
      await stopped;
      await turn;
      const h = t.head();
      eq([h.status, h.background.map((b) => b.kind), C.escapeAction({ status: h.status })], ['idle', ['shell'], null],
        'with only the command left in the background the page shows no stop button, and Esc does not stop');
      t.part.onMessage({ type: 'codexStopAll' });
      await until(() => t.last('codexStopAllDone'));
      eq([t.last('codexStopAllDone'), sent('thread/backgroundTerminals/clean').filter((p) => p.threadId === t.conv.id).length], [{ type: 'codexStopAllDone', ok: true, said: '' }, 1],
        'Stop all background terminals asks Codex to stop every one of them');
      await until(() => t.head().background.length === 0);
      eq(t.head().background, [], 'and the command ends');

      const second = t.conv.send('stop: command');
      await until(() => t.evs.filter((e) => e.type === 'toolCall' && e.name === 'shell').length >= 2);
      await t.conv.abort();
      await second;
      await t.inner._server.request('test/stopNoClean', { on: true });
      t.page.length = 0;
      t.part.onMessage({ type: 'codexStopAll' });
      await until(() => t.last('codexStopAllDone'));
      eq(t.last('codexStopAllDone'), { type: 'codexStopAllDone', ok: false, said: 'This Codex cannot stop the commands it left running.' },
        'a Codex that cannot stop them says why, which goes into the log while the page says "Unable to stop background terminals"');
      await t.inner._server.request('test/stopNoClean', { on: false });
      await t.conv.stopAllBackground();
      t.done();
    });
  } finally {
    await engine.dispose();
  }
};
