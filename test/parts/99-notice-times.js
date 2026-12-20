// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Runs last, and checks that each notification shown in the parts before it began with its time (src/notice-time.js)
 * and that none began with "Agent Tower:", which VS Code already shows as the notification's source.
 *
 * The chat pages' notifications that no part before it shows are shown here first, through the same fake VS Code: the
 * work plan's Python download, the OpenCode download, the settings carried over from the extensions Agent Tower
 * replaces, and a supervisor the chat page cannot find. The two that chat/index.js shows from inside activate() are
 * read from its source.
 */
const fs = require('fs');
const path = require('path');
const fake = require('../fake-vscode');

/* What the windows below showed, as their fake VS Code records it. */
const shownHere = [];

/* The fake VS Code of test/fake-vscode.js, with a progress notification that runs its task at once. */
function windowOf() {
  const { vscode, control } = fake.create();
  shownHere.push(control.state.said);
  const window = Object.assign(Object.create(vscode.window), {
    withProgress: async (opts, task) => task({ report() {} },
      { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }),
  });
  return { vscode: Object.assign(Object.create(vscode), { window }), control };
}

async function showChatNotices({ root, tmp }) {
  const chat = path.join(root, 'chat');
  const noticeTime = require(path.join(chat, 'src', 'shared', 'notice-time'));
  const settle = (ms = 10) => new Promise((r) => setTimeout(r, ms));
  const before = process.env.AGENT_TOWER_CHAT_HOME;
  process.env.AGENT_TOWER_CHAT_HOME = tmp('notice-chat-home');
  try {
    /* The work plan's Python download: where python.org has no embeddable build, a failed download, a finished one.
       chat/index.js gives it a `tell` that shows an information notification. */
    const { createWorkPlan, DOWNLOAD } = require(path.join(chat, 'src', 'host', 'work-plan'));
    for (const [build, download] of [
      [() => null, async () => ({ ok: true, said: '' })],
      [() => ({ name: 'amd64' }), async () => ({ ok: false, said: 'offline' })],
      [() => ({ name: 'amd64' }), async () => ({ ok: true, said: '' })],
    ]) {
      const { vscode, control } = windowOf();
      control.state.answers.push(['from python.org?', 'Download']);
      const plan = createWorkPlan({ vscode, extensionPath: chat, storage: tmp('notice-storage'),
        tell: (t) => noticeTime.info(vscode, t), find: async () => null, build, download });
      try { await control.state.handlers[DOWNLOAD](); await settle(); } finally { plan.dispose(); }
    }

    /* The OpenCode download that failed. */
    const { createOpenCodeDownload } = require(path.join(chat, 'src', 'host', 'opencode-download'));
    {
      const { vscode } = windowOf();
      const lib = { VERSION: '0.0.0', asset: () => ({ name: 'opencode.tar.gz', size: 1 }), download: async () => ({ ok: false, said: 'offline' }) };
      await createOpenCodeDownload({ vscode, lib }).run();
      await settle();
    }

    /* The settings two of the extensions it replaces set to different values. */
    const { takePlusSettings } = require(path.join(chat, 'src', 'host', 'plus-settings'));
    {
      const { vscode } = windowOf();
      const user = { 'claudeCodePlus.show.planBar': true, 'codexPlus.planBar': false };
      const memo = new Map();
      const settings = {
        ConfigurationTarget: { Global: 1 },
        workspace: { getConfiguration: (section) => {
          const full = (k) => (section ? `${section}.${k}` : k);
          return { get: (k, d) => (full(k) in user ? user[full(k)] : d), inspect: (k) => ({ key: full(k), globalValue: user[full(k)] }),
            update: async (k, v) => { user[full(k)] = v; } };
        } },
      };
      const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
      const props = Object.assign({}, ...[].concat(pkg.contributes.configuration).map((c) => c.properties));
      await takePlusSettings({ vscode: settings, state: { get: (k) => memo.get(k), update: async (k, v) => { memo.set(k, v); } },
        props, tell: (t) => noticeTime.info(vscode, t) });
      await settle();
    }

    /* A supervisor the chat page cannot find, clicked under a message and on the plan bar. */
    const { ChatPanel } = require(path.join(chat, 'src', 'ui', 'chat-panel'));
    const pageFake = require(path.join(chat, 'test', 'ui', 'fake-vscode'));
    const { createFakeConversation } = require(path.join(chat, 'test', 'ui', 'fake-conversation'));
    {
      const { vscode } = windowOf();
      const page = pageFake.createFakeVscode();
      page.env.language = 'en';
      page.window.showInformationMessage = vscode.window.showInformationMessage;
      const panel = pageFake.createFakePanel();
      const conversation = createFakeConversation({ turns: [] });
      conversation.id = 'ses_notice0001';
      const supervisor = { badge: () => ({ mode: 'auto' }), open: async () => 'nowhere' };
      const c = new ChatPanel({ vscode: page, panel, extensionUri: pageFake.Uri.file(chat), conversation, listModels: async () => [], respond: () => {}, supervisor });
      try {
        panel.fromPage({ type: 'openSupervisor', sessionId: 'fa4efa4e-0000-4000-8000-000000000099', title: 'Lead' });
        panel.fromPage({ type: 'openSupervisor', sessionId: 'fa4efa4e-0000-4000-8000-000000000099', title: 'Lead', from: 'planBar' });
        await settle(20);
      } finally { c.dispose(); }
    }
  } finally {
    if (before === undefined) delete process.env.AGENT_TOWER_CHAT_HOME; else process.env.AGENT_TOWER_CHAT_HOME = before;
  }
}

/* The notifications chat/index.js shows with a text written where it shows it, as `file:line text`, for those whose
   text starts with the product's name. */
function prefixedInIndex(root) {
  const text = fs.readFileSync(path.join(root, 'chat', 'index.js'), 'utf8');
  const shows = /(?:\btell\(|\bwarn\(|\bnoticeTime\.(?:info|warning|error)\(\s*vscode\s*,)\s*([`'"])(Agent Tower|\$\{brand\.displayName\}):/g;
  const out = [];
  for (let m; (m = shows.exec(text));) out.push(`chat/index.js:${text.slice(0, m.index).split('\n').length} ${m[0]}`);
  return out;
}

module.exports = async ({ eq, root, tmp }) => {
  await showChatNotices({ root, tmp });
  eq([].concat(...shownHere).filter((s) => s.kind !== 'info' || !s.buttons.length).length, 7,
    'the chat pages\' three Python download notifications, the OpenCode one, the settings one and the two supervisor ones are shown here');
  eq(fake.unstamped.slice(0, 5), [], 'every notification shown in the parts before this one starts with its time');
  eq(fake.prefixed.slice(0, 5), [], 'and none of them starts with "Agent Tower:", nor do the chat pages\' download, settings and supervisor notifications');
  eq(prefixedInIndex(root), [], 'nor does any notification chat/index.js shows with its text written there');
};
