// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude in Chrome for a Claude Code conversation (src/engines/claude/chrome.js) and the host's side of it
 * (chat/src/host/claude-chrome.js): what the program's get_chrome_dialog answer gives a page, the claude-in-chrome MCP
 * server added to the session with mcp_set_servers beside the engine's own in-process servers and taken out again,
 * @browser in a message connecting before it goes, Enabled by default saved with edit-chrome-settings and connecting as
 * the panel's sessions do, a new program starting with none of it, a program never started for any of it, and a
 * program or an account that does not offer it.
 * The answers are shaped like those of Claude Code 2.1.347 with stream-json; the program and its control channel are
 * stand-ins in this process, with made-up ids and paths.
 */
const path = require('path');

const DIALOG = (o = {}) => ({ allowed: true, subscriber: true, wsl: false, installed: true, connected: false, enabled_by_default: false, at_startup: false,
  urls: { install: 'https://claude.ai/chrome', reconnect: 'https://clau.de/chrome/reconnect', permissions: 'https://clau.de/chrome/permissions' }, ...o });

module.exports = async ({ eq, bad, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'chrome.js'));
  const H = require(path.join(root, 'chat', 'src', 'host', 'claude-chrome.js'));

  /* ---------- the answers as a page reads them ---------- */

  eq(C.dialogOf(DIALOG({ connected: true, paired_browser: 'Work laptop', urls: { install: 'https://claude.ai/chrome', reconnect: 'javascript:alert(1)' } })),
    { allowed: true, subscriber: true, wsl: false, installed: true, connected: true, enabledByDefault: false, atStartup: false, pairedBrowser: 'Work laptop',
      urls: { install: 'https://claude.ai/chrome', reconnect: '', permissions: '' }, unavailable: '' },
    'get_chrome_dialog as the page reads it, only https addresses kept');
  eq([C.unavailableOf(DIALOG({ allowed: false })), C.unavailableOf(DIALOG({ wsl: true })), C.unavailableOf(DIALOG({ subscriber: false })), C.unavailableOf(DIALOG())],
    ['Claude in Chrome is turned off by your organization.', 'Claude in Chrome is not supported in WSL at this time.', 'Claude in Chrome requires a claude.ai subscription.', ''],
    'why it cannot be used, in the panel\'s words and order');
  eq(C.browsersOf({ browsers: [{ device_id: 'dev-1', name: 'Chrome', os_platform: 'macOS', current: true }, { name: 'no id' }, { device_id: 'dev-2' }] }),
    [{ deviceId: 'dev-1', name: 'Chrome', osPlatform: 'macOS', current: true }, { deviceId: 'dev-2', name: 'Browser', osPlatform: '', current: false }],
    'the browsers connected, those without an id left out');
  eq(['@browser go to localhost:3000', 'look at @browser:12:3:https://x.test', 'mail me@browser.test', 'the browser', '@browsers'].map(C.mentionsBrowser),
    [true, true, false, false, false], '@browser counts as a word of its own or with a tab after a colon');
  eq(C.serversOf(['tower-ide', 'claude-in-chrome'], { type: 'stdio', command: '/bin/claude', args: [C.SERVER_FLAG] }),
    { 'tower-ide': { type: 'sdk', name: 'tower-ide' }, 'claude-in-chrome': { type: 'stdio', command: '/bin/claude', args: ['--claude-in-chrome-mcp'] } },
    "a set names the engine's in-process servers, or the program would let them go");

  /* ---------- a conversation against a stand-in channel ---------- */

  /* A stand-in conversation and program: `answers[subtype]` (a value, or a function of the fields) answers a control
     request; `calls` records them in order, with the sends that reach the conversation. */
  const make = ({ answers = {}, runs = [], runResult = { code: 0, stdout: '{"ok":true}', stderr: '' }, joinWaitMs = 0, convs = null, onRun = () => {} } = {}) => {
    const calls = [];
    const events = [];
    const waiters = [];
    const proto = { closed: false, serveMcp: () => ['tower-ide'],
      request: async (subtype, fields = {}) => {
        calls.push([subtype, fields]);
        const a = answers[subtype];
        if (a === undefined) return {};
        const v = typeof a === 'function' ? a(fields) : a;
        if (v instanceof Error) throw v;
        return v;
      } };
    const heard = new Set();
    const c = { id: 'conv-1', cwd: '/work/project', channel: () => 'Claude Code', running: () => true, start: async () => { calls.push(['start']); },
      on: (fn) => { heard.add(fn); return () => heard.delete(fn); },
      emitOwn: (ev) => { events.push(ev); for (const fn of [...heard]) fn(ev); for (const w of waiters.splice(0)) w(); },
      send: (text) => { calls.push(['send', text]); return Promise.resolve('sent'); } };
    let p = proto;
    /* The wait for a browser to join is the test's to end (`joinWait()`), not a clock's. */
    const waits = [];
    const engine = C.createChrome({ run: async (command, args, o) => { runs.push({ command, args, stdin: o.stdin, cwd: o.cwd }); onRun(o.stdin); return runResult; },
      conversations: () => (convs ? convs() : [c]), joinWaitMs, timer: (fn, ms) => { waits.push([fn, ms]); return null; } });
    engine.attach(c, { ask: (subtype, fields) => p.request(subtype, fields), proto: () => p,
      launch: async () => (args) => ({ command: '/opt/claude/claude', args: ['--from-channel', ...args], env: { KEEP: '1' } }) });
    const until = async (test) => { for (let i = 0; i < 50 && !test(); i++) await new Promise((r) => { waiters.push(r); setImmediate(r); }); };
    /* The conversation's event once its program has answered initialize. */
    const initialized = () => { for (const fn of [...heard]) fn({ type: 'commands', commands: [] }); };
    const joinWait = () => { const w = waits.shift(); if (w) w[0](); return w ? w[1] : null; };
    const joinWaitPending = () => waits.length > 0;
    return { c, calls, events, until, swap: (next) => { p = next; }, proto, engine, initialized, heard, joinWait, joinWaitPending };
  };

  try {
    /* Before the program is asked: nothing offered. */
    const t = make({ answers: { get_chrome_dialog: DIALOG({ installed: false }), get_chrome_browsers: { browsers: [] },
      mcp_set_servers: (f) => ({ added: Object.keys(f.servers).filter((k) => k === 'claude-in-chrome'), removed: [], errors: {} }) } });
    eq([t.c.chromeState().supported, t.c.chromeState().offered, t.c.chromeState().status], [false, false, 'disconnected'], 'nothing is offered before the program is asked');
    eq(t.c.remoteCalls.filter((n) => C.CALLS.includes(n)).sort(),
      ['chromeBrowsers', 'chromeInfo', 'chromeProbe', 'connectChrome', 'disconnectChrome', 'selectChromeBrowser', 'setChromeSetting'], 'its calls are named for the conversation host');
    eq(t.c.remoteFields.includes('chromeState'), true, 'and its field');
    await t.c.chromeProbe();
    eq([t.c.chromeState().supported, t.c.chromeState().offered], [true, true], 'a claude.ai subscriber is offered Claude in Chrome once the program said so');
    await t.c.chromeProbe();
    eq(t.calls.filter(([s]) => s === 'get_chrome_dialog').length, 1, 'the program is asked once');

    /* @browser connects before the message goes. */
    t.calls.length = 0;
    await t.c.send('@browser go to localhost:3000');
    const order = t.calls.map(([s]) => s);
    eq(order.filter((x) => x !== 'get_chrome_browsers').slice(0, 3), ['get_chrome_dialog', 'mcp_set_servers', 'send'], '@browser reads the dialog again and adds the server before the message is sent');
    const set = t.calls.find(([s]) => s === 'mcp_set_servers')[1];
    eq(set, { servers: { 'tower-ide': { type: 'sdk', name: 'tower-ide' }, 'claude-in-chrome': { type: 'stdio', command: '/opt/claude/claude', args: ['--from-channel', '--claude-in-chrome-mcp'] } } },
      "the program's own MCP server for the extension, started as the conversation's program is, beside the engine's own");
    eq(t.events.map((e) => [e.status, e.offerInstall === true]).slice(-2), [['connecting', true], ['connected', false]],
      'connecting, with the offer to install the extension the program finds none of, then connected');
    await t.until(() => t.joinWaitPending());
    eq([t.c.chromeState().noBrowsers, t.joinWait()], [false, 0], 'no browser yet: it waits for one to join before it says so');
    await t.until(() => t.c.chromeState().noBrowsers);
    eq([t.c.chromeState().status, t.c.chromeState().noBrowsers, t.calls.filter(([s]) => s === 'get_chrome_browsers').length], ['connected', true, 2],
      'no browser joined after the wait: the banner says so');
    t.calls.length = 0;
    await t.c.send('and @browser again');
    eq(t.calls.map(([s]) => s).filter((s) => s === 'mcp_set_servers'), [], 'a second @browser while connected adds nothing');
    await t.c.disconnectChrome();
    eq([t.calls.filter(([s]) => s === 'mcp_set_servers').pop()[1], t.c.chromeState().status], [{ servers: { 'tower-ide': { type: 'sdk', name: 'tower-ide' } } }, 'disconnected'],
      'Disconnect takes the server out and keeps the engine\'s own');

    /* A message without it is sent at once; the program is asked once it runs. */
    t.calls.length = 0;
    const r = t.c.send('hello');
    eq(t.calls.map(([s]) => s), ['send'], 'a message without @browser goes at once');
    eq(await r, 'sent', 'with what the conversation answered');

    /* A message that starts the program goes at once; it connects once the program has answered initialize. */
    const cold = make({ answers: { get_chrome_dialog: DIALOG(), get_chrome_browsers: { browsers: [{ device_id: 'd1', name: 'Chrome' }] }, mcp_set_servers: { added: [], removed: [], errors: {} } } });
    cold.swap(null);
    const goes = cold.c.send('@browser check the page');
    eq(cold.calls.map(([x]) => x), ['send'], 'with no program running the message goes at once');
    eq(await goes, 'sent', 'and is answered as the conversation answers it');
    cold.swap(cold.proto);
    cold.initialized();
    await cold.until(() => cold.c.chromeState().status === 'connected');
    eq([cold.calls.map(([x]) => x).filter((x) => x !== 'get_chrome_browsers'), cold.c.chromeState().bySetting], [['send', 'get_chrome_dialog', 'get_chrome_dialog', 'mcp_set_servers'], false],
      'once the program has answered initialize it is asked, and @browser connects it');
    const quiet = make({ answers: { get_chrome_dialog: DIALOG() } });
    quiet.initialized();
    await quiet.until(() => quiet.c.chromeState().supported);
    eq([quiet.c.chromeState().supported, quiet.calls.map(([x]) => x)], [true, ['get_chrome_dialog']], 'a program that starts is asked once it has answered initialize, and nothing connects');
    eq([t, cold, quiet].some((x) => x.calls.some(([y]) => y === 'start')), false, 'no program is ever started for Claude in Chrome');
    cold.c.dispose = () => cold.heard.clear();
    cold.c.dispose();
    cold.c.send('again');
    eq(cold.heard.size, 1, 'a conversation let go and sent to again listens again');

    /* A new program has none of it in its session. */
    await t.c.connectChrome();
    t.swap({ ...t.proto, request: t.proto.request });
    eq([t.c.chromeState().status, t.c.chromeState().supported], ['disconnected', true], 'a new program starts disconnected, still offered');

    /* The browser list and picking one. */
    const b = make({ answers: { get_chrome_dialog: DIALOG({ connected: true }), get_chrome_browsers: { browsers: [{ device_id: 'dev-a', name: 'Chrome', os_platform: 'Linux', current: true }] },
      select_chrome_browser: (f) => ({ name: f.device_id === 'dev-b' ? 'Edge' : '' }) } });
    const info = await b.c.chromeInfo();
    eq([info.dialog.connected, info.browsers], [true, [{ deviceId: 'dev-a', name: 'Chrome', osPlatform: 'Linux', current: true }]], 'the dialog lists the browsers while connected');
    eq(await b.c.selectChromeBrowser('dev-b'), { name: 'Edge' }, 'a browser picked');
    let refusedPick = '';
    try { await b.c.selectChromeBrowser(''); } catch (e) { refusedPick = e.message; }
    eq(refusedPick, 'Not a browser choice.', 'an empty pick is refused');
  } catch (e) { bad(`Claude in Chrome threw: ${(e && e.stack) || e}`); }

  /* ---------- what is not offered ---------- */

  try {
    const bedrock = make({ answers: { get_chrome_dialog: DIALOG({ subscriber: false }) } });
    await bedrock.c.send('@browser open the docs');
    eq([bedrock.c.chromeState().supported, bedrock.calls.map(([s]) => s)], [false, ['get_chrome_dialog', 'send']],
      'with Bedrock, an API key or no claude.ai sign-in the program says no subscription: @browser is sent as it is');
    eq(bedrock.events, [], 'and the conversation sends no Claude in Chrome event: nothing of it changed');
    const old = make({ answers: { get_chrome_dialog: new Error('Unsupported control request subtype: get_chrome_dialog') } });
    await old.c.chromeProbe();
    eq([old.c.chromeState().supported, old.c.chromeState().status, old.events.some((e) => e.status === 'error')], [false, 'disconnected', false],
      'a program that does not know get_chrome_dialog: nothing offered, no error');
    const org = make({ answers: { get_chrome_dialog: DIALOG({ allowed: false }) } });
    await org.c.chromeProbe();
    let locked = '';
    try { await org.c.connectChrome(); } catch (e) { locked = e.message; }
    eq([org.c.chromeState().supported, org.c.chromeState().offered, locked], [true, false, 'Claude in Chrome is turned off by your organization.'],
      'turned off by the organization: the dialog says why, and nothing connects');
    const failing = make({ answers: { get_chrome_dialog: DIALOG(),
      mcp_set_servers: (f) => ({ added: [], removed: [], errors: f.servers['claude-in-chrome'] ? { 'claude-in-chrome': 'spawn ENOENT' } : {} }) } });
    let said = '';
    try { await failing.c.connectChrome(); } catch (e) { said = e.message; }
    eq([said, failing.c.chromeState().status, failing.c.chromeState().error], ['claude-in-chrome: spawn ENOENT', 'error', 'claude-in-chrome: spawn ENOENT'], 'a server that failed to start: the error is the state');
    failing.calls.length = 0;
    await failing.c.connectChrome().catch(() => {});
    eq(failing.calls.filter(([s]) => s === 'mcp_set_servers').map(([, f]) => Object.keys(f.servers)), [['tower-ide'], ['tower-ide', 'claude-in-chrome']],
      'trying again after an error takes the failed server out first');
  } catch (e) { bad(`Claude in Chrome where it is not offered threw: ${(e && e.stack) || e}`); }

  /* ---------- Enabled by default ---------- */

  try {
    /* The subcommand saves the setting, which the program's dialog then reads. */
    let on = false;
    const runs = [];
    const s = make({ runs, onRun: (stdin) => { on = JSON.parse(stdin).enabledByDefault === true; },
      answers: { get_chrome_dialog: () => DIALOG({ enabled_by_default: on, at_startup: on }), get_chrome_browsers: { browsers: [{ device_id: 'd', name: 'Chrome' }] },
        mcp_set_servers: { added: [], removed: [], errors: {} } } });
    const done = await s.c.setChromeSetting(true);
    eq([runs[0].command, runs[0].args, runs[0].stdin, runs[0].cwd], ['/opt/claude/claude', ['--from-channel', 'edit-chrome-settings', '--json'], '{"enabledByDefault":true}', '/work/project'],
      'the switch is saved with claude edit-chrome-settings --json, as the panel saves it');
    eq([done.dialog.enabledByDefault, done.pending === true], [true, false], 'the dialog read back shows it on');
    await s.until(() => s.c.chromeState().status === 'connected');
    const pinned = s.calls.findIndex(([x, f]) => x === 'set_mcp_permission_mode_override' && f.mode === 'default');
    const added = s.calls.findIndex(([x, f]) => x === 'mcp_set_servers' && f.servers['claude-in-chrome']);
    eq([pinned >= 0 && pinned < added, s.c.chromeState().bySetting], [true, true], 'with it on the session connects, its browser tools asking first in every mode');
    s.calls.length = 0;
    await s.c.connectChrome();
    eq([s.calls.find(([x]) => x === 'set_mcp_permission_mode_override'), s.c.chromeState().bySetting], [['set_mcp_permission_mode_override', { serverName: 'claude-in-chrome', mode: null }], false],
      '@browser then lets them ask as the permission mode says');
    const offAgain = make({ answers: { get_chrome_dialog: () => DIALOG({ enabled_by_default: true, at_startup: true }), mcp_set_servers: { added: [], removed: [], errors: {} } } });
    await offAgain.c.chromeProbe();
    await offAgain.until(() => offAgain.c.chromeState().status === 'connected');
    eq(offAgain.c.chromeState().bySetting, true, 'a program started with it on connects as it starts');
    let turnedOff = false;
    const off = make({ runs: [], answers: { get_chrome_dialog: () => DIALOG({ enabled_by_default: !turnedOff, at_startup: !turnedOff }), mcp_set_servers: { added: [], removed: [], errors: {} } } });
    await off.c.chromeProbe();
    await off.until(() => off.c.chromeState().status === 'connected');
    turnedOff = true;
    await off.c.setChromeSetting(false);
    await off.until(() => off.c.chromeState().status === 'disconnected');
    eq(off.c.chromeState().status, 'disconnected', 'turned off, the connection it made lets go');
    let wrong = '';
    try { await off.c.setChromeSetting('yes'); } catch (e) { wrong = e.message; }
    eq(wrong, 'Not a Claude in Chrome setting edit.', 'only true or false is a setting edit');
  } catch (e) { bad(`Claude in Chrome's Enabled by default threw: ${(e && e.stack) || e}`); }

  /* ---------- the host's side ---------- */

  try {
    const posted = [];
    const opened = [];
    const kept = new Map();
    const shown = [];
    let pick = 'Install Extension';
    const vscode = { Uri: { parse: (u) => ({ toString: () => u }) }, env: { openExternal: async (u) => { opened.push(String(u)); return true; } },
      window: { showInformationMessage: async (...a) => { shown.push(a); return pick; } } };
    let st = { supported: true, offered: true, status: 'disconnected', error: '', noBrowsers: false, bySetting: false };
    const ops = [];
    const conv = { chromeState: () => st, chromeProbe: async () => st, chromeInfo: async () => ({ dialog: C.dialogOf(DIALOG()), browsers: null }),
      setChromeSetting: async (on) => { ops.push(['setting', on]); return { dialog: C.dialogOf(DIALOG({ enabled_by_default: on })) }; },
      selectChromeBrowser: async (id) => { ops.push(['select', id]); return { name: 'Chrome' }; },
      disconnectChrome: async () => { ops.push(['disconnect']); return st; }, connectChrome: async () => { ops.push(['connect']); throw new Error('Claude Code is not running.'); } };
    const memo = { get: (k, d) => (kept.has(k) ? kept.get(k) : d), update: async (k, v) => { kept.set(k, v); } };
    const part = H.createClaudeChrome({ vscode, conversation: conv, post: (m) => posted.push(m), memo });
    const tick = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
    eq([part.pageCommands(), part.runs('chrome')], [[{ name: 'chrome', description: 'Open Claude in Chrome settings', icon: 'globe', over: true }], true], '/chrome is offered while the program offers Claude in Chrome');
    eq(part.run('chrome'), true, '/chrome opens the dialog');
    eq(posted.pop(), { type: 'claudeChromeOpen' }, 'on the page');
    part.onMessage({ type: 'claudeChromeReady' });
    await tick(); await tick();
    eq(posted.filter((m) => m.type === 'claudeChrome').length >= 1, true, 'the page gets the state when it loads');
    posted.length = 0;
    part.onMessage({ type: 'claudeChromeDialog', seq: 4 });
    await tick(); await tick();
    eq([posted[0].type, posted[0].seq, posted[0].data.dialog.subscriber], ['claudeChromeDialog', 4, true], 'the dialog filled under its seq');
    posted.length = 0;
    part.onMessage({ type: 'claudeChromeOp', seq: 5, op: 'setting', on: true });
    part.onMessage({ type: 'claudeChromeOp', seq: 6, op: 'select', deviceId: 'dev-9' });
    part.onMessage({ type: 'claudeChromeOp', seq: 7, op: 'connect' });
    part.onMessage({ type: 'claudeChromeOp', seq: 8, op: 'rm -rf' });
    await tick(); await tick();
    eq([ops, posted.slice().sort((a, b) => a.seq - b.seq).map((m) => [m.seq, m.op, m.ok])], [[['setting', true], ['select', 'dev-9'], ['connect']], [[5, 'setting', true], [6, 'select', true], [7, 'connect', false], [8, '', false]]],
      'the dialog\'s changes go to the conversation, an unknown one refused');
    part.onMessage({ type: 'claudeChromeLink', url: 'https://clau.de/chrome/permissions' });
    part.onMessage({ type: 'claudeChromeLink', url: 'https://example.test/elsewhere' });
    part.onMessage({ type: 'claudeChromeLink', url: H.DOCS });
    await tick();
    eq(opened, ['https://clau.de/chrome/permissions', 'https://code.claude.com/docs/en/chrome'], 'only the addresses the program gave, and the documentation, are opened');
    part.onEvent({ type: 'chrome', status: 'connecting', offerInstall: true });
    await tick(); await tick();
    eq([/^\[[^\]]+\] Claude in Chrome: Install the browser extension to control Chrome from Claude Code$/.test(shown[0][0]), shown[0].slice(1), opened.pop()],
      [true, ['Install Extension', "Don't Show Again"], 'https://claude.ai/chrome'],
      'the panel\'s offer to install the extension, stamped with the time as every notification here is, whose Install Extension opens its page');
    pick = "Don't Show Again";
    part.onEvent({ type: 'chrome', status: 'connecting', offerInstall: true });
    await tick(); await tick();
    part.onEvent({ type: 'chrome', status: 'connecting', offerInstall: true });
    await tick();
    eq([shown.length, kept.get(H.DISMISSED_KEY)], [2, true], "Don't Show Again is kept, and the offer is not made again");
    st = { ...st, supported: false };
    eq([part.pageCommands(), part.runs('chrome')], [[], false], 'no /chrome where the program does not offer it');
    eq(H.createClaudeChrome({ vscode, conversation: { on() {} }, post() {} }), null, 'a conversation without its calls has no part');

    /* addChrome: this part beside the extras' one, in the same object. */
    const seen = [];
    const extras = { pageCommands: () => [{ name: 'status' }], runs: (n) => n === 'status', run: (n) => { seen.push(['run', n]); return true; },
      onMessage: (m) => { seen.push(['msg', m.type]); return m.type === 'claudeReady'; }, onEvent: (ev) => seen.push(['ev', ev.type]), dispose: () => seen.push(['dispose']), review: () => 'r' };
    st = { ...st, supported: true };
    const both = H.addChrome(extras, { vscode, conversation: conv, post: () => {}, memo });
    eq(both === extras, true, 'the same object the chat panel takes');
    eq([both.pageCommands().map((x) => x.name), both.runs('chrome'), both.runs('status'), both.review()], [['status', 'chrome'], true, true, 'r'], 'one part with both: the commands of each');
    both.run('status');
    eq([both.onMessage({ type: 'claudeReady' }), both.onMessage({ type: 'claudeChromeLink', url: '' }), both.onMessage({ type: 'other' })], [true, true, false], 'each message to the part that takes it');
    both.onEvent({ type: 'chrome' });
    both.dispose();
    eq(seen, [['run', 'status'], ['msg', 'claudeReady'], ['msg', 'other'], ['ev', 'chrome'], ['dispose']], 'the extras\' part gets its own commands, messages, events and dispose');
    const plainExtras = { runs: () => false };
    const runsBefore = plainExtras.runs;
    eq([H.addChrome(plainExtras, { vscode, conversation: {}, post: () => {} }) === plainExtras, plainExtras.runs === runsBefore, H.addChrome(null, { vscode, conversation: conv, post() {} })],
      [true, true, null], 'without Claude in Chrome the extras\' part is as it was');
  } catch (e) { bad(`the host's Claude in Chrome threw: ${(e && e.stack) || e}`); }
};
