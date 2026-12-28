// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's config.toml read again by this engine's app-servers, after it was written by another one.
 *
 * An app-server reads config.toml as it starts, and again when a write asks it to (config/batchWrite with
 * reloadUserConfig). A conversation it has loaded runs the hooks, and the trust in them, of what it read last: a
 * thread/resume of it while it is loaded, or a thread/settings/update, changes nothing, and nothing makes the
 * app-server look at the file again on its own (Codex 0.177 measured). A conversation started after the write reads the
 * file anew. So a trust that another app-server writes, such as the work plan's
 * (chat/src/host/codex-work-plan.js), reaches only the conversations started after it, until the app-server of the
 * others reads the file again. Codex's own panel writes the trust on the app-server its conversations run in, with
 * reloadUserConfig, and they run the hooks from their next turn.
 *
 * The engine method reloadUserConfig() has each app-server of this engine that has started read config.toml again,
 * with a config/batchWrite of no edits, which leaves the file as it is: the conversations it has loaded run the hooks it
 * now trusts from their next turn, and a turn under way ends as it began. What a conversation was opened or set with
 * (its model, effort, approval mode and sandbox, its goal, its queued messages) is its own and stays. No app-server is
 * started for it. Resolves to { reloaded: [channel], failed: [{ channel, error }] }.
 *
 * Once an app-server has read the file again, what the engine had cached from it for new conversations (the model,
 * effort and approval settings config/read gave for each folder) is dropped (api.forgetConfig), so that a conversation
 * started afterwards reads them anew: a model another window or Codex's own panel picked, which it writes there for the
 * conversations started after it, is the one a new conversation here starts on too.
 *
 * A page counts the hooks waiting for trust when it loads and when the engine says the hooks changed, and a trust
 * written by another app-server says nothing to this engine. So once a channel's app-server has read the file again,
 * the settings part says the hooks changed (settings.js configReloaded, onDidChangeCodexSettings with what 'hooks'),
 * and each open page reads its hooks again: the Review hooks button goes as soon as none waits, as it does in Codex's
 * own panel once they are trusted.
 *
 * Another VS Code window that loads an engine of its own (no conversation host) has app-servers of its own, and what
 * they write, or what Codex's terminal interface writes, tells this engine nothing either. So once a conversation is
 * made here, and while an app-server of this engine runs, the config.toml of each CODEX_HOME they run with is looked at
 * every WATCH_MS (ctx.configWatchMs in its place; 0 looks at none): when what it holds differs from what it held when
 * first looked at, or when it was last read again here, the app-servers of that home read it again as above, in the
 * background (they count as no use of an app-server, and none is started), and the pages read their hooks again. What
 * the file holds decides, not its times: a write that leaves it as it was, as an editor saving it unchanged makes, is
 * no change. reloadUserConfig() takes what each file holds before it asks, so that what it had read again is not read
 * again once more at the next look.
 *
 * `configWatch` { check() } is one look, a Promise of the channels whose app-servers read the file again.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/* How often config.toml is looked at. */
const WATCH_MS = 2000;

const fileOf = (home) => path.join(home, 'config.toml');
/* What changes with each write of the file: '' when there is none. */
const stampOf = (st) => (st ? `${st.ino}:${st.size}:${st.mtimeMs}:${st.ctimeMs}` : '');
const digestOf = (buf) => (buf ? crypto.createHash('sha256').update(buf).digest('hex') : '');
/* config.toml of `home` as it is now: { stamp, digest }. */
function readNow(home) {
  try {
    const st = fs.statSync(fileOf(home));
    return { stamp: stampOf(st), digest: digestOf(fs.readFileSync(fileOf(home))) };
  } catch (_) { return { stamp: '', digest: '' }; }
}
/* The same, read in the background; `was` as it is when the file has not been written since, and null when it was
   being written while it was read, to be looked at again. */
async function readLater(home, was) {
  const file = fileOf(home);
  const stat = () => fs.promises.stat(file).then(stampOf, () => '');
  const stamp = await stat();
  if (was && stamp === was.stamp) return was;
  const buf = stamp ? await fs.promises.readFile(file).catch(() => null) : null;
  if (await stat() !== stamp) return null;
  return { stamp, digest: digestOf(buf) };
}

