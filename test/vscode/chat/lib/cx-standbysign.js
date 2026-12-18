// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat sidebar of a window whose conversations run in the conversation host (agentTower.chat.runInBackground), with
 * new conversations Codex's and Codex signed out, opened while the window is not connected to a host, for
 * test/vscode/chat/run.js (step cx-standbysign). A window of its own, with a home of its own, so that its host is its
 * own; its Codex channel is the stand-in app-server (test/fake-codex-app-server.js) with no account and a model provider
 * that takes an OpenAI sign-in (test/fake-codex/account.js).
 *
 * Before the sidebar is opened the step does what Stop Background Conversations does (src/host/background.js), once the
 * host the window started as it opened answers: it marks the host stopped by the user and asks the host to stop, so
 * that the window is not connected and does not connect again by itself. The sidebar then asks for its new Codex
 * conversation, which starts a host as creating any conversation does; the view shows Codex's sign-in page, as without
 * the host, and holds no conversation waiting for its first message. The window and its host are stopped at the end.
 */
const path = require('path');
const fs = require('fs');
const { readSignIn } = require('./cx-chrome');
const { hostProcesses } = require('./agent-host');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };

/* The user settings of the step's window, its Codex channel's requests logged to `log`. */
function settings(log) {
  const account = { account: { account: null, requiresOpenaiAuth: true } };
  return {
    'agentTower.chat.runInBackground': true,
    'agentTower.chat.engine': 'codex',
    'agentTower.chat.codex.channels': [{ name: 'Codex sign-in', program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_EXTRA: path.join(ROOT, 'test', 'fake-codex', 'account.js'), FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(account), FAKE_CODEX_LOG: log } }],
  };
}

/* The methods the stand-in was asked, in order. */
function asked(log) {
  try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l).method; } catch (_) { return '?'; } }); } catch (_) { return []; }
}

/* The last `n` lines of each file under `dir` whose name `pick` takes, by file, as far as `depth` folders down. */
function tails(dir, pick, n, depth = 6) {
  const out = {};
  const walk = (p, left) => {
    let names = [];
    try { names = fs.readdirSync(p, { withFileTypes: true }); } catch (_) { return; }
    for (const e of names) {
      const f = path.join(p, e.name);
      if (e.isDirectory() && left > 0) walk(f, left - 1);
      else if (e.isFile() && pick(f)) { try { out[path.relative(dir, f)] = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).slice(-n); } catch (_) { /* gone */ } }
    }
  };
  walk(dir, depth);
  return out;
}

/* What says why a host runs after the stop: the mark, the hosts' own logs, and the lines of the window's chat log about
   the host (its user folder is user-standbysign beside the home, test/vscode/chat/run.js). */
function hostClues(d, home, stopped) {
  const user = path.join(path.dirname(home), 'user-standbysign', 'logs');
  const chat = tails(user, (f) => /Agent Tower Chat\.log$/.test(f), 400);
  return {
    marked: stopped.marked(d),
    hostLogs: tails(d.instances, (f) => /host\.log$/.test(f), 30, 2),
    chatLog: Object.fromEntries(Object.entries(chat).map(([f, lines]) => [f, lines.filter((l) => /host|stopp|start|connect/i.test(l)).slice(-40)])),
  };
}

/* t: { check, shot, until, sleep, open, home, log }: open() the step's window, as lib/window.js open() returns it with
   ext() for the chat's handle, on home `home` with the user settings of settings(log). */
async function run(t) {
  const { check, shot, until, sleep, home, log } = t;
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost, markStopped } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const stopped = require(path.join(ROOT, 'src', 'agent-host', 'stopped.js'));
  const base = path.join(home, '.agent-tower');
  const d = dirs(base);
  let w = null;
  try {
    w = await t.open();
    const state = () => w.ext('return api.test.sidebar();').catch(() => null);
    const where = await state();
    if (!check(!!where && !!PARTS[where.viewId], 'cx-standbysign: the window\'s chat pages have a sidebar view', where)) return;
    check(!where.standby && !where.current, 'cx-standbysign: before the sidebar is opened it holds no conversation', where);
    if (!check(await w.ext('return api.test.usesHost();').catch(() => false), 'cx-standbysign: the window\'s conversations run in the conversation host')) return;

    /* Wait until the host the window started on opening answers, as a host the command stops has done: a host still
       starting is not listening yet, so the stop would not reach it and it would keep running once it listens. If no
       host process runs, the window started none. */
    const up = await until(async () => (hostProcesses(base).length === 0 || Array.isArray(await askHost('conversations', { d }).catch(() => null)) ? true : null), 30000);
    /* Stop Background Conversations: the mark, then the host's stop. */
    markStopped(d);
    await askHost('stop', { d }).catch(() => null);
    const none = await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    if (!check(!!up && !!none && stopped.marked(d), 'cx-standbysign: no conversation host runs, and the window has marked the host as stopped by the user', { up: !!up, hosts: hostProcesses(base), ...hostClues(d, home, stopped) })) return;

    /* The sidebar opened: it asks for its new Codex conversation while the window is not connected. */
    const part = PARTS[where.viewId];
    await w.call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand(arg + ".focus");', where.viewId).catch(() => {});
    const home1 = await until(async () => {
      const area = await w.page.locator(part).first().boundingBox().catch(() => null);
      if (!area) return null;
      for (const fr of w.page.frames()) {
        try {
          if (!(await fr.$('#cxSignIn:not([hidden])'))) continue;
          let top = fr;
          while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
          const el = top.parentFrame() ? await top.frameElement() : null;
          const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
          if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
        } catch (_) { /* detached */ }
      }
      return null;
    }, 90000);
    const now = await state();
    if (!check(!!home1, 'cx-standbysign: the sidebar shows Codex\'s sign-in page', { sidebar: now, asked: asked(log).slice(-20) })) return;
    const page = await until(() => home1.evaluate(readSignIn).then((s) => (s && s.ways.length ? s : null)), 10000);
    check(!!page && page.question === 'How do you want to sign in?' && page.ways.map((x) => x.name).join(', ') === 'Sign in with ChatGPT, Use API Key, Use device code',
      'cx-standbysign: with the question and the three ways in', page);
    check(!!now && !now.standby && !now.current, 'cx-standbysign: and holds no Codex conversation waiting for its first message', now);
    check(asked(log).includes('account/read') && hostProcesses(base).length === 1 && !stopped.marked(d),
      'cx-standbysign: Codex was asked for its account in the conversation host, which the sidebar started as making a conversation would', { asked: asked(log), hosts: hostProcesses(base), marked: stopped.marked(d) });
    await shot('cxsbs1-host-signin', { on: w.page, features: ['codex-host-sidebar-signin'], part,
      expect: 'A window whose chat sidebar\'s whole view is Codex\'s sign-in page: "Codex" as a wordmark at the top, the bold question "How do you want to sign in?", a card filled with the blue button colour, "Sign in with ChatGPT", and under it a framed list of two cards, "Use API Key" and "Use device code". No message box and no conversation page in the view.' });
  } finally {
    if (w) await w.close().catch(() => {});
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
    await sleep(300);
  }
}

module.exports = { run, settings };
