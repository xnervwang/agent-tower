// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of Claude in Chrome on a Claude Code page (media/claude-chrome.js), from the calls, field and events
 * the Claude Code engine gives a conversation (src/engines/claude/chrome.js):
 *
 *   - the conversation's Claude in Chrome state ('claudeChrome' { state }) when the page loads and on each `chrome`
 *     event; the page offers "+"'s Browse the web and its banner over the message box from it;
 *   - /chrome, offered while the program says it offers Claude in Chrome to this account (`supported`), which opens the
 *     page's Claude in Chrome dialog ('claudeChromeOpen'); the page asks for what fills it ('claudeChromeDialog'
 *     { seq }, answered under the same seq with { data, error }) and changes it ('claudeChromeOp' { seq, op, ... },
 *     answered with 'claudeChromeOpDone' { seq, op, ok, data, error }): op 'setting' { on } (Enabled by default),
 *     'select' { deviceId } (the browser to use), 'disconnect' and 'connect';
 *   - the dialog's links ('claudeChromeLink' { url }): an address the program's last answer gave (install, reconnect,
 *     manage permissions) or the page on Claude in Chrome in Claude Code's documentation, opened in the browser;
 *   - the notification Claude Code's panel shows when @browser connects while no extension is installed
 *     (`offerInstall`), with Install Extension, which opens the extension's page, and Don't Show Again, kept in `memo`.
 *
 * createClaudeChrome() gives { pageCommands, runs, run, onMessage, onEvent, dispose } as the other host parts of a page
 * do; addChrome(extras, opts) puts this part beside `extras` (src/host/claude-extras.js) in that same object, which a
 * chat panel takes as its claudeExtras: its page commands, messages and events then go to both.
 */
const noticeTime = require('../../../src/notice-time');

const DOCS = 'https://code.claude.com/docs/en/chrome';
const INSTALL = 'https://claude.ai/chrome';
const NOTICE = 'Claude in Chrome: Install the browser extension to control Chrome from Claude Code';
const INSTALL_LABEL = 'Install Extension';
const NEVER_LABEL = "Don't Show Again";
/* Where Don't Show Again is kept. */
const DISMISSED_KEY = 'agentTower.chat.chromeExtensionNoticeDismissed';
const COMMAND = Object.freeze({ name: 'chrome', description: 'Open Claude in Chrome settings', icon: 'globe' });
const OPS = Object.freeze(['setting', 'select', 'disconnect', 'connect']);
const MAX_ERROR = 2000;

const messageOf = (e) => String((e && e.message) || e || 'unknown').slice(0, MAX_ERROR);
const plain = (v) => { try { return v === undefined ? null : JSON.parse(JSON.stringify(v)); } catch (_) { return null; } };

/*
 * deps: vscode; conversation, the window's wrapper of a Claude Code conversation; post(message) to its page; log(line);
 * memo, a store with get(key) and update(key, value) (the extension's global state) for Don't Show Again. Null for a
 * conversation without Claude in Chrome's calls.
 */
