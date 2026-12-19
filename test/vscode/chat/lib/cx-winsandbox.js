// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The banner of Codex's Windows sandbox setup on a Codex conversation's page, for test/vscode/chat/run.js, on Windows
 * only: elsewhere Codex has no such sandbox and the step notes that it is skipped. The Codex channel is pointed at the
 * stand-in app-server (test/fake-codex-app-server.js) with a handler of this step's that answers
 * windowsSandbox/readiness with notConfigured, no sign-in needed and config.toml's Ask for approval. A new Codex
 * conversation's page then shows, over its message box, "Finish Windows setup to continue" with Windows's logo,
 * "Finish setup before creating files, editing code, or taking actions" and Continue, and its approval mode button
 * says Ask for approval. As Codex's own page does then, the conversation runs read only: a message sent from it goes,
 * its turn/start carrying Codex's Read only settings (the :read-only profile, approvals on request, the user asked).
 * On a channel whose requirements leave Read only out (no read-only sandbox, approvals on request only), the
 * conversation keeps Ask for approval and a message sent brings up the dialog "Unable to send message" with "Set up
 * Agent sandbox to continue", the message staying in the box and nothing going to Codex. Continue is not pressed: on a real Codex it changes the
 * system's settings. Then another such conversation's channel is swapped, its page open, for one whose program does
 * not exist, as when the setting goes back to its default on a computer without Codex: the banner goes and the
 * extension host still answers within 10 s. Each conversation's tab closes by the id it is named by (lib/own-tabs.js), and the channel goes back to its
 * default afterwards.
 */
const fs = require('fs');
const path = require('path');
const { ownTabsClosed, chatTabs, closeNew } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const KEPT_BACK = 'Set up Agent sandbox to continue';
const READ_ONLY = { permissions: ':read-only', approvalPolicy: 'on-request', approvalsReviewer: 'user' };
/* What the stand-in answers besides its own: a Windows sandbox that was never set up, and the administrator's
   `requirements`; with them, Codex's built-in permission profiles too, so that the mode menu reads them. */
const handlerOf = (requirements = null) => `'use strict';
const requirements = ${JSON.stringify(requirements)};
module.exports = { handle(method, params, fake) {
  if (method === 'windowsSandbox/readiness') { fake.reply({ status: 'notConfigured' }); return true; }
  if (method === 'configRequirements/read') { fake.reply({ supportsIndependentSpeedModes: null, requirements }); return true; }
  if (method === 'permissionProfile/list' && requirements) {
    fake.reply({ data: [':read-only', ':workspace', ':danger-full-access'].map((id) => ({ id, description: null, allowed: true })), nextCursor: null });
    return true;
  }
  if (method === 'account/read') { fake.reply({ account: null, requiresOpenaiAuth: false }); return true; }
  if (method === 'config/read') { fake.reply({ config: { approval_policy: 'on-request', sandbox_mode: 'workspace-write', skills: { config: [] } } }); return true; }
  /* Never pressed here; were it pressed, nothing on this machine changes. */
  if (method === 'windowsSandbox/setupStart') { fake.reply({ started: false }); return true; }
  return false;
} };
`;
const HANDLER = handlerOf();
/* Requirements that leave Read only out, and Full access with it, whose row the mode menu then disables. */
const NO_READ_ONLY = { allowedSandboxModes: ['workspace-write'], allowedApprovalPolicies: ['on-request'] };

