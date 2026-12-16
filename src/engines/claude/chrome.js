// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude in Chrome for a Claude Code conversation, as Claude Code's own panel connects it: the program's own MCP server
 * for the browser extension (`claude --claude-in-chrome-mcp`, named claude-in-chrome) is added to the session while it
 * runs (mcp_set_servers) and taken out of it again, and what the panel's Claude in Chrome dialog shows is the program's
 * answer to get_chrome_dialog (the browsers connected: get_chrome_browsers, one picked: select_chrome_browser). Its
 * "Enabled by default" switch is the program's setting, saved with `claude edit-chrome-settings --json`, which the CLI
 * shares; with it on, a session connects as it starts where the program says so (`at_startup`).
 *
 * The program offers it only to a claude.ai subscriber (the answer's `subscriber`); with an API key, a long-lived
 * token or a third-party provider such as Bedrock it says false, and a program that does not know get_chrome_dialog
 * answers with an error: then the conversation says `supported: false` and nothing of it shows. The program is asked
 * once for each program started, and never while none runs.
 *
 * The session's MCP servers that mcp_set_servers sets are all the servers the host gives it: those the engine serves
 * itself in the process (protocol.js serveMcp, the editor's tools) are named in each set as { type: 'sdk', name }, or
 * the program would let them go.
 *
 * attach(c, deps) adds to conversation `c`:
 *
 *   chromeState()              { supported, offered, status, error, noBrowsers, bySetting }: `supported` once the
 *                              program said it offers Claude in Chrome to this account, `offered` when it can also be
 *                              used here (the organization allows it, not in WSL), `status` 'disconnected',
 *                              'connecting', 'connected' or 'error' with its `error`; `noBrowsers` when connected and no
 *                              browser has joined; `bySetting` when connected because Enabled by default is on, until
 *                              @browser is used
 *   chromeInfo()               Promise of { dialog, browsers, browsersError } (dialogOf(), browsersOf()), or { error }
 *   chromeBrowsers()           Promise of { browsers } or { error }
 *   selectChromeBrowser(id)    Promise of { name } once the program uses that browser
 *   setChromeSetting(on)       Promise of chromeInfo()'s answer once the dialog shows Enabled by default as `on`
 *                              (marked pending, with the panel's notice, when it does not yet); the conversations open
 *                              connect or let go as the panel's do
 *   connectChrome()            Promise of chromeState(): connects as @browser does, the browser tools asking first no
 *                              more than the permission mode does
 *   disconnectChrome()         Promise of chromeState(): takes the MCP server out of the session
 *   chromeProbe()              asks the program that runs, once, whether it offers Claude in Chrome; does not start one
 *
 * and `chrome` events, the state above, whenever it changes; `offerInstall: true` with the one for a connection that
 * @browser made while the program finds no extension installed. A message sent with @browser in it (a word of its
 * own, or @browser:...) connects first while the program runs, or as soon as the program it starts has answered
 * initialize. Nothing here starts a program by itself: each one is asked once it has answered initialize (the
 * conversation's `commands` event), and the dialog's calls ask through `ask`, as the panel's other dialogs do.
 *
 * deps:
 *   ask(subtype, fields)       a control request to the conversation's program, which starts it when it does not run
 *   proto()                    the program's control channel now, or null
 *   launch()                   Promise of launch(args): how a command line of the conversation's program starts
 *                              (channels.js launchOf: { command, args, env }), for the MCP server and the setting
 */
const dialogs = require('./program-dialogs');
const ops = require('./plugin-ops');

const SERVER = 'claude-in-chrome';
const SERVER_FLAG = '--claude-in-chrome-mcp';
const CALLS = Object.freeze(['chromeInfo', 'chromeBrowsers', 'selectChromeBrowser', 'setChromeSetting', 'connectChrome', 'disconnectChrome', 'chromeProbe']);
const FIELDS = Object.freeze(['chromeState']);
/* How long after a connection with no browser the browsers are asked for again, as the panel waits for one to join. */
const JOIN_WAIT_MS = 10000;
/* @browser as Claude Code's panel takes it in a message: a word of its own, or with a tab after a colon. */
const MENTION = /(^|\s)@browser(?=[:\s]|$)/;
/* What the panel says when Claude in Chrome cannot be used here, by the answer's fields. */
const UNAVAILABLE = Object.freeze({
  allowed: 'Claude in Chrome is turned off by your organization.',
  wsl: 'Claude in Chrome is not supported in WSL at this time.',
  subscriber: 'Claude in Chrome requires a claude.ai subscription.',
});

const str = (v, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
const https = (v) => { const s = str(v, 2000); return /^https:\/\/[^\s]+$/.test(s) ? s : ''; };
const messageOf = (e) => String((e && e.message) || e || 'Claude Code did not answer.');

/* Whether `text`, a message, names @browser. */
const mentionsBrowser = (text) => MENTION.test(String(text || ''));

/* Why Claude in Chrome cannot be used here, in the panel's words, from get_chrome_dialog's answer `r`; '' when it can. */
function unavailableOf(r) {
  if (!r || typeof r !== 'object') return '';
  if (r.allowed === false) return UNAVAILABLE.allowed;
  if (r.wsl === true) return UNAVAILABLE.wsl;
  if (r.subscriber !== true) return UNAVAILABLE.subscriber;
  return '';
}

/* get_chrome_dialog's answer as a page reads it; null for none. */
function dialogOf(r) {
  if (!r || typeof r !== 'object') return null;
  const urls = r.urls && typeof r.urls === 'object' ? r.urls : {};
  return {
    allowed: r.allowed !== false, subscriber: r.subscriber === true, wsl: r.wsl === true, installed: r.installed === true, connected: r.connected === true,
    enabledByDefault: r.enabled_by_default === true, atStartup: r.at_startup === true,
    pairedBrowser: r.connected === true ? str(r.paired_browser, 200) : '',
    urls: { install: https(urls.install), reconnect: https(urls.reconnect), permissions: https(urls.permissions) },
    unavailable: unavailableOf(r),
  };
}

/* get_chrome_browsers' browsers: [{ deviceId, name, osPlatform, current }], at most 50, those without an id left out. */
function browsersOf(r) {
  const list = r && Array.isArray(r.browsers) ? r.browsers : [];
  return list.filter((b) => b && typeof b.device_id === 'string' && b.device_id && b.device_id.length <= 500).slice(0, 50)
    .map((b) => ({ deviceId: b.device_id, name: str(b.name, 200) || 'Browser', osPlatform: str(b.os_platform, 100), current: b.current === true }));
}

/* The MCP servers a set gives the session: the in-process ones of the engine's, and Claude in Chrome's when `chrome`
   is its server's configuration. */
function serversOf(sdkNames, chrome) {
  const out = {};
  for (const name of Array.isArray(sdkNames) ? sdkNames : []) if (typeof name === 'string' && name && name !== SERVER) out[name] = { type: 'sdk', name };
  if (chrome) out[SERVER] = chrome;
  return out;
}

/* deps: log(line); run (plugin-ops.js runCommand) for the setting; conversations(), those open in the engine;
   joinWaitMs, how long a connection with no browser waits before it asks again (JOIN_WAIT_MS), and timer(fn, ms), what
   waits it (setTimeout). */
function createChrome({ log = () => {}, run = ops.runCommand, conversations = () => [], joinWaitMs = JOIN_WAIT_MS, timer = setTimeout } = {}) {
  const states = new WeakMap();
  const stateOf = (c) => states.get(c) || null;

  /* What the last program of each channel said, which a conversation whose program has not been asked yet goes by:
     whether it is offered depends on the account the channel signs in with, not on the program. */
  const known = new Map();
  const channelOf = (c) => { try { return typeof c.channel === 'function' ? String(c.channel() || '') : ''; } catch (_) { return ''; } };
  const dialogNow = (c, st) => st.dialog || known.get(channelOf(c)) || null;
  /* The state of `c` a page reads. */
  const view = (c, st) => {
    const d = dialogNow(c, st);
    return { supported: !!d && d.subscriber, offered: !!d && !d.unavailable, status: st.status, error: st.error, noBrowsers: st.noBrowsers, bySetting: st.bySetting };
  };
  const tell = (c, st, more) => {
    const now = view(c, st);
    const key = JSON.stringify(now);
    if (key === st.told && !more) return;
    st.told = key;
    try { if (typeof c.emitOwn === 'function') c.emitOwn({ type: 'chrome', ...now, ...(more || {}) }); } catch (_) { /* the listeners' own */ }
  };

  return {
    attach(c, deps = {}) {
      const ask = typeof deps.ask === 'function' ? deps.ask : () => Promise.reject(new Error('Claude Code is not running.'));
      const protoNow = () => { try { const p = typeof deps.proto === 'function' ? deps.proto() : null; return p && !p.closed ? p : null; } catch (_) { return null; } };
      const st = { proto: null, dialog: null, probing: null, wantMention: false, status: 'disconnected', error: '', noBrowsers: false, bySetting: false, pinned: false, told: '', ops: Promise.resolve(), joinTimer: null };
      states.set(c, st);
      /* Events say a change: a conversation whose state stays as it starts, as one the program does not offer Claude in
         Chrome to, sends none. */
      st.told = JSON.stringify(view(c, st));
      const live = () => !!protoNow();
      /* A control request to the program that runs; never one that starts a program. */
      const askLive = (subtype, fields = {}) => {
        const p = protoNow();
        return p ? p.request(subtype, fields, { timeout: dialogs.ASK_MS }) : Promise.reject(new Error('Claude Code is not running.'));
      };
      /* Another program, or none, since the state was last read: nothing of Claude in Chrome is in its session yet, and
         a new one is asked again. */
      const fresh = () => {
        const p = protoNow();
        if (p === st.proto) return false;
        st.proto = p; st.probing = null; if (!p) st.wantMention = false; st.status = 'disconnected'; st.error = ''; st.noBrowsers = false; st.bySetting = false; st.pinned = false;
        clearTimeout(st.joinTimer);
        tell(c, st);
        return true;
      };
      /* get_chrome_dialog of the program, kept as the conversation's and its channel's; `starting` asks as the dialog
         does, starting a program when none runs. */
      const readDialog = async (starting = false) => {
        const d = dialogOf(await (starting ? ask : askLive)('get_chrome_dialog'));
        fresh();
        if (d) { st.dialog = d; known.set(channelOf(c), d); }
        tell(c, st);
        return d;
      };
      /* One change of the session's servers at a time, as the panel runs them. */
      const queued = (fn) => { const next = st.ops.then(fn, fn); st.ops = next.catch(() => {}); return next; };
      const setServers = async (chrome) => {
        const p = protoNow();
        if (!p) throw new Error('Claude Code is not running.');
        const sdk = typeof p.serveMcp === 'function' ? p.serveMcp({}) : [];
        const r = await p.request('mcp_set_servers', { servers: serversOf(sdk, chrome) }, { timeout: dialogs.ASK_MS });
        const errs = r && r.errors && typeof r.errors === 'object' ? Object.entries(r.errors) : [];
        if (errs.length) throw new Error(errs.map(([k, v]) => `${k}: ${v}`).join(', '));
      };
      /* After a connection: whether a browser has joined, asked again once after JOIN_WAIT_MS, for the banner. */
      const checkBrowsers = (p, again = true) => {
        clearTimeout(st.joinTimer);
        if (st.status !== 'connected' || st.proto !== p) return;
        askLive('get_chrome_browsers').then((r) => {
          if (st.status !== 'connected' || st.proto !== p) return;
          const none = browsersOf(r).length === 0;
          if (none && again) { st.joinTimer = timer(() => checkBrowsers(p, false), joinWaitMs); if (st.joinTimer && st.joinTimer.unref) st.joinTimer.unref(); return; }
          if (none !== st.noBrowsers) { st.noBrowsers = none; tell(c, st); }
        }, (e) => log(`the browsers connected to Claude in Chrome could not be listed: ${messageOf(e)}`));
      };
      /* Adds the server to the session. `bySetting`: as Enabled by default connects it, its tools asking first in every
         permission mode until @browser is used; else as @browser does. */
      const connect = ({ bySetting = false } = {}) => queued(async () => {
        if (!live()) throw new Error('Claude Code is not running.');
        fresh();
        const p = st.proto;
        if (st.status === 'connected' || st.status === 'connecting') {
          if (!bySetting && st.bySetting) {
            st.bySetting = false;
            if (st.pinned) {
              st.pinned = false;
              await p.request('set_mcp_permission_mode_override', { serverName: SERVER, mode: null }, { timeout: dialogs.ASK_MS })
                .catch((e) => log(`Claude in Chrome's tools keep asking first after @browser: ${messageOf(e)}`));
            }
            tell(c, st);
          }
          return view(c, st);
        }
        /* @browser reads the dialog again: whether the extension is installed now, for the offer to install it. */
        const d = bySetting ? dialogNow(c, st) : await readDialog().catch(() => dialogNow(c, st));
        if (d && d.unavailable) throw ops.refused(d.unavailable, 'locked');
        const failed = st.status === 'error';
        st.status = 'connecting'; st.error = ''; st.bySetting = bySetting; st.noBrowsers = false;
        tell(c, st, !bySetting && d && !d.installed ? { offerInstall: true } : null);
        try {
          if (bySetting) {
            st.pinned = true;
            await p.request('set_mcp_permission_mode_override', { serverName: SERVER, mode: 'default' }, { timeout: dialogs.ASK_MS });
          }
          const l = (await deps.launch())([SERVER_FLAG]);
          if (!l) throw new Error('No Claude Code program was found.');
          if (failed) await setServers(null);
          await setServers({ type: 'stdio', command: l.command, args: l.args });
          if (st.proto !== p) return view(c, st);
          st.status = 'connected';
          tell(c, st);
          if (!bySetting) checkBrowsers(p);
          return view(c, st);
        } catch (e) {
          if (st.proto === p) { st.status = 'error'; st.error = messageOf(e); tell(c, st); }
          throw e;
        }
      });
      /* Takes the server out of the session; `quiet` only one Enabled by default connected. */
      const disconnect = ({ quiet = false } = {}) => queued(async () => {
        fresh();
        if (quiet && (st.status === 'disconnected' || !st.bySetting)) return view(c, st);
        if (live() && st.status !== 'disconnected') await setServers(null);
        clearTimeout(st.joinTimer);
        st.status = 'disconnected'; st.error = ''; st.noBrowsers = false; st.bySetting = false; st.pinned = false;
        tell(c, st);
        return view(c, st);
      });
      /* Asks a program that runs, once, whether it offers Claude in Chrome; connects it as it starts where Enabled by
         default says so, or as @browser does for a message sent while it started. */
      const probe = () => {
        if (!live()) return Promise.resolve(view(c, st));
        fresh();
        if (!st.probing) {
          st.probing = readDialog().then((d) => {
            const mention = st.wantMention;
            st.wantMention = false;
            if (!d || d.unavailable || st.status !== 'disconnected') return null;
            if (mention) return connect({ bySetting: false }).catch((e) => log(`Claude in Chrome did not connect for @browser: ${messageOf(e)}`));
            if (d.atStartup) connect({ bySetting: true }).catch((e) => log(`Claude in Chrome did not connect as the session started: ${messageOf(e)}`));
            return null;
          }, () => { st.wantMention = false; });
        }
        return st.probing.then(() => view(c, st));
      };
      /* Each program is asked once it has answered initialize. A conversation let go drops its listeners, so each send
         listens again. */
      let unlisten = null;
      const listen = () => {
        if (typeof c.on !== 'function') return;
        if (unlisten) { try { unlisten(); } catch (_) { /* gone */ } }
        unlisten = c.on((ev) => { if (ev && ev.type === 'commands' && live()) probe().catch(() => {}); });
      };
      listen();
      st.probe = probe;
      st.live = live;
      st.disconnect = disconnect;
      st.connect = connect;
      st.readDialog = readDialog;

      c.chromeState = () => { fresh(); return view(c, st); };
      c.chromeProbe = () => probe();
      c.chromeBrowsers = async () => { try { return { browsers: browsersOf(await ask('get_chrome_browsers')) }; } catch (e) { return { error: messageOf(e) }; } };
      c.chromeInfo = async () => {
        let dialog;
        try { dialog = await readDialog(true); } catch (e) { return { error: messageOf(e) }; }
        if (!dialog) return { error: 'Claude Code gave nothing.' };
        if (!dialog.connected || dialog.unavailable) return { dialog, browsers: null };
        const b = await c.chromeBrowsers();
        return { dialog, browsers: b.browsers || null, ...(b.error ? { browsersError: b.error } : {}) };
      };
      c.selectChromeBrowser = async (id) => {
        const deviceId = typeof id === 'string' ? id : '';
        if (!deviceId || deviceId.length > 500) throw ops.refused('Not a browser choice.', 'invalid');
        const r = await ask('select_chrome_browser', { device_id: deviceId });
        return { name: r && typeof r.name === 'string' ? str(r.name, 200) : '' };
      };
      c.setChromeSetting = async (on) => {
        if (typeof on !== 'boolean') throw ops.refused('Not a Claude in Chrome setting edit.', 'invalid');
        const before = await readDialog(true);
        if (!before) throw new Error('Claude Code gave nothing.');
        if (before.unavailable) throw ops.refused(before.unavailable, 'locked');
        const done = await dialogs.runEdit({ launch: await deps.launch(), run, cwd: c.cwd, subcommand: 'edit-chrome-settings', input: { enabledByDefault: on }, what: 'the Claude in Chrome setting' });
        const read = await dialogs.readUntil(() => readDialog(true), (d) => !!d && d.enabledByDefault === on);
        /* The sessions open here connect or let go as Claude Code's panel has its open sessions do. */
        if (read.shown) {
          for (const other of [c, ...conversations().filter((x) => x !== c)]) {
            const o = stateOf(other);
            if (!o || typeof o.probe !== 'function' || (other !== c && !o.live())) continue;
            if (!on) { o.disconnect({ quiet: true }).catch((e) => log(`Claude in Chrome did not let go when the setting turned off: ${messageOf(e)}`)); continue; }
            const atStartup = other === c ? read.value.atStartup : null;
            (atStartup === null ? o.readDialog().then((d) => !!d && !d.unavailable && d.atStartup) : Promise.resolve(atStartup && !read.value.unavailable))
              .then((go) => (go && o.status === 'disconnected' ? o.connect({ bySetting: true }) : null))
              .catch((e) => log(`Claude in Chrome did not connect when the setting turned on: ${messageOf(e)}`));
          }
        }
        const info = await c.chromeInfo();
        return dialogs.settled(info, { shown: read.shown, unconfirmed: done.unconfirmed }, 'value');
      };
      c.connectChrome = () => connect({ bySetting: false });
      c.disconnectChrome = () => disconnect({ quiet: false });

      /* @browser in a message connects before it goes while the program runs; a message that starts the program goes at
         once and connects as soon as the program has answered initialize. */
      const send = c.send;
      if (typeof send === 'function') {
        c.send = (text, extra) => {
          listen();
          if (!mentionsBrowser(text)) return send(text, extra);
          if (!live()) { st.wantMention = true; return send(text, extra); }
          const first = probe().then((v) => (v.offered ? connect({ bySetting: false }) : null))
            .catch((e) => log(`Claude in Chrome did not connect for @browser: ${messageOf(e)}`));
          return first.then(() => send(text, extra));
        };
      }
      c.remoteFields = [...new Set([...(Array.isArray(c.remoteFields) ? c.remoteFields : []), ...FIELDS])];
      c.remoteCalls = [...new Set([...(Array.isArray(c.remoteCalls) ? c.remoteCalls : []), ...CALLS])];
      return c;
    },
  };
}

module.exports = { createChrome, dialogOf, browsersOf, serversOf, unavailableOf, mentionsBrowser, SERVER, SERVER_FLAG, CALLS, FIELDS, UNAVAILABLE, JOIN_WAIT_MS };
