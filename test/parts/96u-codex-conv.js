// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's own features, against the stand-in app-server with test/fake-codex/conv.js: follow-up
 * messages queued in Codex's queue, put in another order or steered into the running turn, a fork's model and the row that says where it goes
 * on from its source, a conversation started with no folder open (made, its messages refused), editing a sent message, the rows for a changed or
 * rerouted model, /review and /init, and a goal changed from the conversation.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'conv.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-conv-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-conv-state'), 'state.json');
  const home = tmp('codex-conv-home');
  const requests = () => readJsonLines(log);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const section = async (name, fn) => { fs.writeFileSync(state, '{}'); fs.writeFileSync(log, ''); try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const goalsFake = path.join(root, 'test', 'fake-codex', 'goals.js');
  const engineWith = (opts = {}) => createEngine({ home, codexSettings: opts.settings ? () => opts.settings : undefined, storageDir: opts.storageDir, dataDir: opts.dataDir,
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_EXTRA: [extra, ...(opts.extras || [])].join(path.delimiter), FAKE_CODEX_LOG: log, FAKE_CONV_STATE: state, ...(opts.env || {}) } }],
    env: process.env });
  const methods = () => requests().map((r) => r.method);
  const users = (evs) => evs.filter((e) => e.type === 'userMessage').map((e) => e.text);
  const lastQueue = (evs) => (evs.filter((e) => e.type === 'queue').pop() || { items: null }).items;
  const release = (conv) => conv._server.request('fake/release', {});

  await section('a follow-up message queued while a turn runs', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      const first = conv.send('first follow-up');
      await until(() => (lastQueue(evs) || []).length === 1);
      const added = sent('thread/queue/add');
      eq([added.length, added[0] && added[0].input[0].text, typeof (added[0] || {}).clientUserMessageId, sent('turn/steer').length],
        [1, 'first follow-up', 'string', 0], 'a message sent while a turn runs goes into Codex\'s queue for the conversation, as Codex\'s panel queues it by default');
      eq(users(evs), ['hold'], 'and its userMessage waits for its turn');
      const listed = conv.queued().items;
      eq(listed.map((q) => [q.text, q.mine]), [['first follow-up', true]], 'the queue event and queued() list it, as this conversation\'s');

      const steered = conv.send('steer this', { followUp: 'steer' });
      await until(() => sent('turn/steer').length === 1);
      eq([sent('turn/steer')[0].input[0].text, users(evs).slice(-1)[0]], ['steer this', 'steer this'], 'a message sent the other way for once goes into the running turn at once');

      const third = conv.send('third');
      await until(() => (lastQueue(evs) || []).length === 2);
      const thirdId = conv.queued().items.find((q) => q.text === 'third').id;
      eq(await conv.editQueued(thirdId, 'third, changed'), true, 'a queued message can be changed');
      await until(() => (lastQueue(evs) || []).some((q) => q.text === 'third, changed'));
      eq((sent('thread/queue/update').pop() || {}).input[0].text, 'third, changed', 'Codex keeps the change');

      const back = await conv.unqueue(listed[0].id);
      eq([back && back.text, await first], ['first follow-up', null], 'one taken back gives its text back, and its send() resolves with null');
      eq(conv.queued().items.map((q) => q.text), ['third, changed'], 'and it leaves the queue');

      await release(conv);
      const endHold = await holding;
      const endThird = await third;
      const turns = evs.filter((e) => e.type === 'turnStart');
      const queuedTurn = turns[turns.length - 1];
      eq([users(evs), queuedTurn.unsolicited, endThird && endThird.turnId === queuedTurn.turnId, (await steered).turnId === endHold.turnId],
        [['hold', 'steer this', 'third, changed'], undefined, true, true],
        'once the turn completes Codex starts the queued message as a turn of its own: its userMessage comes then, the turn is the user\'s, and its send() resolves with that turn\'s end');
      const at = evs.findIndex((e) => e.type === 'userMessage' && e.text === 'third, changed');
      /* A turn starting also takes /init off the slash commands, so a commands event may come between the two. */
      const before = evs.slice(0, at).filter((e) => e.type !== 'commands').pop();
      eq(before && before.type, 'turnStart', 'the queued message is given as its turn starts');
      /* Codex lists the queue again as it takes the message out, which may be read after the turn. */
      await until(() => (lastQueue(evs) || []).length === 0);
      eq(lastQueue(evs), [], 'and the queue is empty again');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('queued messages put in another order', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      const later = ['one', 'two', 'three'].map((w) => conv.send(w));
      await until(() => (lastQueue(evs) || []).length === 3);
      const [one, two, three] = conv.queued().items.map((q) => q.id);
      eq(conv.remoteCalls.includes('reorderQueued'), true, 'a window reaches it through the conversation host');
      eq(await conv.reorderQueued([three, one, two]), true, 'Move up, Move down or a drag puts the queue in another order');
      eq(sent('thread/queue/reorder').pop(), { threadId: conv.id, queuedSubmissionIds: [three, one, two] }, 'Codex is given the whole new order');
      await until(() => (lastQueue(evs) || []).map((q) => q.text).join() === 'three,one,two');
      eq(conv.queued().items.map((q) => q.text), ['three', 'one', 'two'], 'and the queue lists them so');
      await release(conv);
      await holding;
      await Promise.all(later);
      eq(users(evs), ['hold', 'three', 'one', 'two'], 'each goes in its turn in the new order');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a queue Codex kept across a reload', async () => {
    const dataDir = path.join(tmp('codex-conv-paused'), 'engines', 'codex');
    let engine = engineWith({ dataDir });
    let id = '';
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      id = conv.id;
      const evs = watch(conv);
      conv.send('hold');
      await until(() => conv.status === 'working');
      conv.send('left by the reload');
      await until(() => (lastQueue(evs) || []).length === 1);
      conv.dispose();
    } finally { await engine.dispose(); }
    /* After a reload: the app-server stopped with the turn, and Codex kept the queue. */
    engine = engineWith({ dataDir });
    try {
      const again = await engine.session(id, { cwd: '/w' });
      const evs = watch(again);
      await again.history();
      await until(() => users(evs).includes('left by the reload') && evs.some((e) => e.type === 'turnEnd'));
      await wait(200);
      eq([sent('thread/queue/start').length, users(evs), evs.filter((e) => e.type === 'turnStart').length], [1, ['left by the reload'], 1],
        'opened again with no turn running, the conversation sends what Codex still has queued, as Codex\'s own page sends queued follow-ups after a reload');
      again.dispose();
    } finally { await engine.dispose(); }

    /* Stopped by the user, and then the window reloaded. */
    engine = engineWith({ dataDir });
    let stopped = '';
    let pausedAt = 0;
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      stopped = conv.id;
      const evs = watch(conv);
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      conv.send('left by the stop');
      await until(() => (lastQueue(evs) || []).length === 1);
      const before = Date.now();
      conv.abort();
      await holding;
      await until(() => conv.queued().paused === 'interrupted');
      pausedAt = JSON.parse(fs.readFileSync(path.join(dataDir, 'paused-queues.json'), 'utf8'))[stopped];
      eq([conv.queued().pausedAt === pausedAt, pausedAt >= before], [true, true], 'queued() gives the time the stop paused the queue, as paused-queues.json keeps it');
      conv.dispose();
    } finally { await engine.dispose(); }
    const startsBefore = sent('thread/queue/start').length;
    engine = engineWith({ dataDir });
    try {
      const again = await engine.session(stopped, { cwd: '/w' });
      const evs = watch(again);
      await again.history();
      await until(() => evs.some((e) => e.type === 'queue' && e.paused));
      await wait(200);
      eq([sent('thread/queue/start').length - startsBefore, again.queued().paused, again.queued().items.map((q) => q.text)], [0, 'interrupted', ['left by the stop']],
        'a queue the user\'s stop paused is still paused when the conversation opens again');
      eq(again.queued().pausedAt, pausedAt, 'with the time it was paused then');
      eq(await again.resumeQueue(), true, 'and Resume starts it');
      await until(() => users(evs).includes('left by the stop'));
      await wait(200);
      eq(users(evs), ['left by the stop'], 'which sends the message once');
      again.dispose();
    } finally { await engine.dispose(); }
    const paused = JSON.parse(fs.readFileSync(path.join(dataDir, 'paused-queues.json'), 'utf8'));
    eq([paused[stopped], paused[id]], [undefined, undefined], 'once both queues have run, paused-queues.json lists neither conversation');
  });

  await section('a queued message steered, stopped and opened again', async () => {
    let engine = engineWith();
    let id = '';
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      id = conv.id;
      const evs = watch(conv);
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      const later = conv.send('later');
      await until(() => (lastQueue(evs) || []).length === 1);
      eq(await conv.steerQueued(conv.queued().items[0].id), true, 'a queued message can be steered into the running turn');
      const steer = sent('turn/steer').pop() || {};
      eq([steer.input && steer.input[0].text, steer.clientUserMessageId, sent('thread/queue/delete').length, users(evs)],
        ['later', sent('thread/queue/add')[0].clientUserMessageId, 1, ['hold', 'later']], 'it goes into the turn under the id it was queued with, and then leaves Codex\'s queue');
      const order = requests().map((r) => r.method).filter((m) => m === 'turn/steer' || m === 'thread/queue/delete');
      eq(order, ['turn/steer', 'thread/queue/delete'], 'steered first, as Codex\'s panel does, so that a refused steer leaves it queued');
      await until(() => (lastQueue(evs) || []).length === 0);
      const left = conv.send('after the stop');
      await until(() => (lastQueue(evs) || []).length === 1);
      conv.abort();
      await holding;
      eq([(await later).turnId === (await holding).turnId, conv.queued().items.map((q) => q.text)], [true, ['after the stop']],
        'stopping the turn leaves the rest of the queue waiting in Codex, as Codex does');
      await until(() => evs.some((e) => e.type === 'queue' && e.paused));
      eq([conv.queued().paused, sent('thread/queue/start').length], ['interrupted', 0], 'and says the queue is paused because the user interrupted, starting nothing');
      conv.dispose();
      eq(await left, null, 'a window that closes resolves what it had queued with null');
    } finally { await engine.dispose(); }

    engine = engineWith();
    try {
      const again = await engine.session(id, { cwd: '/w' });
      const evs = watch(again);
      await again.history();
      await until(() => lastQueue(evs) !== null);
      eq(lastQueue(evs).map((q) => [q.text, q.mine]), [['after the stop', false]], 'a conversation opened again lists what Codex still has queued for it');
      eq(again.queued().items.length, 1, 'queued() too');
      const waiting = again.queued().items[0].id;
      eq(await again.steerQueued(waiting), true, 'with no turn running, steering it starts it');
      await until(() => evs.some((e) => e.type === 'turnEnd'));
      eq([sent('thread/queue/start').pop(), users(evs)], [{ threadId: id, queuedSubmissionId: waiting }, ['after the stop']], 'as Codex\'s own queue starts it');
      eq(['unqueue', 'editQueued', 'steerQueued', 'resumeQueue', 'clearQueue', 'editMessage', 'setGoal'].map((k) => again.remoteCalls.includes(k)).concat(again.remoteFields.includes('queued')), [true, true, true, true, true, true, true, true],
        'a window reaches these through the conversation host');
      again.dispose();
    } finally { await engine.dispose(); }

    engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      const one = conv.send('queued one');
      const two = conv.send('queued two');
      await until(() => (lastQueue(evs) || []).length === 2);
      conv.abort();
      await holding;
      await until(() => conv.queued().paused === 'interrupted');
      eq(await conv.resumeQueue(), true, 'Resume starts the paused queue again');
      const [a, b] = [await one, await two];
      /* Codex's queue list comes in a notification of its own, which may follow the last turn's end. */
      await until(() => !conv.queued().items.length);
      eq([sent('thread/queue/start').pop(), users(evs), a && a.reason, b && b.reason, conv.queued()], [{ threadId: conv.id }, ['hold', 'queued one', 'queued two'], 'endTurn', 'endTurn', { items: [] }],
        'Codex runs the queued messages one turn each, and the queue is no longer paused');
      const holding2 = conv.send('hold');
      await until(() => conv.status === 'working');
      const three = conv.send('queued three');
      const four = conv.send('queued four');
      await until(() => (lastQueue(evs) || []).length === 2);
      eq([await conv.clearQueue(), await three, await four, conv.queued().items], [2, null, null, []], 'the queue can be emptied, each message\'s send() resolving with null');
      await release(conv);
      await holding2;
      conv.dispose();
    } finally { await engine.dispose(); }

    engine = engineWith({ settings: { followUpQueueMode: 'steer' } });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      const a = conv.send('steered by the setting');
      await until(() => sent('turn/steer').some((x) => x.input[0].text === 'steered by the setting'));
      const b = conv.send('queued for once', { followUp: 'queue' });
      await until(() => (lastQueue(evs) || []).length === 1);
      eq([users(evs), conv.queued().items.map((q) => q.text)], [['hold', 'steered by the setting'], ['queued for once']],
        'with the setting at steer, a follow-up goes into the turn, and one sent the other way for once is queued');
      await release(conv);
      await Promise.all([holding, a, b]);
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a fork', async () => {
    let engine = engineWith();
    let forkId = '';
    let sourceId = '';
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-mini' });
      sourceId = conv.id;
      const evs = watch(conv);
      await conv.setOption('effort', 'low');
      await conv.send('one');
      await conv.send('two');
      const [a] = evs.filter((e) => e.type === 'turnStart').map((e) => e.turnId);
      const branch = await conv.forkThrough(a);
      const asked = sent('thread/fork').pop() || {};
      eq([asked.model, asked.config && asked.config.model_reasoning_effort], ['gpt-mini', 'low'],
        'a fork from a reply runs with the source\'s model and effort: Codex would give it config.toml\'s');
      await engine.forkSession(conv.id);
      const whole = sent('thread/fork').pop() || {};
      eq([whole.model, whole.config && whole.config.model_reasoning_effort], ['gpt-mini', 'low'], 'so does a copy of the whole conversation');
      forkId = branch.id;
      conv.dispose();

      const opened = await engine.session(forkId, { cwd: '/w' });
      const effort = (opened.options().find((o) => o.id === 'effort') || {}).value;
      eq([opened.getModel(), effort], ['codex/gpt-mini', 'low'], 'the fork opens with them');
      const replay = await opened.history();
      const mark = replay.filter((e) => e.type === 'other' && e.kind === 'forkedFrom');
      eq(mark.map((m) => [m.title, m.text, m.detail.sourceId, m.id]), [['Continued from chat', 'one', sourceId, `forkedFrom:${sourceId}`]],
        'its history ends with the row that names the conversation it was forked from');
      eq(replay[replay.length - 1].kind, 'forkedFrom', 'after the history it took over');
      await opened.send('three');
      opened.dispose();
    } finally { await engine.dispose(); }

    engine = engineWith();
    try {
      const again = await engine.session(forkId, { cwd: '/w' });
      const replay = await again.history();
      const at = replay.findIndex((e) => e.type === 'other' && e.kind === 'forkedFrom');
      const next = replay.slice(at + 1).find((e) => e.type === 'userMessage');
      eq(at, -1, 'opened again by an engine that did not make the fork, it has no such row, as Codex\'s panel keeps it only where the fork was made');
      eq(replay.filter((e) => e.type === 'userMessage').map((e) => e.text), ['one', 'three'], 'and its history is the one taken over and its own');
      again.dispose();
      const s = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await s.send('alpha');
      const ownFork = await engine.forkSession(s.id);
      eq([ownFork.title, (sent('thread/name/set').pop() || {}).name], [`${s.title} (2)`, `${s.title} (2)`], 'a copy of the whole conversation is named after its source as Codex\'s panel names a fork');
      await s.send('beta');
      const forkOpened = await engine.session(ownFork.id, { cwd: '/w' });
      await forkOpened.send('gamma');
      const r2 = await forkOpened.reload();
      const at2 = r2.findIndex((e) => e.type === 'other' && e.kind === 'forkedFrom');
      const before = r2.slice(0, at2).filter((e) => e.type === 'userMessage').map((e) => e.text);
      const after = r2.slice(at2 + 1).filter((e) => e.type === 'userMessage').map((e) => e.text);
      eq([before, after], [['alpha'], ['gamma']], 'the row stands between the history taken over and the fork\'s own turns');
      const held = await engine.readHistory(ownFork.id);
      eq(held.filter((e) => e.kind === 'forkedFrom').length, 1, 'and in a replay of the fork opened elsewhere');
      const plain = await engine.readHistory(sourceId);
      eq(plain.filter((e) => e.kind === 'forkedFrom').length, 0, 'a conversation that is not a fork has no such row');
      forkOpened.dispose();
      s.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a conversation with no folder', async () => {
    const NO_FOLDER = 'Please open a folder or workspace to continue';
    const store = tmp('codex-conv-no-folder');
    const engine = engineWith({ storageDir: store });
    let again = null;
    try {
      const conv = await engine.createSession('', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const id = conv.id;
      eq([/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id), conv.cwd, conv.getModel(), conv.sendBlocked(), sent('thread/start').length],
        [true, '', 'codex/gpt-test', NO_FOLDER, 0],
        'with no folder open a conversation is made, with an id of the shape of Codex\'s, as Codex\'s page opens one; no thread is started, and it says why it sends nothing');
      const r = await conv.send('hello');
      eq([r && r.type, r && r.reason, r && r.error && r.error.kind, r && r.error && r.error.message, r && r.error && r.error.noFolder],
        ['turnEnd', 'error', 'unavailable', NO_FOLDER, true], 'a message sent from it is refused with the words Codex\'s page says then');
      eq([await conv.sendNotice('[Agent Tower] a note'), await conv.send('/compact').then((x) => x && x.error && x.error.noFolder)], [null, true], 'as are a notice and /compact');
      eq([evs.filter((e) => e.type === 'userMessage' || e.type === 'turnStart').length, sent('turn/start').length, sent('thread/compact/start').length], [0, 0, 0],
        'none of them reaches Codex or the page\'s log');
      eq(requests().filter((q) => q.params && q.params.threadId === id && !/\/(get|list|read)$/.test(q.method)).map((q) => q.method), [],
        'Codex is asked nothing for it beyond what the engine\'s parts read of any conversation');
      eq(await engine.owns(id), true, 'the engine owns its id');
      conv.dispose();
      await engine.dispose();
      again = engineWith({ storageDir: store });
      const back = await again.session(id, {});
      eq([back.id, back.cwd, back.sendBlocked(), sent('thread/start').length, sent('thread/resume').length, (await back.send('hello again')).error.noFolder],
        [id, '', NO_FOLDER, 0, 0, true],
        'opened again by an engine that restarted, as the tab VS Code restores once the window\'s first folder is added, it is the same conversation, still with no folder and still refusing, as Codex\'s page goes on refusing in that tab');
      back.dispose();
      const inFolder = await again.createSession('/w', { model: 'codex/gpt-test' });
      eq([(sent('thread/start').pop() || {}).cwd, inFolder.sendBlocked()], ['/w', ''], 'with a folder one is started there, and sends');
      inFolder.dispose();
    } finally { await engine.dispose(); if (again) await again.dispose(); }
  });

  await section('editing a sent message', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      await conv.send('one');
      await conv.send('two', { images: [{ mediaType: 'image/png', data: 'AAAA' }] });
      await conv.send('# Context from my IDE setup:\n\n## My request:\nthree');
      const turns = evs.filter((e) => e.type === 'turnStart').map((e) => e.turnId);
      const n = evs.length;
      const end = await conv.editMessage(`u-${turns[1]}`, 'two, changed');
      const after = evs.slice(n).filter((e) => e.type === 'rewound' || e.type === 'userMessage');
      eq(sent('thread/revert').pop(), { threadId: conv.id, beforeTurnId: turns[1] }, 'Codex drops that message\'s turn and every later one, as Codex\'s panel edits a message');
      eq(after.slice(0, 2).map((e) => [e.type, e.messageId || e.text]), [['rewound', `u-${turns[1]}`], ['userMessage', 'two, changed']],
        'the page is told to drop them too, and the message comes again with its new words');
      const start = sent('turn/start').pop() || {};
      eq([start.turnTrigger, start.input.map((c) => c.type), start.input[0].text, end && end.reason], ['edit_user_message', ['text', 'image'], 'two, changed', 'endTurn'],
        'it goes as a turn of trigger edit_user_message, keeping the image it carried');
      const replay = await conv.history();
      eq(replay.filter((e) => e.type === 'userMessage').map((e) => e.text), ['one', 'two, changed'], 'and the conversation read again has the edited message in place of the later ones');
      const last = evs.filter((e) => e.type === 'turnStart').pop().turnId;
      await conv.send('three');
      const third = evs.filter((e) => e.type === 'turnStart').pop().turnId;
      await conv.editMessage(`u-${third}`, 'three again');
      eq((sent('turn/start').pop() || {}).input[0].text, 'three again', 'a message of plain words is replaced whole');
      void last;
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      let refused = '';
      try { await conv.editMessage(`u-${third}`, 'no'); } catch (e) { refused = e.message; }
      eq([refused, sent('thread/revert').length], ['Cannot edit a message while a turn is in progress.', 2], 'no message is edited while a turn runs');
      await release(conv);
      await holding;
      const { editedInput } = require(path.join(dir, 'conversation.js'));
      eq(editedInput([{ type: 'text', text: '# Context\n## My request:\nold', text_elements: [{ x: 1 }] }, { type: 'mention', name: 'a', path: '/a' }], 'new'),
        [{ type: 'text', text: '# Context\n## My request:\nnew', text_elements: [] }, { type: 'mention', name: 'a', path: '/a' }],
        'what comes before "## My request:" stays, as Codex\'s panel keeps the context a message carried');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('the rows for a changed or rerouted model', async () => {
    const engine = engineWith();
    try {
      const fresh = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const freshEvs = watch(fresh);
      await fresh.setModel('codex/gpt-mini');
      await fresh.send('first');
      eq(freshEvs.filter((e) => e.kind === 'modelChanged').length, 0, 'a model picked before the first turn is no change');
      fresh.dispose();

      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      await conv.send('one');
      await conv.setModel('codex/gpt-mini');
      await conv.send('two');
      const row = evs.find((e) => e.kind === 'modelChanged');
      const at = evs.indexOf(row);
      eq([row && row.title, row && row.text, row && row.detail, evs[at + 1] && evs[at + 1].type, evs[at + 1] && evs[at + 1].text],
        ['Model changed from GPT Test to GPT Mini.', 'Switching models mid-chat may affect response quality and compact context', { fromModel: 'gpt-test', toModel: 'gpt-mini' }, 'userMessage', 'two'],
        'the next turn says the model changed, above its message, with the names model/list gives, as Codex\'s panel says it');
      await conv.send('three');
      eq(evs.filter((e) => e.kind === 'modelChanged').length, 1, 'once');
      await conv.setModel('codex/gpt-other');
      await conv.setModel('codex/gpt-mini');
      await conv.send('four');
      eq(evs.filter((e) => e.kind === 'modelChanged').length, 1, 'a model changed and changed back is no change');
      await conv.send('reroute');
      const r = evs.find((e) => e.type === 'other' && e.kind === 'model/rerouted');
      eq([r && r.title, r && r.text, r && r.detail], ['Your request was routed to GPT-safer.',
        'Heads up, your request was re-routed to reduce cyber-abuse risk.\nThink this is a mistake? Request a review at chatgpt.com/cyber or report via /feedback',
        { fromModel: 'gpt-mini', toModel: 'gpt-safer', reason: 'highRiskCyberActivity' }], 'a request Codex routes to another model says so, as Codex\'s panel does');
      conv.dispose();
    } finally { await engine.dispose(); }
    const { isUpgrade } = require(path.join(dir, 'conversation.js'));
    eq([isUpgrade('gpt-5.5', 'gpt-6'), isUpgrade('gpt-6-luna', 'gpt-6-sol'), isUpgrade('gpt-6.2-sol', 'gpt-6.1-sol'), isUpgrade('gpt-6-sol', 'gpt-6-luna'), isUpgrade('gpt-5.5', 'o3'), isUpgrade('gpt-6.1-terra', 'gpt-6.1-sol')],
      [true, true, false, false, false, true], 'a later version of the family, or a higher tier of it, is an upgrade, which Codex\'s panel does not call a change');
  });

  await section('/review and /init', async () => {
    const repo = tmp('codex-conv-repo');
    fs.mkdirSync(path.join(repo, '.git'));
    fs.writeFileSync(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    const plain = tmp('codex-conv-plain');
    let engine = engineWith();
    try {
      const conv = await engine.createSession(repo, { model: 'codex/gpt-test' });
      eq(conv.commands().map((c) => c.name), ['compact', 'review', 'init'], 'in a git repository a conversation offers /review and /init, as Codex\'s panel does');
      const other = await engine.createSession(plain, { model: 'codex/gpt-test' });
      eq(other.commands().map((c) => c.name), ['compact', 'init'], 'outside one, /init alone');
      const inHome = await engine.createSession(home, { model: 'codex/gpt-test' });
      eq(inHome.commands().map((c) => c.name), ['compact'], 'and in the home folder neither');
      const evs = watch(conv);
      await conv.send('/review');
      const start = sent('turn/start').pop() || {};
      const text = start.input[0].text;
      eq([start.turnTrigger, start.collaborationMode, text.startsWith('## Code review guidelines:\n# Review Guidelines'), text.endsWith('## My request:\nPlease review my uncommitted changes'), text.length],
        ['code_review', null, true, true, 3221], '/review sends Codex\'s panel\'s review of the uncommitted changes, as a code_review turn in this conversation');
      eq(evs.filter((e) => e.type === 'userMessage').map((e) => [e.text, e.review]), [['Please review my uncommitted changes', true]], 'shown as its request, marked as a review');
      const replay = await conv.reload();
      eq(replay.filter((e) => e.type === 'userMessage').map((e) => [e.text, e.review]), [['Please review my uncommitted changes', true]], 'and so when read again');
      const ended = await conv.send('/review main');
      eq([ended && ended.reason, ended && ended.error && ended.error.message], ['error', 'Failed to resolve a merge base between HEAD and main.'],
        'a base branch git cannot find a merge base for is said so, sending nothing');

      await conv.send('/init');
      eq((sent('turn/start').pop() || {}).input[0].text.startsWith('Generate a file named AGENTS.md that serves as a contributor guide for this repository.'), true,
        '/init asks Codex to write an AGENTS.md, in the words of Codex\'s panel');
      fs.writeFileSync(path.join(repo, 'AGENTS.md'), '# Repository Guidelines\n');
      const n = sent('turn/start').length;
      eq(await conv.send('/init'), null, 'with one there already');
      eq([sent('turn/start').length - n, (evs.filter((e) => e.type === 'toast').pop() || {}).text, evs.filter((e) => e.kind === 'init').length],
        [0, 'AGENTS.md already exists here. Skipping /init to avoid overwriting it', 0], 'nothing is sent and a passing note says why, not a row');
      [conv, other, inHome].forEach((c) => c.dispose());
    } finally { await engine.dispose(); }

    engine = engineWith({ settings: { reviewDelivery: 'detached' } });
    try {
      const conv = await engine.createSession(repo, { model: 'codex/gpt-test', effort: 'high' });
      const evs = watch(conv);
      const n = sent('thread/start').length;
      eq(await conv.send('/review'), null, 'with reviewDelivery at detached');
      const made = sent('thread/start').slice(n);
      const row = evs.find((e) => e.kind === 'review');
      eq([made.length, made[0] && made[0].threadSource, made[0] && made[0].cwd, row && row.title, row && typeof row.detail.sessionId], [1, 'code_review', repo, 'Code review started in a new chat', 'string'],
        'the review starts in a new conversation of its own, as Codex\'s panel starts a detached one, and a row names it for the page to open');
      await until(() => sent('turn/start').some((x) => x.threadId === row.detail.sessionId));
      eq((sent('turn/start').find((x) => x.threadId === row.detail.sessionId) || {}).turnTrigger, 'code_review', 'it runs there');
      eq((sent('turn/start').find((x) => x.threadId === row.detail.sessionId) || {}).effort, 'high', 'with the effort, as with the model, of the conversation it was asked for in');
      eq(evs.filter((e) => e.type === 'userMessage').length, 0, 'and nothing of it in this one');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('the reader\'s time zone with each message', async () => {
    let engine = engineWith({ settings: { timeZone: 'Pacific/Honolulu' } });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await conv.send('one');
      const ctx = (sent('turn/start').pop() || {}).additionalContext || {};
      const entry = ctx.codex_apps_client_time_context || {};
      eq([entry.kind, /^<timezone>Pacific\/Honolulu<\/timezone>\n<current_date>\d{4}-\d{2}-\d{2}<\/current_date>\nUse this client time context for user-facing dates, times, and schedules instead of the execution host's timezone and current date\.$/.test(entry.value)],
        ['application', true], 'each message tells Codex the reader\'s time zone and date there, as Codex\'s panel\'s client time context does');
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      const steered = conv.send('more', { followUp: 'steer', ideContext: '# Context from my IDE setup:\n' });
      await until(() => sent('turn/steer').length > 0);
      eq(Object.keys((sent('turn/steer').pop() || {}).additionalContext || {}).sort(), ['codex_apps_client_time_context', 'ide_context'], 'a message steered into a turn too, beside the IDE\'s context');
      await release(conv);
      await Promise.all([holding, steered]);
      conv.dispose();
    } finally { await engine.dispose(); }
    engine = engineWith({ settings: { tellTimeZone: false, timeZone: 'Pacific/Honolulu' } });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await conv.send('one');
      const entry = ((sent('turn/start').pop() || {}).additionalContext || {}).codex_apps_client_time_context || {};
      eq([entry.kind, String(entry.value || '').split('\n')[0]], ['application', '<timezone>Pacific/Honolulu</timezone>'],
        'with the plugin\'s sentence about the time zone turned off, as in the Interface token mode, each message still gives the client time context, as Codex\'s panel gives it whatever the settings');
      conv.dispose();
    } finally { await engine.dispose(); }
    const { clientTimeText } = require(path.join(dir, 'conversation.js'));
    const at = new Date('2026-12-14T01:30:00Z');
    eq([clientTimeText('Pacific/Honolulu', at).split('\n').slice(0, 2), clientTimeText('Nowhere/Here', at).split('\n').slice(0, 2)],
      [['<timezone>Pacific/Honolulu</timezone>', '<current_date>2026-12-13</current_date>'], ['<timezone>Etc/UTC</timezone>', '<current_date>2026-12-14</current_date>']],
      'the date is the one in the reader\'s zone, and a zone that is not known is Etc/UTC, as in Codex\'s panel');
  });

  await section('a goal changed from the conversation', async () => {
    const goals = path.join(tmp('codex-conv-goals'), 'goals.json');
    fs.writeFileSync(goals, '{}');
    const engine = engineWith({ extras: [goalsFake], env: { FAKE_CODEX_GOALS: goals } });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      await conv.send('one');
      const g = await conv.setGoal({ objective: 'Keep the tests green', status: 'active' });
      await until(() => evs.some((e) => e.type === 'goal'));
      const ev = evs.filter((e) => e.type === 'goal').pop();
      eq([g.status, g.objective, ev.goal && ev.goal.objective, conv.goal().status], ['active', 'Keep the tests green', 'Keep the tests green', 'active'],
        'a goal set from the conversation comes back as a goal event, for the page\'s goal bar');
      await conv.pauseGoal();
      await until(() => (evs.filter((e) => e.type === 'goal').pop().goal || {}).status === 'paused');
      eq(evs.filter((e) => e.type === 'goal').pop().goal.status, 'paused', 'pausing it too');
      await conv.setGoal({ objective: 'Keep every test green', status: 'active' });
      eq([conv.goal().objective, conv.goal().status], ['Keep every test green', 'active'], 'an edited goal is active again, as Codex\'s panel saves one');
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      conv.abort();
      await holding;
      const order = methods().filter((m) => m === 'thread/goal/set' || m === 'turn/interrupt').slice(-2);
      eq([order, (sent('thread/goal/set').pop() || {}).status], [['thread/goal/set', 'turn/interrupt'], 'paused'],
        'stopping the turn pauses the active goal first, as Codex\'s panel does, so that Codex does not start the next turn toward it');
      await conv.clearGoal();
      await until(() => evs.filter((e) => e.type === 'goal').pop().goal === null);
      eq(conv.goal(), null, 'and a cleared goal is a goal event of null');
      conv.dispose();
    } finally { await engine.dispose(); }
  });
};