/* What the page shows of the banner, the dialog and the box. */
function readPage() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const wrap = document.querySelector('.cx-winsandbox-wrap');
  const box = wrap && wrap.querySelector('.cx-winsandbox');
  const form = document.getElementById('composer');
  const b = box ? box.getBoundingClientRect() : null;
  const f = form ? form.getBoundingClientRect() : null;
  const cover = document.querySelector('.sb-cover');
  const dialog = cover && !cover.hidden ? cover.querySelector('[role=dialog]') : null;
  return {
    banner: box ? { title: text(box.querySelector('.cx-winsandbox-title')), detail: text(box.querySelector('.cx-winsandbox-desc')),
      buttons: [...box.querySelectorAll('button')].map((x) => text(x) || x.getAttribute('aria-label')), logo: !!box.querySelector('.cx-win-logo'),
      role: box.getAttribute('role'), above: !!(b && f && b.bottom <= f.top + 1 && f.top - b.bottom < 40), shown: !!(b && b.width > 0 && b.height > 0) } : null,
    dialog: dialog ? { title: text(dialog.querySelector('.sb-title')), text: text(dialog.querySelector('.sb-text')) } : null,
    input: document.getElementById('input').value, users: document.querySelectorAll('#log .msg.user').length,
    mode: text(document.querySelector('#tools .cx-mode .cx-mode-words')),
    fullOff: !!(document.querySelector('#mode option[value="full-access"]') || {}).disabled,
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out } = t;
  if (process.platform !== 'win32') {
    console.log(`  note  cx-winsandbox: Codex's Windows sandbox setup shows only on Windows, so its banner is not checked on ${process.platform}`);
    return;
  }
  const { setting } = require('./window').helpers(call);
  const work = path.join(out, 'cx-winsandbox');
  fs.mkdirSync(work, { recursive: true });
  const handler = path.join(work, 'winsandbox-handler.js');
  const noReadOnlyHandler = path.join(work, 'winsandbox-handler-no-read-only.js');
  const log = path.join(work, 'app-server.jsonl');
  const noReadOnlyLog = path.join(work, 'app-server-no-read-only.jsonl');
  fs.writeFileSync(handler, HANDLER);
  fs.writeFileSync(noReadOnlyHandler, handlerOf(NO_READ_ONLY));
  const requests = (method, file = log) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return {}; } })
    .filter((r) => r.method === method).map((r) => r.params || {}) : []);
  const asked = (method, file = log) => requests(method, file).length;
  const settingsOf = (params) => (params ? { permissions: params.permissions, approvalPolicy: params.approvalPolicy, approvalsReviewer: params.approvalsReviewer } : null);
  /* The window's chat tabs as the step began: each conversation it opens is closed by its id, whatever a step before
     left open. */
  const had = await chatTabs(call);
  /* A channel of its own: the engine goes on using an app-server an earlier step started under the same name. */
  await setting('agentTower.chat.codex.channels', [{ name: 'Sandbox stand-in', program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: handler, FAKE_CODEX_LOG: log } }]);
  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    await sleep(1500);
    const chat = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (!check(!!chat, 'a new Codex conversation opens on the stand-in app-server')) return;
    const seen = await until(async () => { const r = await chat.evaluate(readPage); return r.banner && r.banner.shown ? r : null; }, 20000);
    if (!check(!!seen, 'with Codex\'s sandbox not set up, the Codex page shows the Windows setup banner', seen || await chat.evaluate(readPage))) return;
    check(seen.banner.title === 'Finish Windows setup to continue' && seen.banner.detail === 'Finish setup before creating files, editing code, or taking actions'
      && seen.banner.buttons.join(', ') === 'Continue' && seen.banner.logo && seen.banner.role === 'status',
    "it has Codex's words, Windows's logo and Continue", seen.banner);
    check(seen.banner.above, 'right over the message box, where the other banners go', seen.banner);
    check(asked('windowsSandbox/readiness') >= 1, 'the engine asked Codex whether its sandbox is ready', asked('windowsSandbox/readiness'));
    const named = await until(async () => { const r = await chat.evaluate(readPage); return r.mode === 'Ask for approval' ? r : null; }, 10000);
    check(!!named, 'its approval mode button says Ask for approval, Codex\'s page\'s name for the Read only mode it runs in until the sandbox is set up', named || await chat.evaluate(readPage));
    await shot('cxw1-winsandbox-banner', { features: ['codex windows sandbox'], part: '#workbench\\.parts\\.editor',
      expect: 'A new Codex conversation. Right above the message box a banner with round corners: at its left Windows\'s logo of four coloured squares, then "Finish Windows setup to continue" in bold with "Finish setup before creating files, editing code, or taking actions" in grey under it, and at its right a blue pill button "Continue". The banner has no spinner, close button or error mark, and it is the only banner over the message box. In the row under the message box the approval mode button says "Ask for approval".' });
    const users = seen.users;
    await chat.fill('#input', 'Explain what this folder holds.');
    await chat.press('#input', 'Enter');
    const went = await until(async () => { const r = await chat.evaluate(readPage); return r.users > users && !r.dialog && asked('turn/start') >= 1 ? r : null; }, 20000);
    check(!!went, 'a message is sent with no dialog, as Codex\'s page does while the sandbox is not set up', went || { page: await chat.evaluate(readPage), turns: asked('turn/start') });
    const started = requests('turn/start');
    check(started.length >= 1 && started.every((x) => JSON.stringify(settingsOf(x)) === JSON.stringify(READ_ONLY)),
      'its turn runs in Codex\'s Read only mode: each turn/start carries the :read-only profile, approvals on request and the user as reviewer', started.map(settingsOf));
  } finally {
    await closeNew(call, had);
    await setting('agentTower.chat.codex.channels', null).catch(() => {});
  }

  /* A channel whose requirements leave Read only out: Codex's page does not run its conversations read only, and keeps
     their messages back until the sandbox is set up. */
  await setting('agentTower.chat.codex.channels', [{ name: 'Sandbox stand-in without Read only', program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: noReadOnlyHandler, FAKE_CODEX_LOG: noReadOnlyLog } }]);
  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    await sleep(1500);
    const chat = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (!check(!!chat, 'a new Codex conversation opens on the stand-in whose requirements leave Read only out')) return;
    const seen = await until(async () => { const r = await chat.evaluate(readPage); return r.banner && r.banner.shown && r.fullOff ? r : null; }, 20000);
    if (!check(!!seen && !!seen.mode, 'the conversation shows the Windows setup banner after its mode menu reads the requirements (Full access disabled), and keeps a mode of its own', seen || await chat.evaluate(readPage))) return;
    const users = seen.users;
    const turns = asked('turn/start', noReadOnlyLog);
    const threads = asked('thread/start', noReadOnlyLog);
    await chat.fill('#input', 'Create a file named hello.txt.');
    await chat.press('#input', 'Enter');
    const kept = await until(async () => { const r = await chat.evaluate(readPage); return r.dialog ? r : null; }, 5000);
    check(!!kept && kept.dialog.title === 'Unable to send message' && kept.dialog.text === KEPT_BACK,
      "a message sent brings up the page's dialog with Codex's reason", kept || await chat.evaluate(readPage));
    await sleep(500);
    const after = await chat.evaluate(readPage);
    check(after.input === 'Create a file named hello.txt.' && after.users === users && asked('turn/start', noReadOnlyLog) === turns && asked('thread/start', noReadOnlyLog) === threads,
      'the message is still in the box, and Codex has received no thread or turn', { after, turns: asked('turn/start', noReadOnlyLog), threads: asked('thread/start', noReadOnlyLog) });
    await shot('cxw2-winsandbox-kept-back', { features: ['codex windows sandbox'], part: '#workbench\\.parts\\.editor',
      expect: 'Over the dimmed Codex page a wide dialog with round corners: "Unable to send message" in bold, "Set up Agent sandbox to continue" under it in grey, a wide blue OK, and a close button at its top right. Behind it the Windows setup banner is still over the message box, the approval mode button under the box names the conversation\'s own mode (Ask for approval in a run of this step alone), and the box still holds "Create a file named hello.txt."; no message of the user\'s is in the conversation.' });
    await chat.press('.sb-ok', 'Escape').catch(() => {});
    await chat.fill('#input', '').catch(() => {});
  } finally {
    await closeNew(call, had);
    await setting('agentTower.chat.codex.channels', null).catch(() => {});
  }

  /* An open conversation whose channel goes, as when the channels setting goes back to its default on a computer
     without Codex: the conversation then reads as a channel whose Codex cannot start, whose sandbox nothing is known
     of. Its page shows no banner, and the extension host goes on answering. */
  const log2 = path.join(work, 'app-server-2.jsonl');
  await setting('agentTower.chat.codex.channels', [{ name: 'Sandbox stand-in 2', program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: handler, FAKE_CODEX_LOG: log2 } }]);
  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    await sleep(1500);
    const chat = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (!check(!!chat, 'another new Codex conversation opens on the stand-in app-server')) return;
    const up = await until(async () => { const r = await chat.evaluate(readPage); return r.banner && r.banner.shown ? r : null; }, 20000);
    if (!check(!!up, 'and shows the Windows setup banner', up || await chat.evaluate(readPage))) return;
    await setting('agentTower.chat.codex.channels', [{ name: 'Codex not started', program: path.join(work, 'no-such-codex.exe') }]);
    await sleep(1000);
    const t0 = Date.now();
    const answered = await call('return true;', undefined, 10000).catch(() => false);
    check(answered === true, 'once its channel is one whose Codex cannot start, the extension host still answers, within 10 s', { answered, ms: Date.now() - t0 });
    const gone = await until(async () => { const r = await chat.evaluate(readPage); return !r.banner || !r.banner.shown ? r : null; }, 10000);
    check(!!gone, 'and the page shows no Windows setup banner, since nothing is known of that channel\'s sandbox', gone || await chat.evaluate(readPage));
  } finally {
    await closeNew(call, had);
    await setting('agentTower.chat.codex.channels', null).catch(() => {});
  }
}

module.exports = { run: ownTabsClosed(run), readPage, HANDLER, handlerOf };