function create(api) {
  /* The settings part, which tells the pages the hooks changed. */
  const settingsPart = () => (api.features || []).find((f) => f && typeof f.configReloaded === 'function') || null;
  const quietly = typeof api.quietly === 'function' ? api.quietly : (fn) => fn();
  /* Has the app-servers of channels `names` read config.toml again; `background` in a background read's context. */
  async function reloadOn(names, { background = false } = {}) {
    const reloaded = [];
    const failed = [];
    await Promise.all(names.map(async (name) => {
      try {
        const s = await (background ? quietly(() => api.server(name)) : api.server(name));
        await s.request('config/batchWrite', { edits: [], filePath: null, expectedVersion: null, reloadUserConfig: true });
        if (typeof api.forgetConfig === 'function') api.forgetConfig(s);
        reloaded.push(name);
        const part = settingsPart();
        if (part) { try { part.configReloaded(name); } catch (e) { api.log(`after config.toml was read again by ${name}: ${(e && e.message) || e}`); } }
      } catch (e) {
        failed.push({ channel: name, error: String((e && e.message) || e) });
      }
    }));
    return { reloaded: reloaded.sort(), failed };
  }
  const said = (r) => `${r.reloaded.length ? r.reloaded.join(', ') : 'no channel'}${r.failed.length ? `; not by ${r.failed.map((f) => `${f.channel} (${f.error})`).join(', ')}` : ''}`;

  /* config.toml of each home looked at, as it was at the last look: home -> { stamp, digest }. */
  const seen = new Map();
  const everyMs = Number.isFinite(api.ctx && api.ctx.configWatchMs) ? api.ctx.configWatchMs : WATCH_MS;
  let timer = null;
  let looking = null;
  let stopped = false;
  /* The channels of the running app-servers, by the home they run with. */
  const byHome = () => {
    const out = new Map();
    for (const o of api.ownServers()) {
      const home = api.codexHomeOf(o);
      if (!home) continue;
      if (!out.has(home)) out.set(home, []);
      out.get(home).push(o.name);
    }
    return out;
  };
  function check() {
    if (looking) return looking;
    looking = (async () => {
      const channels = [];
      const homes = byHome();
      for (const home of [...seen.keys()]) if (!homes.has(home)) seen.delete(home);
      for (const [home, names] of homes) {
        const was = seen.get(home);
        const now = await readLater(home, was);
        if (!now || now === was) continue;
        seen.set(home, now);
        if (!was || now.digest === was.digest) continue;
        const r = await reloadOn(names, { background: true });
        api.log(`config.toml in ${home} changed: read again by the app-server of ${said(r)}`);
        channels.push(...r.reloaded);
      }
      return channels.sort();
    })().finally(() => { looking = null; });
    return looking;
  }
  const watch = () => {
    if (timer || stopped || !(everyMs > 0)) return;
    timer = setTimeout(() => {
      timer = null;
      if (stopped) return;
      if (!api.ownServers().length) { seen.clear(); return; }
      check().catch((e) => api.log(`looking at config.toml: ${(e && e.message) || e}`)).then(watch);
    }, everyMs);
    if (timer.unref) timer.unref();
  };

  return {
    configWatch: { check },
    engine: {
      async reloadUserConfig() {
        const own = api.ownServers();
        const before = new Map();
        for (const o of own) { const home = api.codexHomeOf(o); if (home && !before.has(home)) before.set(home, readNow(home)); }
        const r = await reloadOn(own.map((o) => o.name));
        if (!r.failed.length) for (const [home, now] of before) if (seen.has(home)) seen.set(home, now);
        api.log(`config.toml read again by the app-server of ${said(r)}`);
        return r;
      },
    },
    /* What the file of its home holds as the conversation is made, which a later look compares with. */
    conversation(conv) {
      const home = api.codexHomeOf(conv && conv._server);
      if (home && !seen.has(home)) seen.set(home, readNow(home));
      watch();
      return {};
    },
    dispose() {
      stopped = true;
      if (timer) { clearTimeout(timer); timer = null; }
    },
  };
}

module.exports = { create };
