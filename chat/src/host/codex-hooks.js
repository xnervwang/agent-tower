// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of Review hooks in a Codex conversation's message box, as Codex's own composer has it
 * (chat/media/codex-hooks.js draws it): while the conversation's folder has hooks that are on, not managed, and new or
 * changed since the user last trusted them, a button that says how many, which opens the dialog that trusts the ones
 * picked, or all of them.
 *
 * The hooks are the engine's hookList for the conversation's folder, read once the page has loaded and again each time
 * Codex says its hooks changed (onDidChangeCodexSettings, what 'hooks'), and go to the page as 'codexHooks' { hooks:
 * [{ key, eventName, trustStatus, source, sourcePath, pluginId, command, matcher, handlerType, statusMessage }] },
 * sorted by key as Codex's composer sorts them. 'codexTrustHooks' { keys } trusts the ones named with setHookState,
 * each with the currentHash hookList gave for it, and is answered by 'codexHooksDone' { ok } or { ok: false, error:
 * 'overridden' | 'failed' } ('overridden' when another layer of Codex's configuration overrides the setting);
 * 'codexHooksSettings' { sources? } opens Codex Settings at its Hooks section, at the one layer of Codex's configuration
 * that `sources` (the sources of the hooks that gave a hook's feedback) are in, if they are in one (codex-settings.js
 * hooksLayer). 'codexHooksRead' reads them again: the page says it
 * once the line over its box about the work plan hooks goes (chat/media/codex-composer.js), as the window may have
 * installed the work plan plugin meanwhile with another app-server, whose hooks a trust dialog then left untrusted.
 * The window asks the same of the open pages with no such line (followPlan, below) each time the work plan lists
 * another set of hooks waiting for trust: it installs, loads and trusts them with that other app-server, which tells
 * the conversations' own nothing.
 *
 * The parts that read in the same run of code, as every page does on one event, share one hookList for each channel
 * and folder (listTogether).
 *
 *   followPlan(plan, pages, waits)
 *              each time plan.onDidChangeHooks fires (codex-work-plan.js), each page of pages() (the chat panels)
 *              that has a Codex composer and whose conversation has no message waiting (`waits(conversation)` false)
 *              reads its hooks again; a page whose message waits reads them once the wait ends. Returns a disposable
 */
const brand = require('../brand');
const { hooksLayer } = require('../../media/codex-settings');

const MAX_HOOKS = 100;
const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '');
const messageOf = (e) => String((e && e.message) || e || 'unknown error');

/* The channel a conversation runs on as its options name it, which they do with two channels or more; '' with one,
   which every conversation runs on. */
function channelOf(conversation) {
  try {
    const o = conversation && typeof conversation.options === 'function' ? (conversation.options() || []).find((x) => x && x.id === 'channel') : null;
    return o ? String(o.value || '') : '';
  } catch (_) { return ''; }
}
/* The hookList reads begun in the current run of code, by engine and then by channel and folder; dropped once that
   run is over, so that a read asked for after a change never takes an answer asked for before it. */
let together = null;
function listTogether(e, key, call) {
  if (!together) { together = new Map(); queueMicrotask(() => { together = null; }); }
  let mine = together.get(e);
  if (!mine) together.set(e, (mine = new Map()));
  if (!mine.has(key)) { let p; try { p = Promise.resolve(call()); } catch (err) { p = Promise.reject(err); } mine.set(key, p); }
  return mine.get(key);
}

/* Whether a hook of hookList() waits for the user's trust before it runs, as Codex's composer counts them. */
const waitsForTrust = (h) => !!h && h.enabled !== false && h.isManaged !== true && (h.trustStatus === 'untrusted' || h.trustStatus === 'modified');

