// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The banner of Codex's Windows sandbox setup on a Codex conversation's page, for test/vscode/chat/run.js, on Windows
 * only: elsewhere Codex has no such sandbox and the step notes that it is skipped. The Codex channel is pointed at the
 * stand-in app-server (test/fake-codex-app-server.js) with a handler of this step's that answers
 * windowsSandbox/readiness with notConfigured, no administrator's requirements, no sign-in needed and config.toml's
 * Ask for approval. A new Codex conversation's page then shows, over its message box, "Finish Windows setup to
 * continue" with Windows's logo, "Finish setup before creating files, editing code, or taking actions" and Continue; a
 * message sent from it brings up the dialog "Unable to send message" with "Set up Agent sandbox to continue", the
 * message staying in the box and nothing going to Codex. Continue is not pressed: on a real Codex it changes the
 * system's settings. Then another such conversation's channel is swapped, its page open, for one whose program does
 * not exist, as when the setting goes back to its default on a computer without Codex: the banner goes and the
 * extension host still answers within 10 s. The channel goes back to its default afterwards.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const KEPT_BACK = 'Set up Agent sandbox to continue';
/* What the stand-in answers besides its own: a Windows sandbox that was never set up. */
const HANDLER = `'use strict';
module.exports = { handle(method, params, fake) {
  if (method === 'windowsSandbox/readiness') { fake.reply({ status: 'notConfigured' }); return true; }
  if (method === 'configRequirements/read') { fake.reply({ supportsIndependentSpeedModes: null, requirements: null }); return true; }
  if (method === 'account/read') { fake.reply({ account: null, requiresOpenaiAuth: false }); return true; }
  if (method === 'config/read') { fake.reply({ config: { approval_policy: 'on-request', sandbox_mode: 'workspace-write', skills: { config: [] } } }); return true; }
  /* Never pressed here; were it pressed, nothing on this machine changes. */
  if (method === 'windowsSandbox/setupStart') { fake.reply({ started: false }); return true; }
  return false;
} };
`;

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
  const log = path.join(work, 'app-server.jsonl');
  fs.writeFileSync(handler, HANDLER);
  const asked = (method) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return {}; } })
    .filter((r) => r.method === method).length : 0);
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
    await shot('cxw1-winsandbox-banner', { features: ['codex windows sandbox'], part: '#workbench\\.parts\\.editor',
      expect: 'A new Codex conversation. Right above the message box a banner with round corners: at its left Windows\'s logo of four coloured squares, then "Finish Windows setup to continue" in bold with "Finish setup before creating files, editing code, or taking actions" in grey under it, and at its right a blue pill button "Continue". No spinner, no ×, no error mark, and no other banner over the message box.' });
    const users = seen.users;
    const turns = asked('turn/start');
    const threads = asked('thread/start');
    await chat.fill('#input', 'Create a file named hello.txt.');
    await chat.press('#input', 'Enter');
    const kept = await until(async () => { const r = await chat.evaluate(readPage); return r.dialog ? r : null; }, 5000);
    check(!!kept && kept.dialog.title === 'Unable to send message' && kept.dialog.text === KEPT_BACK,
      "a message sent brings up the page's dialog with Codex's reason", kept || await chat.evaluate(readPage));
    await sleep(500);
    const after = await chat.evaluate(readPage);
    check(after.input === 'Create a file named hello.txt.' && after.users === users && asked('turn/start') === turns && asked('thread/start') === threads,
      'the message stays in the box and nothing goes to Codex', { after, turns: asked('turn/start'), threads: asked('thread/start') });
    await shot('cxw2-winsandbox-kept-back', { features: ['codex windows sandbox'], part: '#workbench\\.parts\\.editor',
      expect: 'Over the dimmed Codex page a wide dialog with round corners: "Unable to send message" in bold, "Set up Agent sandbox to continue" under it in grey, a wide blue OK, and a close button at its top right. Behind it the Windows setup banner is still over the message box, and the box still holds "Create a file named hello.txt."; no message of the user\'s is in the conversation.' });
    await chat.press('.sb-ok', 'Escape').catch(() => {});
    await chat.fill('#input', '').catch(() => {});
  } finally {
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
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
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
    await setting('agentTower.chat.codex.channels', null).catch(() => {});
  }
}

module.exports = { run, readPage, HANDLER };
