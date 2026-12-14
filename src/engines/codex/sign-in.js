// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Signing Codex in from its own page, as Codex's page does when Codex has no credentials and its model provider takes
 * an OpenAI sign-in (account/read: no account, requiresOpenaiAuth): through the app-server's own login, so that Codex
 * keeps the account where it always does (CODEX_HOME's auth.json).
 *
 * The engine gets (`o` is { sessionId?, channel? }: an open conversation, whose channel is the one meant, or the channel,
 * the default one when not named):
 *   signInState(o)            Promise of { needed, channel }: whether that channel's Codex wants a sign-in now
 *   signInStart({ ...o, how })   Promise of { loginId, url, userCode? }: a ChatGPT sign-in begun ('chatgpt': `url` the
 *                             page to open in the browser, Codex waiting for its answer on this machine) or a device
 *                             code one ('deviceCode': `url` the page where `userCode` is entered)
 *   signInCancel({ ...o, loginId })   Promise of whether Codex cancelled that sign-in
 *   signInApiKey({ ...o, apiKey })    Promise of {} once Codex took the API key
 *   onDidChangeSignIn(fn)     fn({ channel, loginId, success, error }) each time Codex says a sign-in ended
 *                             (account/login/completed), loginId '' for an API key's
 */
const { EngineError } = require('../contract');

const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '');
const messageOf = (e) => String((e && e.message) || e || 'unknown error');
const HOWS = Object.freeze({ chatgpt: 'chatgpt', deviceCode: 'chatgptDeviceCode' });

function create(api) {
  const listeners = new Set();
  const log = (line) => { try { api.log(`sign-in: ${line}`); } catch (_) { /* not logged */ } };
  const nameOf = (o) => {
    const c = o && typeof o.sessionId === 'string' && o.sessionId ? api.open.get(o.sessionId) : null;
    return c && c._channel ? c._channel : api.pick(o && typeof o.channel === 'string' && o.channel ? o.channel : undefined).name;
  };
  const serverOf = (o) => api.server(nameOf(o));
  const refused = (e) => new EngineError('unsupported', messageOf(e).slice(0, 400));

  return {
    engine: {
      async signInState(o = {}) {
        const channel = nameOf(o);
        const s = await api.server(channel);
        const r = await s.request('account/read', {});
        return { needed: !!(r && r.requiresOpenaiAuth === true && !r.account), channel };
      },
      async signInStart(o = {}) {
        const type = HOWS[o && o.how];
        if (!type) throw new EngineError('unsupported', 'Codex signs in with ChatGPT, a device code or an API key.');
        const s = await serverOf(o);
        let r;
        try { r = await s.request('account/login/start', { type }); } catch (e) { log(`account/login/start ${type}: ${messageOf(e)}`); throw refused(e); }
        const url = str(type === 'chatgpt' ? r && r.authUrl : r && r.verificationUrl, 8000);
        if (!/^https?:\/\//i.test(url)) throw new EngineError('unsupported', 'Codex gave no address to sign in at.');
        return { loginId: str(r && r.loginId, 200), url, ...(type === 'chatgptDeviceCode' ? { userCode: str(r && r.userCode, 64) } : {}) };
      },
      async signInCancel(o = {}) {
        const loginId = str(o && o.loginId, 200);
        if (!loginId) return false;
        const s = await serverOf(o);
        try {
          const r = await s.request('account/login/cancel', { loginId });
          return !!(r && r.status === 'canceled');
        } catch (e) { log(`account/login/cancel: ${messageOf(e)}`); return false; }
      },
      async signInApiKey(o = {}) {
        const apiKey = str(o && o.apiKey, 1000).trim();
        if (!apiKey) throw new EngineError('unsupported', 'Enter your OpenAI API key.');
        const s = await serverOf(o);
        let r;
        try { r = await s.request('account/login/start', { type: 'apiKey', apiKey }); } catch (e) { log('account/login/start apiKey failed'); throw refused(e); }
        if (!r || r.type !== 'apiKey') throw new EngineError('unsupported', 'Codex did not take the API key.');
        return {};
      },
      onDidChangeSignIn(fn) {
        if (typeof fn !== 'function') return { dispose() {} };
        listeners.add(fn);
        return { dispose: () => { listeners.delete(fn); } };
      },
    },
    onNotification(method, p, channel) {
      if (method !== 'account/login/completed' || !p || typeof p !== 'object') return;
      const change = { channel: str(channel, 200), loginId: str(p.loginId, 200), success: p.success === true, error: str(p.error) };
      for (const fn of [...listeners]) { try { fn(change); } catch (e) { log(`listener: ${e.message}`); } }
    },
    dispose() { listeners.clear(); },
  };
}

module.exports = { create };
