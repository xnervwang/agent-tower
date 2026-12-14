// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cards a Codex conversation asks the user with, against the stand-in app-server with test/fake-codex/cards.js: a
 * question Codex sends with options and room for an answer of the user's own (isOther, which Codex sets by default)
 * keeps its options and their descriptions and adds the box, and the answer reaches Codex as Codex's own panel sends
 * it; and an approval or a permissions request names what it asks and its answers in the words of Codex's own panel,
 * each answer still meaning what it did. Both in a conversation just started and in one opened again, by another
 * app-server.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'cards.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { formFields, formContent } = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const log = path.join(tmp('codex-cards-log'), 'requests.jsonl');
  const channel = () => ({ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log } });
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  let last = null;
  /* A section that throws may leave its turn waiting on a card; answering it ends that turn, so the next section's
     message starts a turn of its own rather than joining it. */
  const section = async (name, fn, conv) => {
    last = null;
    try { await fn(); } catch (e) {
      bad(`${name} threw: ${(e && e.stack) || e}`);
      if (conv && last) {
        for (const ev of last.evs) {
          if (ev.type === 'question') conv.respondQuestion(ev.requestId, { action: 'cancel' });
          if (ev.type === 'permission') conv.respondPermission(ev.requestId, 'deny');
        }
        await Promise.race([last.end, wait(3000)]);
      }
    }
  };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  /* What Codex was answered with: the stand-in replies with its JSON. */
  const answerOf = (evs) => { const t = evs.filter((e) => e.type === 'text').map((e) => e.delta).join(''); try { return JSON.parse(t); } catch (_) { return t; } };
  const ask = async (conv, text, type = 'permission') => {
    const evs = watch(conv);
    const end = conv.send(text);
    await until(() => evs.some((e) => e.type === type) || evs.some((e) => e.type === 'turnEnd'));
    last = { evs, end };
    return { evs, end, ev: evs.find((e) => e.type === type) };
  };
  const words = (req) => ({ heading: req.heading, title: req.title, choices: (req.choices || []).map((c) => c.label) });

  const one = createEngine({ channels: () => [channel()], env: process.env });
  const two = createEngine({ channels: () => [channel()], env: process.env });
  try {
    const started = await one.createSession('/w');
    const reopened = await two.session(started.id);
    for (const [where, conv] of [['in a conversation just started', started], ['in one opened again by another app-server', reopened]]) {
      await section(`a question with options and isOther, ${where}`, async () => {
        const { evs, end, ev } = await ask(conv, 'ask-other', 'question');
        const fields = formFields(ev.schema);
        const colour = fields.find((f) => f.key === 'colour');
        eq([colour.type, colour.options.map((o) => [o.label, o.description]), !!colour.otherKey, colour.otherLabel],
          ['choice', [['Red', 'Warm'], ['Blue', 'Cool'], ['Green', '']], true, 'No, and tell Codex what to do differently'],
          `the options are drawn with their descriptions, and a box for an answer of the user's own under them, as Codex's panel draws them (${where})`);
        eq(fields.map((f) => [f.key, f.type, f.required]), [['colour', 'choice', true], ['name', 'text', true]],
          `a question without options is a text box, and the own-answer box is no question of its own (${where})`);
        const { content, errors } = formContent(fields, { colour: '', [colour.otherKey]: 'Teal, please', name: 'Kit' });
        eq(errors, [], `an answer typed in the box answers the question (${where})`);
        conv.respondQuestion(ev.requestId, { action: 'accept', content });
        await end;
        eq(answerOf(evs), { answers: { colour: { answers: ['Teal, please'] }, name: { answers: ['Kit'] } } },
          `Codex gets the typed answer as that question's answer, as Codex's panel sends it (${where})`);
      }, conv);
      await section(`a picked option wins over the box, ${where}`, async () => {
        const { evs, end, ev } = await ask(conv, 'ask-other', 'question');
        conv.respondQuestion(ev.requestId, { action: 'accept', content: { colour: 'Blue', colour_custom: 'ignored', name: '' } });
        await end;
        eq(answerOf(evs), { answers: { colour: { answers: ['Blue'] } } }, `a picked option is the answer, and a question left empty is not answered (${where})`);
      }, conv);

      await section(`a command approval, ${where}`, async () => {
        let { evs, end, ev } = await ask(conv, 'run-plain');
        eq(words(ev.request), { heading: 'Terminal', title: 'Allow Codex to run this command?', choices: ['Allow once', 'Allow this conversation', 'Deny', 'Deny and stop the turn'] },
          `a command Codex asks about names itself and its four answers in Codex's words (${where})`);
        conv.respondPermission(ev.requestId, 'acceptForSession');
        await end;
        eq([answerOf(evs).decision, evs.find((e) => e.type === 'permissionSettled').decision], ['acceptForSession', 'allowSession'],
          `Allow this conversation is still Codex's acceptForSession (${where})`);
        ({ evs, end, ev } = await ask(conv, 'run-reason'));
        eq(ev.request.title, 'Run the tests outside the sandbox?', `Codex's reason, when it gives one, is the question the card asks (${where})`);
        conv.respondPermission(ev.requestId, 'cancel');
        await end;
        eq(answerOf(evs).decision, 'cancel', `Deny and stop the turn is still Codex's cancel (${where})`);
        ({ evs, end, ev } = await ask(conv, 'run-prefix'));
        const similar = ev.request.choices.find((c) => c.id === 'acceptWithExecpolicyAmendment');
        eq([ev.request.choices.map((c) => c.label), similar.description],
          [['Allow once', 'Allow this conversation', 'Allow similar commands', 'Deny', 'Deny and stop the turn'],
            'Allow commands that start with npm test. Codex adds this rule to its own settings, so it holds after this conversation too.'],
          `a rule Codex proposes is Allow similar commands, saying which commands and that the rule outlives the conversation (${where})`);
        conv.respondPermission(ev.requestId, 'acceptWithExecpolicyAmendment');
        await end;
        eq(answerOf(evs).decision, { acceptWithExecpolicyAmendment: { execpolicy_amendment: ['npm', 'test'] } }, `and it sends Codex the rule (${where})`);
      }, conv);

      await section(`a host that is not on the allowlist, ${where}`, async () => {
        const { evs, end, ev } = await ask(conv, 'net');
        eq([words(ev.request), ev.request.detail, /\{/.test(JSON.stringify(ev.request.summary))],
          [{ heading: 'Internet access', title: 'Allow Codex to connect to https://example.com?', choices: ['Allow once', 'Allow this conversation', 'Always allow', 'Deny', 'Deny and stop the turn'] },
            "example.com isn't on the current network allowlist", false],
          `a network approval asks to connect to the host, says why it asks, and offers to always allow it (${where})`);
        conv.respondPermission(ev.requestId, 'applyNetworkPolicyAmendment:allow:example.com');
        await end;
        eq(answerOf(evs).decision, { applyNetworkPolicyAmendment: { network_policy_amendment: { host: 'example.com', action: 'allow' } } }, `Always allow sends Codex the rule (${where})`);
      }, conv);

      await section(`a file change approval, ${where}`, async () => {
        const { evs, end, ev } = await ask(conv, 'edit-two');
        const all = ev.request.choices.find((c) => c.id === 'acceptForSession');
        eq([words(ev.request), all.description],
          [{ heading: 'Edit files', title: 'Allow Codex to edit the following files?', choices: ['Allow once', 'Allow all edits', 'Deny', 'Deny and stop the turn'] },
            'Allow this and future file edits in this conversation without asking again'],
          `a file change names its files' edit and offers Allow all edits, which says it lasts for the conversation (${where})`);
        conv.respondPermission(ev.requestId, 'acceptForSession');
        await end;
        eq(answerOf(evs).decision, 'acceptForSession', `Allow all edits is still Codex's acceptForSession (${where})`);
      }, conv);

      await section(`a permissions request, ${where}`, async () => {
        let { evs, end, ev } = await ask(conv, 'perm-net');
        eq([words(ev.request), ev.request.detail],
          [{ heading: 'Internet access', title: 'Allow Codex to connect to the internet?', choices: ['Allow once', 'Allow this conversation', 'Deny'] }, 'Fetch the package docs'],
          `a request for network access asks in words, with Codex's reason under it and none of the request's JSON (${where})`);
        conv.respondPermission(ev.requestId, 'allowSession');
        await end;
        eq(answerOf(evs), { permissions: { network: { enabled: true } }, scope: 'session' }, `Allow this conversation grants it for the conversation (${where})`);
        ({ evs, end, ev } = await ask(conv, 'perm-fs'));
        eq(words(ev.request), { heading: 'Permissions',
          title: 'Allow Codex to connect to the internet, view and edit the contents of /w/docs, view the contents of /w/ref, and edit the contents of /w/out?',
          choices: ['Allow once', 'Allow this conversation', 'Deny'] },
        `a request for folders says, for each, whether Codex would view, edit or both (${where})`);
        conv.respondPermission(ev.requestId, 'allowOnce');
        await end;
        eq([answerOf(evs).scope, Object.keys(answerOf(evs).permissions).sort()], ['turn', ['fileSystem', 'network']], `Allow once grants what was asked for the turn (${where})`);
        ({ evs, end, ev } = await ask(conv, 'perm-none'));
        await Promise.race([end, wait(3000)]);
        eq([ev, answerOf(evs)], [undefined, { permissions: {}, scope: 'turn' }], `a request that asks for nothing is answered at once with nothing granted, as Codex's panel does (${where})`);
      }, conv);
    }

    await section('a sub-agent\'s request names the sub-agent', async () => {
      const { permissionWords } = require(path.join(dir, 'native.js'));
      const from = { childId: 'c1', title: 'Verify totals' };
      eq([
        permissionWords('command', {}, from).title,
        permissionWords('edit', { count: 1 }, from).title,
        permissionWords('network', { destination: 'example.com' }, from).title,
        permissionWords('permissions', { actions: ['connect to the internet'] }, from).title,
      ], ['Do you want Verify totals to run this command?', 'Allow Verify totals to edit the following file?', 'Allow Verify totals to connect to example.com?',
        'Allow Verify totals to connect to the internet?'], 'as Codex\'s panel names a child agent in its questions');
    });
    started.dispose();
    reopened.dispose();
  } finally {
    await one.dispose();
    await two.dispose();
  }
};
