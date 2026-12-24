// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' side of what only a ChatGPT sign-in has in Codex, replayed against the Codex engine and the stand-in
 * app-server with test/fake-codex/chatgpt.js (the shapes of Codex 0.177's protocol): the speeds as slash commands and
 * Speed rows, switched on and off again; Persistent mode; the banner of a retiring model (chat/src/host/codex-composer.js);
 * Usage & billing in the Codex Settings tab with Use reset and View plans (chat/src/host/codex-settings-panel.js); Cycle
 * Codex Speed (chat/src/host/codex-commands.js); and what is left of them once Codex is signed out. Nothing here signs
 * in or reaches ChatGPT.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const dir = path.join(root, 'src', 'engines', 'codex');
  const host = path.join(root, 'chat', 'src', 'host');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'chatgpt.js');
  const composerPart = require(path.join(host, 'codex-composer.js'));
  const panelPart = require(path.join(host, 'codex-settings-panel.js'));
  const commandsPart = require(path.join(host, 'codex-commands.js'));
  const log = path.join(tmp('codex-chatgpt-ui-log'), 'log.jsonl');
  const sent = (method) => readJsonLines(log)
    .filter((r) => r.method === method).map((r) => r.params);
  const until = async (ok, what, ms = 10000) => {
    const end = Date.now() + ms;
    while (!ok()) { if (Date.now() > end) throw new Error(`gave up waiting for ${what}`); await wait(10); }
  };

  /* A Pro sign-in, as test/parts/96y-codex-chatgpt.js replays it. */
  const T0 = Date.now();
  const main = { limitId: 'codex', limitName: null, planType: 'pro', rateLimitReachedType: null, spendControlReached: null, individualLimit: null,
    credits: { hasCredits: true, unlimited: false, balance: '125.50' },
    primary: { usedPercent: 42, windowDurationMins: 300, resetsAt: Math.floor(T0 / 1000) + 7200 }, secondary: { usedPercent: 7, windowDurationMins: 10080, resetsAt: Math.floor(T0 / 1000) + 400000 } };
  const resets = { availableCount: 1, credits: [
    { id: 'rc-1', resetType: 'codexRateLimits', status: 'available', grantedAt: 1797000000, expiresAt: 1798000000, title: 'Weekly reset', description: 'Restores your 5-hour and weekly limits' }] };
  const efforts = (...names) => names.map((reasoningEffort) => ({ reasoningEffort, description: '' }));
  const models = [
    { id: 'gpt-test', model: 'gpt-test', displayName: 'GPT Test', description: '', hidden: false, isDefault: true, inputModalities: ['text', 'image'],
      defaultReasoningEffort: 'medium', supportedReasoningEfforts: efforts('low', 'medium', 'high'),
      serviceTiers: [{ id: 'fast', name: 'Fast', description: '1.5x speed, increased usage' }, { id: 'ultrafast', name: 'Ultrafast', description: 'The fastest available responses' }],
      defaultServiceTier: 'fast', upgrade: 'gpt-next',
      upgradeInfo: { model: 'gpt-next', upgradeCopy: null, modelLink: null, migrationMarkdown: null, retirementAt: Math.floor(T0 / 1000) + 30 * 86400 } },
    { id: 'gpt-next', model: 'gpt-next', displayName: 'GPT Next', description: '', hidden: false, isDefault: false, inputModalities: ['text'],
      defaultReasoningEffort: 'medium', supportedReasoningEfforts: efforts('low', 'medium', 'high', 'persistent'), serviceTiers: [], defaultServiceTier: null, upgrade: null, upgradeInfo: null },
  ];
  const state = {
    account: { account: { type: 'chatgpt', email: 'someone@example.com', planType: 'pro', workspaceName: null }, requiresOpenaiAuth: true, userId: 'user-1' },
    rateLimits: { accountId: 'acct-1', rateLimits: main, rateLimitsByLimitId: { codex: main }, ordinaryUsageAllowed: true, rateLimitResetCredits: resets, rateLimitUpsell: null },
    usage: { summary: { lifetimeTokens: 52340000, peakDailyTokens: 900000, currentStreakDays: 3, longestStreakDays: 9, longestRunningTurnSec: 1200 },
      dailyUsageBuckets: [{ startDate: '2026-12-13', tokens: 123456 }] },
    models,
    config: { model: 'gpt-test' },
  };
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CODEX_CHATGPT_STATE: JSON.stringify(state) } }], env: process.env });

  const asked = [];
  const answers = { warning: undefined, pick: undefined };
  const opened = [];
  const infos = [];
  const registered = new Map();
  const vscode = {
    Uri: { file: (p) => ({ fsPath: p }), parse: (u) => ({ toString: () => u }), joinPath: (b, ...parts) => ({ fsPath: path.join(b.fsPath, ...parts) }) },
    ViewColumn: { Active: -1 },
    ThemeIcon: class { constructor(id) { this.id = id; } },
    env: { openExternal: async (u) => { opened.push(u.toString()); return true; } },
    window: {
      showWarningMessage: async (text, opts, ...buttons) => { asked.push({ text, buttons }); return answers.warning; },
      showQuickPick: async (items) => { asked.push({ pick: items.map((i) => i.model) }); return answers.pick; },
      showInformationMessage: async (t) => { infos.push(t); },
      showErrorMessage: async (t) => { infos.push(`error: ${t}`); },
    },
    commands: { registerCommand: (id, fn) => { registered.set(id, fn); return { dispose: () => registered.delete(id) }; } },
  };

  let conv = null;
  try {
    conv = await engine.createSession('/w');
    const page = [];
    let commandsChanged = 0;
    const composer = composerPart.createCodexComposer({ conversation: conv, engine: () => engine, post: (m) => page.push(m), vscode, onCommands: () => { commandsChanged++; } });
    const lastOf = (type) => [...page].reverse().find((m) => m.type === type);
    const names = () => composer.pageCommands().map((c) => c.name);

    await section('the speeds, Persistent mode and the banner on a Codex page', async () => {
      composer.onMessage({ type: 'codexReady' });
      await until(() => lastOf('codexSpeeds') && lastOf('codexUpgrade') !== undefined, 'what the sign-in offers');
      eq({ ...lastOf('codexSpeeds'), tiers: lastOf('codexSpeeds').tiers.map(({ kind, ...t }) => t) }, { type: 'codexSpeeds', available: true, selected: 'fast',
        tiers: [{ id: 'fast', name: 'Fast', description: '1.5x speed, increased usage', command: 'fast' },
          { id: 'ultrafast', name: 'Ultrafast', description: 'The fastest available responses', command: 'ultrafast' }] }, 'the Speed rows get each speed, the one in use marked, and the command each is typed as');
      eq([commandsChanged > 0, names().filter((n) => ['fast', 'ultrafast', 'persistent'].includes(n))], [true, ['fast', 'ultrafast']],
        'the page is given /fast and /ultrafast once they are read, and no /persistent, which Codex\'s page gives a ChatGPT sign-in only when the backend shows that effort');
      eq(composer.pageCommands().find((c) => c.name === 'fast').description, 'Turn off Fast and return to standard speed', 'the speed in use says how to turn it off');
      const up = lastOf('codexUpgrade').upgrade;
      eq([up && up.modelName, up && up.replacement.displayName, up && up.hasRetired, up && up.retirementAt > T0], ['GPT Test', 'GPT Next', false, true],
        'the banner names the retiring model and what the conversation switches to');

      await composer.run('ultrafast');
      eq([sent('config/batchWrite').pop().edits[0], sent('thread/settings/update').pop()], [{ keyPath: 'service_tier', value: 'ultrafast', mergeStrategy: 'upsert' },
        { threadId: conv.id, serviceTier: 'ultrafast' }], '/ultrafast writes config.toml and gives it to the open conversation');
      await until(() => lastOf('codexSpeeds').selected === 'ultrafast', 'the speeds read again');
      await composer.run('ultrafast');
      eq(sent('config/batchWrite').pop().edits[0].value, 'default', 'the same command again goes back to standard speed');
      composer.onMessage({ type: 'codexSpeed', tier: 'fast' });
      await until(() => lastOf('codexSpeeds').selected === 'fast', 'the Speed row');
      eq(sent('config/batchWrite').pop().edits[0].value, 'fast', 'a Speed row sets its speed');

      await conv.usePersistent();
      eq([conv.getModel().replace(/^codex\//, ''), (conv.options().find((o) => o.id === 'effort') || {}).value], ['gpt-next', 'persistent'],
        'Persistent mode puts the conversation on the only model with the persistent effort, on that effort');
      await until(() => lastOf('codexUpgrade') && lastOf('codexUpgrade').upgrade === null, 'the banner read again for the new model');
      eq(lastOf('codexUpgrade').upgrade, null, 'and a model with no replacement has no banner');
    });

    /* /persistent as Codex's composer offers it where the sign-in lists it whatever the backend shows: an API key's. */
    await section('/persistent on an API key sign-in: the list of the models that take it, even one, unless the conversation\'s own does', async () => {
      const keyLog = path.join(tmp('codex-chatgpt-ui-key'), 'log.jsonl');
      const keyState = { ...state, account: { account: { type: 'apiKey' }, requiresOpenaiAuth: true }, rateLimits: { error: 'codex account authentication required to read rate limits' } };
      const keyed = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
        env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: keyLog, FAKE_CODEX_CHATGPT_STATE: JSON.stringify(keyState) } }], env: process.env });
      let c = null;
      try {
        c = await keyed.createSession('/w');
        const shown = [];
        const part = composerPart.createCodexComposer({ conversation: c, engine: () => keyed, post: (m) => shown.push(m), vscode, onCommands: () => {} });
        const latest = (type) => [...shown].reverse().find((m) => m.type === type);
        part.onMessage({ type: 'codexReady' });
        await until(() => part.pageCommands().some((x) => x.name === 'persistent'), 'Persistent mode for an API key');
        const asks = asked.length;
        await part.run('persistent');
        eq([latest('codexPersistentModels') && latest('codexPersistentModels').models, c.getModel().replace(/^codex\//, ''), asked.length - asks],
          [[{ model: 'gpt-next', name: 'GPT Next' }], 'gpt-test', 0],
          '/persistent on a model without the persistent effort lists the one that has it for the page, even alone, and asks nothing in VS Code');
        part.onMessage({ type: 'codexUsePersistent', model: 'gpt-next' });
        await until(() => (c.options().find((o) => o.id === 'effort') || {}).value === 'persistent', 'the model picked in the list');
        eq([c.getModel().replace(/^codex\//, ''), (c.options().find((o) => o.id === 'effort') || {}).value], ['gpt-next', 'persistent'],
          'the model picked puts the conversation on it, on the persistent effort');
        eq(shown.filter((m) => m.type === 'note' && /Persistent mode is on/.test(m.text)), [], 'and nothing is said once it is on');
        await until(() => part.pageCommands().some((x) => x.name === 'persistent') && latest('codexPersistent') && latest('codexPersistent').submenu === false, 'Persistent mode read again for the new model');
        const lists = shown.filter((m) => m.type === 'codexPersistentModels').length;
        await part.run('persistent');
        eq(shown.filter((m) => m.type === 'codexPersistentModels').length, lists, '/persistent on a model with the persistent effort puts it on straight away, with no list');
        part.dispose();
      } finally {
        if (c) { try { c.dispose(); } catch (_) { /* gone */ } }
        await keyed.dispose();
      }
    });

    await section('the retiring model\'s banner dismissed on one Codex page is not shown on another', async () => {
      const kept = new Map();
      const memo = { get: (k, d) => (kept.has(k) ? kept.get(k) : d), update: async (k, v) => { kept.set(k, v); } };
      const other = await engine.createSession('/w');
      try {
        const said = (list) => (type) => [...list].reverse().find((m) => m.type === type);
        const first = [];
        const a = composerPart.createCodexComposer({ conversation: other, engine: () => engine, post: (m) => first.push(m), vscode, memo });
        a.onMessage({ type: 'codexReady' });
        await until(() => said(first)('codexUpgrade') !== undefined, 'the first page\'s banner');
        const up = said(first)('codexUpgrade').upgrade;
        eq(up && up.model, 'gpt-test', 'a conversation on the retiring model has the banner');
        a.onMessage({ type: 'codexUpgradeDecided', model: up.model, replacement: up.replacement.model });
        await until(() => Array.isArray(kept.get(composerPart.UPGRADE_KEY)), 'the decision kept');
        eq(kept.get(composerPart.UPGRADE_KEY), ['gpt-test>gpt-next'], 'its × is kept in the extension\'s global state, for the pair of models');
        const second = [];
        const b = composerPart.createCodexComposer({ conversation: other, engine: () => engine, post: (m) => second.push(m), vscode, memo });
        b.onMessage({ type: 'codexReady' });
        await until(() => said(second)('codexUpgrade') !== undefined, 'the second page\'s banner');
        eq(said(second)('codexUpgrade').upgrade, null, 'another page of a conversation on that model gets no banner');
        a.dispose();
        b.dispose();
      } finally { try { other.dispose(); } catch (_) { /* gone */ } }
    });

    await section('Usage & billing in the Codex Settings tab', async () => {
      const posted = [];
      const panels = [];
      vscode.window.createWebviewPanel = (viewType, title) => {
        const listeners = [];
        const p = { viewType, title, webview: { html: '', cspSource: 'x', asWebviewUri: (u) => `webview:${u.fsPath}`, postMessage: async (m) => { posted.push(m); return true; },
          onDidReceiveMessage: (fn) => { listeners.push(fn); return { dispose() {} }; } }, reveal() {}, onDidDispose: () => ({ dispose() {} }), dispose() {},
        say: (m) => Promise.all(listeners.map((fn) => fn(m))) };
        panels.push(p);
        return p;
      };
      const last = (type, pred = () => true) => [...posted].reverse().find((m) => m.type === type && pred(m));
      const settings = panelPart.createCodexSettings({ vscode, extensionUri: { fsPath: path.join(root, 'chat') }, engine: () => engine, channels: () => ['Test'],
        conversation: (id) => (id === conv.id ? { title: 'Plan it', cwd: '/w', channel: 'Test' } : null), folder: () => '/w', openConfig: async () => {} });
      const p = settings.open({ sessionId: conv.id, section: 'usage' });
      await p.say({ type: 'ready' });
      const u = last('section', (m) => m.section === 'usage').data;
      eq([u.why, u.signIn.planName, u.credits.balance, u.resets.available, u.resets.credits.map((c) => c.id), u.limits.map((l) => l.label), u.links.map((l) => l.url)],
        ['', 'Pro', '125.50', 1, ['rc-1'], ['5 hour limit', 'Weekly limit'], ['https://chatgpt.com/pricing/']],
        'Usage & billing reads the plan, its limits, the credits and the resets');
      await p.say({ type: 'useReset', creditId: 'rc-1', key: 'attempt-0001' });
      const spent = sent('account/rateLimitResetCredit/consume').pop();
      eq([spent.creditId, spent.idempotencyKey, last('notice').text, last('notice').ok], ['rc-1', 'attempt-0001', 'Usage limits reset', true],
        'Use reset spends that reset with the key the page gave, and says so');
      eq(last('section', (m) => m.section === 'usage').data.resets.available, 0, 'and the section is read again');
      await p.say({ type: 'useReset', creditId: 'rc-1', key: 'attempt-0001' });
      eq(last('notice').text, 'This reset was already used', 'a retry with the same key spends nothing more, which Codex\'s page words so');
      await p.say({ type: 'useReset', key: 'bad key!' });
      eq(sent('account/rateLimitResetCredit/consume').length, 2, 'a key the page did not make sends nothing');
      await p.say({ type: 'openPlans', url: 'https://chatgpt.com/pricing/' });
      await p.say({ type: 'openPlans', url: 'https://example.com/' });
      eq(opened, ['https://chatgpt.com/pricing/'], 'View plans opens ChatGPT\'s plans and nothing else');
      settings.dispose();
    });

    await section('Cycle Codex Speed', async () => {
      const cmds = commandsPart.createCodexCommands({ vscode, extensionUri: { fsPath: path.join(root, 'chat') }, folder: () => '/w', front: () => conv.id, tell: (t) => infos.push(t),
        conversation: (id) => (id === conv.id ? conv : null),
        backend: { engines: () => [{ id: 'codex', channels: () => [{ name: 'Test' }] }], engine: (id) => (id === 'codex' ? engine : null), engineOf: (id) => (id === conv.id ? 'codex' : '') } });
      const subs = cmds.register();
      const cycle = registered.get(commandsPart.COMMANDS.cycleSpeed);
      eq([await cycle(), infos.slice(-1)[0]], [false, 'Codex offers no other speed for gpt-next.'], 'for the tab in front, whose model has no other speed, it says so');
      const st = await engine.serviceTiers({ channel: 'Test' });
      const seen = [];
      for (let i = 0; i < 3; i++) seen.push(await cycle({ channel: 'Test' }));
      eq([st.selected, seen], ['fast', ['ultrafast', null, 'fast']], 'from Fast it goes Ultrafast, Standard and Fast again');
      eq(infos.slice(-1)[0], 'Codex speed: Fast. Its conversations use it from their next turn.', 'and says which speed is on');
      for (const s of subs) s.dispose();
    });

    await section('once Codex is signed out', async () => {
      await engine.signOut({ sessionId: conv.id });
      await until(() => lastOf('codexSpeeds') && lastOf('codexSpeeds').available === false, 'the speeds read again', 15000);
      eq(names().filter((n) => ['fast', 'ultrafast'].includes(n)), [], 'the speeds\' commands are gone');
      const u = await engine.usageAndBilling({ sessionId: conv.id });
      eq(u.why, 'Not signed in to Codex', 'and Usage & billing only says why');
    });
    composer.dispose();
  } finally {
    if (conv) { try { conv.dispose(); } catch (_) { /* gone */ } }
    await engine.dispose();
  }

  /* Persistent mode's list, for a sign-in Codex's page offers /persistent to: an API key, with the same models. */
  const keyLog = path.join(tmp('codex-chatgpt-ui-key-log'), 'log.jsonl');
  const keyState = { ...state, account: { account: { type: 'apiKey' }, requiresOpenaiAuth: true, userId: null } };
  const keyEngine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: keyLog, FAKE_CODEX_CHATGPT_STATE: JSON.stringify(keyState) } }], env: process.env });
  let keyConv = null;
  try {
    keyConv = await keyEngine.createSession('/w');
    const page = [];
    const composer = composerPart.createCodexComposer({ conversation: keyConv, engine: () => keyEngine, post: (m) => page.push(m), vscode, onCommands: () => {} });
    const lastOf = (type) => [...page].reverse().find((m) => m.type === type);
    await section('Persistent mode\'s list on a Codex page signed in with an API key', async () => {
      composer.onMessage({ type: 'codexReady' });
      await until(() => composer.pageCommands().some((c) => c.name === 'persistent'), 'Persistent mode read for the sign-in');
      const asks = asked.length;
      await composer.run('persistent');
      eq([lastOf('codexPersistentModels') && lastOf('codexPersistentModels').models, keyConv.getModel().replace(/^codex\//, ''), asked.length - asks],
        [[{ model: 'gpt-next', name: 'GPT Next' }], 'gpt-test', 0],
        '/persistent on a model without the persistent effort lists the one that has it for the page, even alone, and asks nothing in VS Code');
      const picked = page.length;
      composer.onMessage({ type: 'codexUsePersistent', model: 'gpt-next' });
      await until(() => (keyConv.options().find((o) => o.id === 'effort') || {}).value === 'persistent', 'the model picked in the list');
      eq([keyConv.getModel().replace(/^codex\//, ''), (keyConv.options().find((o) => o.id === 'effort') || {}).value], ['gpt-next', 'persistent'],
        'the model picked puts the conversation on it, on the persistent effort');
      eq(page.filter((m) => m.type === 'note' && /Persistent mode is on/.test(m.text)), [], 'and nothing is said once it is on');
      /* The change of model has Persistent mode read again. Once a read tells the page after the pick that /persistent
         has no list, the composer has gpt-next as the conversation's own model, and nothing moves the conversation off
         it, so the /persistent below has nothing to list. */
      await until(() => page.slice(picked).some((m) => m.type === 'codexPersistent' && m.submenu === false), 'Persistent mode read again for the new model');
      const lists = page.filter((m) => m.type === 'codexPersistentModels').length;
      await composer.run('persistent');
      eq(page.filter((m) => m.type === 'codexPersistentModels').length, lists, '/persistent on a model with the persistent effort puts it on straight away, with no list');
    });

    /* A change of the conversation's model has Persistent mode read again for the new model. Here the engine's
       persistentModels() is held while that read is under way, so that /persistent is typed after the model changed
       and before the read is over, the order that runs on a slow machine. */
    await section('/persistent typed before Persistent mode is read again for a new model goes by the new model', async () => {
      let hold = null;
      let holding = 0;
      const holdReads = () => {
        let go;
        const released = new Promise((r) => { go = r; });
        hold = { released, release: () => { hold = null; go(); } };
        return hold;
      };
      const given = new Proxy(keyEngine, { get(t, k) {
        if (k === 'persistentModels') return async (o) => { const h = hold; if (h) { holding++; await h.released; } return t.persistentModels(o); };
        const v = t[k];
        return typeof v === 'function' ? v.bind(t) : v;
      } });
      const other = await keyEngine.createSession('/w');
      const shown = [];
      const part = composerPart.createCodexComposer({ conversation: other, engine: () => given, post: (m) => shown.push(m), vscode, onCommands: () => {} });
      const lists = () => shown.filter((m) => m.type === 'codexPersistentModels').length;
      const effortOf = () => (other.options().find((o) => o.id === 'effort') || {}).value;
      const toldSince = (i) => shown.slice(i).some((m) => m.type === 'codexPersistent');
      let h = null;
      try {
        part.onMessage({ type: 'codexReady' });
        await until(() => toldSince(0), 'Persistent mode read for the new conversation');
        eq([other.getModel(), part.pageCommands().some((c) => c.name === 'persistent')], ['codex/gpt-test', true],
          'a new conversation is on gpt-test, which does not take the persistent effort, and has /persistent');

        h = holdReads();
        let reads = holding;
        await other.setModel('codex/gpt-next', { forNew: false });
        await until(() => holding > reads, 'the read of Persistent mode for gpt-next, held');
        let before = lists();
        await part.run('persistent');
        eq([lists() - before, other.getModel(), effortOf()], [0, 'codex/gpt-next', 'persistent'],
          'moved to gpt-next, /persistent puts the persistent effort on straight away, with no list, before Persistent mode is read for gpt-next');
        let at = shown.length;
        h.release();
        await until(() => toldSince(at), 'that read, let go');

        h = holdReads();
        reads = holding;
        await other.setModel('codex/gpt-test', { forNew: false });
        await until(() => holding > reads, 'the read of Persistent mode for gpt-test, held');
        before = lists();
        await part.run('persistent');
        eq([lists() - before, other.getModel()], [1, 'codex/gpt-test'],
          'moved back to gpt-test, /persistent lists the model that takes the effort and leaves the conversation on its own, before Persistent mode is read for gpt-test');
        at = shown.length;
        h.release();
        await until(() => toldSince(at), 'that read, let go');
      } finally {
        if (h) h.release();
        part.dispose();
        try { other.dispose(); } catch (_) { /* gone */ }
      }
    });
    composer.dispose();
  } finally {
    if (keyConv) { try { keyConv.dispose(); } catch (_) { /* gone */ } }
    await keyEngine.dispose();
  }
};