/* The hooks of hookList() the dialog lists, every field checked, by key. */
function hooksForPage(list) {
  return (Array.isArray(list) ? list : []).filter((h) => waitsForTrust(h) && str(h.key)).slice(0, MAX_HOOKS)
    .map((h) => ({ key: str(h.key), eventName: str(h.eventName, 80), trustStatus: h.trustStatus, source: str(h.source, 80), sourcePath: str(h.sourcePath, 4096),
      pluginId: str(h.pluginId, 200) || null, command: str(h.command, 4000), matcher: str(h.matcher, 400) || null, handlerType: str(h.handlerType, 40),
      statusMessage: str(h.statusMessage, 400) || null }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/*
 * The part for one chat page: `conversation` its Codex conversation, `engine()` the Codex engine (or null), `post(msg)`
 * posts to the page, `vscode` runs Codex Settings. Returns { ready(), onMessage(msg), dispose() }.
 * With the conversation host the engine is the host's as the window sees it (src/agent-host/remote.js engineView):
 * hookList and setHookState go to the app-server that holds the conversation there, and onDidChangeCodexSettings is
 * the host's, so reading, trusting and reading again after a config reload go as they do without the host.
 */
function createCodexHooks({ conversation, engine, post, vscode, log = () => {} } = {}) {
  const sid = () => String((conversation && conversation.id) || '');
  const cwd = () => String((conversation && conversation.cwd) || '');
  const codex = () => { try { const e = typeof engine === 'function' ? engine() : null; return e && typeof e === 'object' ? e : null; } catch (_) { return null; } };
  const say = (msg) => { try { post(msg); } catch (_) { /* the page has gone */ } };
  let disposed = false;
  /* Whether the page has loaded: before that, 'codexHooksRead' reads nothing, as ready() reads them then. */
  let loaded = false;
  let off = null;
  /* The hooks last read, by key, for the hash each is trusted with. */
  let known = new Map();

  async function read() {
    const e = codex();
    if (disposed || !e || typeof e.hookList !== 'function' || !cwd()) return;
    let hooks = [];
    try {
      const r = await listTogether(e, `${channelOf(conversation)}\u0000${cwd()}`, () => e.hookList({ sessionId: sid(), cwd: cwd() }));
      const all = r && Array.isArray(r.hooks) ? r.hooks : [];
      known = new Map(all.filter((h) => h && str(h.key)).map((h) => [str(h.key), str(h.currentHash, 400)]));
      hooks = hooksForPage(all);
    } catch (err) { log(`hooks of ${sid()}: ${messageOf(err)}`); }
    if (!disposed) say({ type: 'codexHooks', hooks });
  }

  function follow() {
    if (off || disposed) return;
    const e = codex();
    if (!e || typeof e.onDidChangeCodexSettings !== 'function') return;
    try { off = e.onDidChangeCodexSettings((ev) => { if (ev && ev.what === 'hooks') read(); }); } catch (_) { off = null; }
  }

  async function trust(keys) {
    const e = codex();
    const hooks = (Array.isArray(keys) ? keys : []).map((k) => str(k)).filter((k) => k && known.get(k)).map((key) => ({ key, trustedHash: known.get(key) }));
    if (!e || typeof e.setHookState !== 'function' || !hooks.length) { say({ type: 'codexHooksDone', ok: false, error: 'failed' }); return; }
    try {
      await e.setHookState({ sessionId: sid(), cwd: cwd(), hooks });
      say({ type: 'codexHooksDone', ok: true });
    } catch (err) {
      log(`trusting the hooks of ${sid()}: ${messageOf(err)}`);
      say({ type: 'codexHooksDone', ok: false, error: /overrides this setting/i.test(messageOf(err)) ? 'overridden' : 'failed' });
    }
    await read();
  }

  return {
    ready() { loaded = true; follow(); return read(); },
    onMessage(msg) {
      if (!msg || disposed) return false;
      if (msg.type === 'codexTrustHooks') { trust(msg.keys); return true; }
      if (msg.type === 'codexHooksRead') { if (loaded) read(); return true; }
      if (msg.type === 'codexHooksSettings') {
        const source = hooksLayer(Array.isArray(msg.sources) ? msg.sources.slice(0, 50).map((x) => str(x, 80)) : []);
        Promise.resolve(vscode.commands.executeCommand(`${brand.prefix}.openCodexSettings`, { sessionId: sid(), section: 'hooks', ...(source ? { source } : {}) }))
          .catch((err) => log(`opening Codex Settings: ${messageOf(err)}`));
        return true;
      }
      return false;
    },
    dispose() {
      disposed = true;
      if (off) { try { off.dispose(); } catch (_) { /* gone */ } off = null; }
    },
  };
}

function followPlan(plan, pages, waits = () => false) {
  if (!plan || typeof plan.onDidChangeHooks !== 'function') return { dispose() {} };
  return plan.onDidChangeHooks(() => {
    let list = [];
    try { list = [...pages()]; } catch (_) { list = []; }
    for (const c of list) {
      if (!c || c.disposed || !c.codexComposer) continue;
      let busy = false;
      try { busy = !!waits(c.conversation); } catch (_) { busy = false; }
      if (!busy) { try { c.codexComposer.onMessage({ type: 'codexHooksRead' }); } catch (_) { /* the page has gone */ } }
    }
  });
}

module.exports = { createCodexHooks, followPlan, hooksForPage, waitsForTrust };