function createClaudeChrome({ vscode, conversation, post, log = () => {}, memo = null } = {}) {
  const conv = conversation;
  if (!conv || typeof conv.chromeState !== 'function') return null;
  const has = (name) => typeof conv[name] === 'function';
  const say = (m) => { try { post(m); } catch (_) { /* the page has gone */ } };
  const state = () => { try { const s = conv.chromeState(); return s && typeof s === 'object' ? plain(s) : null; } catch (_) { return null; } };
  let disposed = false;
  /* The addresses the program's last answer gave, which the page may open. */
  let urls = new Set([DOCS]);
  let noticeOpen = false;

  const tellState = () => { if (!disposed) say({ type: 'claudeChrome', state: state() }); };
  const openUrl = (url) => {
    if (!vscode || !vscode.env || typeof vscode.env.openExternal !== 'function') return;
    Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(url))).catch((e) => log(`${url} could not be opened: ${messageOf(e)}`));
  };
  /* Claude Code's panel's offer to install the extension, unless Don't Show Again was chosen. */
  function offerInstall() {
    if (noticeOpen || (memo && typeof memo.get === 'function' && memo.get(DISMISSED_KEY, false) === true)) return;
    if (!vscode || !vscode.window || typeof vscode.window.showInformationMessage !== 'function') return;
    noticeOpen = true;
    Promise.resolve(noticeTime.info(vscode, NOTICE, INSTALL_LABEL, NEVER_LABEL)).then((picked) => {
      noticeOpen = false;
      if (picked === INSTALL_LABEL) openUrl(INSTALL);
      else if (picked === NEVER_LABEL && memo && typeof memo.update === 'function') Promise.resolve(memo.update(DISMISSED_KEY, true)).catch(() => {});
    }, () => { noticeOpen = false; });
  }
  async function fill() {
    if (!has('chromeInfo')) return { data: null, error: 'Claude Code does not give this here.' };
    const r = await conv.chromeInfo();
    const d = r && r.dialog;
    if (d && d.urls) urls = new Set([DOCS, ...Object.values(d.urls).filter((u) => typeof u === 'string' && u)]);
    return r && r.error ? { data: null, error: String(r.error).slice(0, MAX_ERROR) } : { data: plain(r) };
  }
  async function change(op, m) {
    if (op === 'setting') return conv.setChromeSetting(m.on === true);
    if (op === 'select') return conv.selectChromeBrowser(typeof m.deviceId === 'string' ? m.deviceId.slice(0, 500) : '');
    if (op === 'disconnect') return conv.disconnectChrome();
    if (op === 'connect') return conv.connectChrome();
    throw new Error('Not a Claude in Chrome change.');
  }
  const supported = () => { const s = state(); return !!s && s.supported === true; };

  return {
    pageCommands: () => (supported() ? [{ ...COMMAND, over: true }] : []),
    runs: (name) => name === COMMAND.name && supported(),
    run(name) {
      if (name !== COMMAND.name) return undefined;
      say({ type: 'claudeChromeOpen' });
      return true;
    },
    onEvent(ev) {
      if (disposed || !ev || ev.type !== 'chrome') return;
      tellState();
      if (ev.offerInstall === true) offerInstall();
    },
    onMessage(msg) {
      if (disposed || !msg || typeof msg.type !== 'string') return false;
      if (msg.type === 'claudeChromeReady') {
        tellState();
        /* A program that runs is asked, once, whether it offers Claude in Chrome; none is started for it. */
        if (has('chromeProbe')) Promise.resolve().then(() => conv.chromeProbe()).then(tellState, (e) => log(`Claude in Chrome could not be read: ${messageOf(e)}`));
        return true;
      }
      if (msg.type === 'claudeChromeDialog') {
        const seq = Number(msg.seq) || 0;
        fill().then((r) => { if (!disposed) say({ type: 'claudeChromeDialog', seq, ...r }); },
          (e) => { if (!disposed) say({ type: 'claudeChromeDialog', seq, data: null, error: messageOf(e) }); });
        return true;
      }
      if (msg.type === 'claudeChromeOp') {
        const op = OPS.includes(msg.op) ? msg.op : '';
        const seq = Number(msg.seq) || 0;
        const done = (fields) => { if (!disposed) say({ type: 'claudeChromeOpDone', seq, op, ...fields }); };
        Promise.resolve().then(() => change(op, msg)).then((data) => done({ ok: true, data: plain(data) }), (e) => {
          log(`Claude in Chrome's ${op || 'change'} failed: ${messageOf(e)}`);
          done({ ok: false, error: { message: messageOf(e), code: e && typeof e.code === 'string' ? e.code : '' } });
        });
        return true;
      }
      if (msg.type === 'claudeChromeLink') {
        const url = typeof msg.url === 'string' ? msg.url : '';
        if (urls.has(url)) openUrl(url);
        return true;
      }
      return false;
    },
    dispose() { disposed = true; },
  };
}

/*
 * Puts Claude in Chrome's part for the same page, made from `opts` (createClaudeChrome's deps), beside `extras`
 * (createClaudeExtras' part) in that object: its page commands after the extras' ones, each command, message and event
 * to the part that takes it, and both disposed together. `extras` is left as it was when the conversation has no
 * Claude in Chrome. Returns `extras`.
 */
function addChrome(extras, opts) {
  const chrome = extras && typeof extras === 'object' ? createClaudeChrome(opts) : null;
  if (!chrome) return extras;
  const was = { pageCommands: extras.pageCommands, runs: extras.runs, run: extras.run, onEvent: extras.onEvent, onMessage: extras.onMessage, dispose: extras.dispose };
  const call = (name, ...a) => (typeof was[name] === 'function' ? was[name](...a) : undefined);
  return Object.assign(extras, {
    pageCommands: () => [...(call('pageCommands') || []), ...chrome.pageCommands()],
    runs: (name) => chrome.runs(name) || !!call('runs', name),
    run: (name, text) => (chrome.runs(name) ? chrome.run(name, text) : call('run', name, text)),
    onEvent: (ev) => { chrome.onEvent(ev); call('onEvent', ev); },
    onMessage: (msg) => chrome.onMessage(msg) || !!call('onMessage', msg),
    dispose: () => { chrome.dispose(); call('dispose'); },
    chrome,
  });
}

module.exports = { createClaudeChrome, addChrome, DOCS, INSTALL, NOTICE, INSTALL_LABEL, NEVER_LABEL, DISMISSED_KEY, COMMAND };
