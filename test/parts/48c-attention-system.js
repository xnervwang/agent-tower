// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Notifications of the operating system (agentTower.systemNotifications, src/attention.js and src/system-notices.js):
 * none with the setting off or while any window has the focus, where the focused window's own notification goes on as
 * before; one window alone puts each up, through a page that said its permission is 'granted'; Claude Code's words for
 * each agent; taken down once a window has the focus or the conversation moved on; a click opens the conversation.
 * The page's side (chat/media/system-notices.js) is checked here too, with a stand-in Notification, as are the places
 * that load it on every chat page and on the Conversations list.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');
const fake = require('../fake-vscode');

const waiting = (id, title) => ({ sessionId: id, title, cwd: '/w', state: 'prompt', activity: 'waiting', running: true });
const working = (id, title) => ({ sessionId: id, title, cwd: '/w', state: 'working', activity: 'working', running: true });
const finished = (id, title, more = {}) => Object.assign({ sessionId: id, title, cwd: '/w', state: 'unread', activity: 'stopped', unseen: true, running: true }, more);

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  /* Each block runs on its own, so that one that throws, as on a build without these files, fails alone. */
  const block = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name}: ${(e && e.stack) || e}`); } };
  const need = (file) => require(path.join(root, file));
  const settle = (ms = 25) => new Promise((r) => setTimeout(r, ms));

  /* ── the words ── */
  await block('the words', () => {
    const at = need('src/attention.js');
    const n = (it) => { const x = at.systemNotice(Object.assign({ key: 'k', sourceId: 's', sessionId: 'id1' }, it)); return [x.title, x.body]; };
    eq([n({ kind: 'waiting', title: 'Fix the build', source: 'Claude Code' }), n({ kind: 'finished', title: 'Fix the build', source: 'Claude Code' }),
      n({ kind: 'finished', title: 'Fix the build', source: 'Claude Code', failed: { at: 1, error: 'boom' } })],
    [['Fix the build', 'Claude needs your answer.'], ['Fix the build', 'Claude is ready for your next message.'], ['Fix the build', 'Claude Code stopped unexpectedly.']],
    'a Claude Code conversation gets Claude Code\'s own words: needs your answer, ready for your next message, stopped unexpectedly');
    eq([n({ kind: 'waiting', title: 'A', source: 'Codex' }), n({ kind: 'finished', title: 'B', source: 'OpenCode' }), n({ kind: 'waiting', title: 'C', source: 'Antigravity' }),
      n({ kind: 'finished', title: 'D', source: 'Antigravity', failed: { at: 1, error: 'x' } })],
    [['A', 'Codex needs your answer.'], ['B', 'OpenCode is ready for your next message.'], ['C', 'Antigravity needs your answer.'], ['D', 'Antigravity stopped unexpectedly.']],
    'Codex, OpenCode and Antigravity get the same words with their own names');
    const long = 'Rewrite the importer so that it reads both the old and the new storage formats without a migration';
    const cut = at.systemNotice({ key: 'k', sourceId: 's', sessionId: 'id1', kind: 'waiting', title: long, source: 'Codex' }).title;
    eq([cut, Array.from(cut).length <= at.SYSTEM_TITLE, n({ kind: 'waiting', title: 'id1', source: 'Codex' })[0], n({ kind: 'waiting', title: '\u23F3 Temp \u202Eturn', source: 'OpenCode' })[0]],
      ['Rewrite the importer so that it reads both the old and the…', true, 'Codex', 'Temp turn'],
      'the title is cut at a word to at most 60 characters, is the agent\'s name for a conversation with no title, and drops marks and direction controls');
  });

  /* ── which window, when ── */
  await block('which window puts one up', async () => {
    const at = need('src/attention.js');
    const dir = path.join(tmp('shared'), 'attention');
    let clock = 7000000;
    const settings = { enabled: true, finished: true, waiting: true, system: false };
    /* `ready`: a page of the window said 'granted'. */
    const make = (name, { focused = false, here = [], ready = true } = {}) => {
      const w = { focused, here, ready, shown: [], up: [], down: [] };
      const system = { ready: () => w.ready, show: (n) => { w.up.push(n); return true; }, close: (tags) => { w.down.push(...tags); } };
      w.att = at.createAttention({ dir, windowId: `${name}-00000000`, now: () => clock, focused: () => w.focused,
        shownHere: (it) => w.here.includes(it.sessionId), settings: () => settings, warmupMs: 0, batchMs: 10, system,
        show: (text) => { w.shown.push(text); } });
      return w;
    };
    const all = [];
    const round = async () => { for (const w of all) w.att.refresh(); await settle(); for (const w of all) w.att.refresh(); await settle(); for (const w of all) w.att.refresh(); };
    const a = make('a', { here: ['f1'] }), b = make('b', { here: ['f1'] });
    all.push(a, b);
    const four = (cs) => [{ sourceId: 'claude-code', label: 'Claude Code', conversations: cs.filter((c) => c.agent === 'claude') },
      { sourceId: 'codex', label: 'Codex', conversations: cs.filter((c) => !c.agent || c.agent === 'codex') },
      { sourceId: 'opencode', label: 'OpenCode', conversations: cs.filter((c) => c.agent === 'opencode') },
      { sourceId: 'antigravity', label: 'Antigravity', conversations: cs.filter((c) => c.agent === 'antigravity') }];
    const ups = () => [a.up.splice(0).map((n) => `a ${n.title}: ${n.body}`), b.up.splice(0).map((n) => `b ${n.title}: ${n.body}`)];
    a.att.publish(four([working('w1', 'Waits first')]));
    await round();

    a.att.publish(four([waiting('w1', 'Waits first')]));
    await round();
    eq([ups(), a.shown.length + b.shown.length], [[[], []], 0], 'with the setting off, no notification of the operating system, and none in a window while none has the focus');

    settings.system = true;
    a.att.publish(four([working('w1', 'Waits first')]));
    await round();
    a.att.publish(four([waiting('w1', 'Waits first')]));
    await round();
    eq([ups(), a.shown.length + b.shown.length], [[['a Waits first: Codex needs your answer.'], []], 0],
      'turned on, with no window focused, one window alone puts it up: the one whose file sorts first of those whose page can');
    const file = JSON.parse(fs.readFileSync(path.join(dir, 'a-00000000.json'), 'utf8'));
    eq([file.notifier, file.focused === true], [true, false], 'each window marks its file as one that can put one up, and not as focused');

    a.att.publish(four([working('w1', 'Waits first')]));
    await round();
    eq([a.down, b.down], [[JSON.stringify(['codex', 'w1'])], []], 'the conversation moving on takes its notification down again');
    a.down.length = 0;

    a.att.publish(four([waiting('w1', 'Waits first')]));
    await round();
    ups();
    b.focused = true;
    await round();
    eq([a.down, b.shown.splice(0)], [[JSON.stringify(['codex', 'w1'])], ['"Waits first" is waiting for you.']],
      'a window getting the focus takes it down, the focused window marking its file, and that window shows what it kept, as it would without the setting');
    eq(JSON.parse(fs.readFileSync(path.join(dir, 'b-00000000.json'), 'utf8')).focused, true, 'the focused window marks its file so');

    a.att.publish(four([waiting('w1', 'Waits first'), working('w2', 'Waits while one is focused')]));
    await round();
    a.att.publish(four([waiting('w1', 'Waits first'), waiting('w2', 'Waits while one is focused')]));
    await round();
    eq([ups(), b.shown.splice(0)], [[[], []], ['"Waits while one is focused" is waiting for you.']],
      'while a window has the focus, none is put up and that window shows its own notification as before');

    b.focused = false;
    a.ready = false;
    await round();
    a.att.publish(four([waiting('w1', 'Waits first'), waiting('w2', 'Waits while one is focused'), working('w3', 'Waits with b able')]));
    await round();
    a.att.publish(four([waiting('w1', 'Waits first'), waiting('w2', 'Waits while one is focused'), waiting('w3', 'Waits with b able')]));
    await round();
    eq(ups(), [[], ['b Waits with b able: Codex needs your answer.']], 'a window whose pages cannot put one up leaves it to the next one that can');
    b.ready = false;
    await round();
    a.att.publish(four([working('w4', 'Waits with none able')]));
    await round();
    a.att.publish(four([waiting('w4', 'Waits with none able')]));
    await round();
    eq(ups(), [[], []], 'with no page anywhere that said its permission is granted, none is put up');
    a.ready = true;
    b.ready = true;
    await round();

    /* Every agent: each conversation once, in its own words. */
    const cs = [working('c1', 'Claude waits'), Object.assign(working('c2', 'Codex waits'), { agent: 'codex' }), Object.assign(working('c3', 'OpenCode finishes'), { agent: 'opencode' }),
      Object.assign(working('c4', 'Antigravity waits'), { agent: 'antigravity' })];
    cs[0].agent = 'claude';
    a.here = ['c3'];
    a.att.publish(four(cs));
    await round();
    a.att.publish(four([Object.assign(waiting('c1', 'Claude waits'), { agent: 'claude' }), Object.assign(waiting('c2', 'Codex waits'), { agent: 'codex' }),
      Object.assign(finished('c3', 'OpenCode finishes'), { agent: 'opencode' }), Object.assign(waiting('c4', 'Antigravity waits'), { agent: 'antigravity' })]));
    await round();
    clock += at.STABLE_MS;
    await round();
    const got = ups();
    eq([got[0].sort(), got[1]], [['a Antigravity waits: Antigravity needs your answer.', 'a Claude waits: Claude needs your answer.', 'a Codex waits: Codex needs your answer.',
      'a OpenCode finishes: OpenCode is ready for your next message.'], []],
    'conversations of all four agents get one each, once, a stop with an unread reply among them, though a window shows it in a tab');

    a.att.publish(four([Object.assign(working('c5', 'Finishes unshown'), { agent: 'codex' })]));
    await round();
    a.att.publish(four([Object.assign(finished('c5', 'Finishes unshown'), { agent: 'codex' })]));
    await round();
    clock += at.STABLE_MS;
    await round();
    eq(ups(), [[], []], 'a stop no window shows gets none, as it gets no notification in a window');

    a.att.dispose();
    all.splice(0, 1);
    clock += at.STALE_MS;
    b.att.refresh();
    a.here = [];
    b.att.publish(four([working('w6', 'After a left')]));
    await round();
    b.att.publish(four([waiting('w6', 'After a left')]));
    await round();
    eq(ups()[1], ['b After a left: Codex needs your answer.'], 'once the first window has gone, the next one puts them up');
    b.att.dispose();
  });

  /* ── the pages ── */
  await block('the registry and a page', () => {
    const sys = need('src/system-notices.js');
    const logged = [];
    const reg = sys.createRegistry({ log: (l) => logged.push(l) });
    const page = (from) => {
      const p = { from, got: [], listeners: [], alive: true };
      p.webview = { onDidReceiveMessage: (fn) => { p.listeners.push(fn); return { dispose: () => { p.listeners = p.listeners.filter((x) => x !== fn); } }; } };
      p.say = (m) => { for (const fn of p.listeners) fn(m); };
      p.stop = sys.link(reg, { post: (m) => p.got.push(m), webview: p.webview, alive: () => p.alive, from });
      return p;
    };
    const one = page('one');
    eq([one.got.map((m) => m.type), reg.ready()], [['systemNoticeAsk'], false], 'a page linked is asked its permission, and counts for nothing until it says');
    one.say({ type: 'systemNoticePermission', permission: 'denied' });
    eq([reg.ready(), reg.show({ tag: 't1', title: 'T', body: 'B', sourceId: 's', sessionId: 'x' })], [false, false], 'a page whose permission is not granted puts up none');
    one.say({ type: 'systemNoticePermission', permission: 'granted' });
    one.got.length = 0;
    eq([reg.ready(), reg.show({ tag: 't1', title: 'T', body: 'B', sourceId: 's', sessionId: 'x' }), one.got], [true, true, [{ type: 'systemNotice', tag: 't1', title: 'T', body: 'B' }]],
      'once it says granted, a notification goes to it with its title and words');
    const two = page('two');
    two.say({ type: 'systemNoticePermission', permission: 'granted' });
    two.got.length = 0;
    reg.show({ tag: 't2', title: 'U', body: 'C', sourceId: 's', sessionId: 'y' });
    eq([one.got.length, two.got.map((m) => m.tag)], [1, ['t2']], 'with two, the page linked last puts it up, and only it');
    two.alive = false;
    reg.show({ tag: 't3', title: 'V', body: 'D', sourceId: 's', sessionId: 'z' });
    eq([one.got.map((m) => m.tag), two.got.length], [['t1', 't3'], 1], 'a page that is not there now, as the Conversations list out of view, is passed over');
    const clicked = [];
    reg.onClick((n) => clicked.push([n.sourceId, n.sessionId]));
    two.say({ type: 'systemNoticeClicked', tag: 't3' });
    one.say({ type: 'systemNoticeClicked', tag: 't3' });
    eq(clicked, [['s', 'z']], 'a click opens the conversation of that notification, told only by the page that put it up');
    one.got.length = 0;
    reg.close(['t1']);
    eq(one.got, [{ type: 'systemNoticeClose', tags: ['t1'] }], 'close takes it down on the page that put it up');
    one.got.length = 0;
    reg.show({ tag: 't4', title: 'W', body: 'E', sourceId: 's', sessionId: 'w' });
    one.got.length = 0;
    one.stop();
    eq([one.got, reg.ready(), reg.pages().map((p) => p.from)], [[{ type: 'systemNoticeClose', tags: ['t4'] }], false, ['two']],
      'a page that goes takes down what it has up and is no longer one to use');
    one.got.length = 0;
    reg.ask();
    eq([one.got.length, two.got.slice(-1)], [0, [{ type: 'systemNoticeAsk' }]], 'ask() asks every page still linked');
  });

  await block('the page side', () => {
    const page = need('chat/media/system-notices.js');
    const made = (permission) => {
      const out = { posted: [], listeners: [], shown: [], closed: [] };
      class Note {
        constructor(title, opts) { this.title = title; this.opts = opts; out.shown.push(this); }
        close() { out.closed.push(this.opts.tag); }
      }
      Note.permission = permission;
      out.root = { Notification: Note, focus() { out.focused = true; }, addEventListener() {} };
      out.api = page.follow({ post: (m) => out.posted.push(m), listen: (fn) => out.listeners.push(fn), root: out.root });
      out.say = (m) => { for (const fn of out.listeners) fn(m); };
      return out;
    };
    const p = made('granted');
    eq(p.posted, [{ type: 'systemNoticePermission', permission: 'granted' }], 'a page says its permission as it starts');
    p.posted.length = 0;
    p.say({ type: 'systemNotice', tag: 'k1', title: 'Fix the build', body: 'Claude needs your answer.' });
    eq([p.shown.map((n) => [n.title, n.opts.body, n.opts.tag]), p.posted], [[['Fix the build', 'Claude needs your answer.', 'k1']], [{ type: 'systemNoticeShown', tag: 'k1', shown: true, permission: 'granted' }]],
      'told to, it puts up the browser\'s Notification with the title and words, tagged with its conversation');
    p.posted.length = 0;
    p.shown[0].onclick();
    eq([p.posted, p.closed, p.focused], [[{ type: 'systemNoticeClicked', tag: 'k1' }], ['k1'], true], 'a click takes it down and says which it was');
    p.say({ type: 'systemNotice', tag: 'k2', title: 'B', body: 'C' });
    p.say({ type: 'systemNoticeClose', tags: ['k2'] });
    eq(p.closed, ['k1', 'k2'], 'and it takes one down when the core says so');
    p.root.Notification.permission = 'denied';
    p.posted.length = 0;
    p.say({ type: 'systemNotice', tag: 'k3', title: 'D', body: 'E' });
    eq([p.shown.length, p.posted], [2, [{ type: 'systemNoticeShown', tag: 'k3', shown: false, permission: 'denied' }]],
      'with any permission but granted it puts none up, and says so');
    p.posted.length = 0;
    p.say({ type: 'systemNoticeAsk' });
    eq(p.posted, [{ type: 'systemNoticePermission', permission: 'denied' }], 'asked, it says its permission again');
    const none = page.follow({ post: () => {}, listen: () => {}, root: {} });
    eq(none.permission(), 'unsupported', 'a page with no Notification says unsupported');
  });

  await block('where the page side is loaded', () => {
    const files = need('chat/src/ui/page-files.js');
    const list = (files.SCRIPTS || []).map((f) => f[1]);
    eq([list.includes('system-notices.js'), list.indexOf('system-notices.js') < list.indexOf('chat.js')], [true, true],
      'every chat page, of whichever agent, loads it, before chat.js');
    const view = need('src/session-list-view.js');
    const html = view.pageHtml({ js: 'P.js', css: 'P.css', rowJs: 'R.js', rowCss: 'R.css', noticesJs: 'N.js', csp: 'c', nonce: 'n' });
    eq([html.indexOf('src="N.js"') > 0, html.indexOf('src="N.js"') < html.indexOf('src="P.js"'), fs.existsSync(path.join(root, ...view.NOTICES))], [true, true, true],
      'the Conversations list loads it too, before its own script');
    /* The text of what chat.js holds, in the files it is cut into. */
    const chatJs = need('chat/test/ui/page-text.js').script();
    const listJs = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    eq([/window\.SystemNotices\.follow\(/.test(chatJs), /window\.SystemNotices\.follow\(/.test(listJs)], [true, true], 'and both pages start it');
  });

  /* ── a running window ── */
  await block('in a running window', async () => {
    const prev = process.env.AGENT_TOWER_TEST_FOCUS;
    delete process.env.AGENT_TOWER_TEST_FOCUS;
    const b = boot(root, tmp, { config: { 'agentTower.systemNotifications': false },
      viewOptions: { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 100, attentionMs: 20, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    try {
      const { vscode, control } = b;
      vscode.window.state = { focused: false };
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file('/w') }];
      let listed = [working('r1', 'Runs in a window')];
      const opened = [];
      const changed = new fake.EventEmitter();
      b.api.registerSource({ protocol: 1, id: 'opencode', label: 'OpenCode', features: ['shows'], listConversations: async () => [],
        listAllConversations: async () => listed, shows: () => true, onDidChangeConversations: changed.event,
        open: async (id) => { opened.push(id); return 'there'; } });
      const got = [], listeners = [];
      const webview = { onDidReceiveMessage: (fn) => { listeners.push(fn); return { dispose() {} }; } };
      const stop = b.api.systemNotices.link({ post: (m) => got.push(m), webview, from: 'a test page' });
      const say = (m) => { for (const fn of listeners) fn(m); };
      say({ type: 'systemNoticePermission', permission: 'granted' });
      await wait(300);
      listed = [waiting('r1', 'Runs in a window')];
      changed.fire();
      await wait(600);
      eq(got.filter((m) => m.type === 'systemNotice'), [], 'with the setting off, no notification of the operating system');
      got.length = 0;
      control.state.config['agentTower.systemNotifications'] = true;
      control.changeConfig(['agentTower.systemNotifications']);
      eq(got.map((m) => m.type), ['systemNoticeAsk'], 'turned on, the linked pages are asked their permission again');
      listed = [working('r1', 'Runs in a window')];
      changed.fire();
      await wait(300);
      listed = [waiting('r1', 'Runs in a window')];
      changed.fire();
      let shown = null;
      for (let i = 0; i < 60 && !shown; i++) { await wait(50); shown = got.find((m) => m.type === 'systemNotice'); }
      eq(shown && [shown.title, shown.body], ['Runs in a window', 'OpenCode needs your answer.'],
        'on, with the window not focused, the linked page is told to put one up, with the title and Claude Code\'s words for the agent');
      eq(control.state.said.filter((m) => /Runs in a window/.test(m.message)).length, 0, 'and the window shows nothing of its own while it has no focus');
      say({ type: 'systemNoticeClicked', tag: shown ? shown.tag : '' });
      for (let i = 0; i < 40 && !opened.length; i++) await wait(50);
      eq(opened, ['r1'], 'a click on it opens the conversation, as Open on a notification does');
      vscode.window.state = { focused: true };
      for (let i = 0; i < 40 && !got.some((m) => m.type === 'systemNoticeClose'); i++) await wait(50);
      eq(got.some((m) => m.type === 'systemNoticeClose'), false, 'a clicked one is already down: nothing to take down');
      stop();
    } finally {
      b.close();
      if (prev === undefined) delete process.env.AGENT_TOWER_TEST_FOCUS; else process.env.AGENT_TOWER_TEST_FOCUS = prev;
    }
  });
};
