// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Codex's own page shows for a few of its switches, read from the openai.chatgpt extension (official() below),
 * for test/vscode/chat/run.js (step cx-scope-official), so that lib/cx-scope.js and the pages of Agent Tower can be
 * held against it. The step runs that page in a separate VS Code with only that extension installed; its CODEX_HOME
 * holds a config.toml with a model provider that needs no sign-in and answers nothing (no turn finishes). The step
 * looks at:
 *   full access  what the composer shows once Full access is picked: a dialog, a warning over the message box and how
 *                the warning is put away
 *   settings     the General section of Codex's settings, and the sections the settings list offers
 * Each look saves the text of the page's frames into <out>/cx-scope-official/<look>.json with a screenshot beside it,
 * for the table that compares the pages; the checks fail only when a look could not be taken.
 */
const fs = require('fs');
const path = require('path');

/* openai.chatgpt at the version the comparisons pin, or the one AGENT_TOWER_CHAT_CODEX_OFFICIAL names (an id@version,
   or a .vsix, for a machine with no way to the marketplace): lib/cx-compare.js official(). */
const { official } = require('./cx-compare');
const PROBE = 'History probe one';
/* The config.toml for the official extension's codex: analytics, metrics export and plugin directory sync are turned
   off, since each would reach beyond this machine. */
const CONFIG = [
  'model = "gpt-5.5"',
  'model_provider = "local"',
  '',
  '[model_providers.local]',
  'name = "Local"',
  'base_url = "http://127.0.0.1:9/v1"',
  'wire_api = "responses"',
  'requires_openai_auth = false',
  '',
  '[analytics]', 'enabled = false', '', '[otel]', 'metrics_exporter = "none"', '', '[features]', 'plugins = false', '',
].join('\n');

/* The text of a frame and what its composer holds. */
function readFrame() {
  const box = document.querySelector('[contenteditable="true"], textarea');
  return { url: location.href, text: (document.body ? document.body.innerText : '').slice(0, 20000),
    box: box ? (box.value !== undefined && box.tagName === 'TEXTAREA' ? box.value : box.innerText) : null,
    buttons: [...document.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') || b.innerText || '').trim()).filter(Boolean).slice(0, 200) };
}

/* t: corpusT of run.js */
async function run(t) {
  const { check, shot, until, sleep, out, instance, note } = t;
  const dir = path.join(out, 'cx-scope-official');
  const home = path.join(dir, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, 'config.toml'), CONFIG);
  let v = null;
  const frames = async () => {
    const got = [];
    for (const f of v.page.frames()) {
      if (!/^vscode-webview:/.test(f.url())) continue;
      try { const r = await f.evaluate(readFrame); if (r.text.trim()) got.push({ f, r }); } catch (_) { /* detached */ }
    }
    return got;
  };
  const keep = async (name, extra = {}) => {
    const seen = (await frames()).map((x) => x.r);
    fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ ...extra, frames: seen }, null, 2));
    await v.page.screenshot({ path: path.join(dir, `${name}.png`) }).catch(() => {});
    return seen;
  };
  const withText = (re) => until(async () => (await frames()).find((x) => re.test(x.r.text)) || null, 30000);
  const openRoute = (route) => v.call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "chatgpt.conversationEditor"); return true;', `openai-codex://route${route}`).catch((e) => String(e.message));
  /* Finds Codex's composer by the words in the row under its message box. */
  const COMPOSER = /Ask for approval|Approve for me|Full access|IDE context/;
  try {
    v = await instance('cx-scope-official', { install: [official()], tower: false, extra: { CODEX_HOME: home } });
    const version = await v.call('const x = vscode.extensions.getExtension("openai.chatgpt"); return x ? x.packageJSON.version : "";').catch(() => '');
    note(`cx-scope-official: Codex ${version}`);

    // A new chat.
    await openRoute('/extension/panel/new');
    const chat = await withText(COMPOSER);
    await keep('01-new-chat', { version });
    if (!check(!!chat, 'cx-scope-official: a new chat opens on Codex\'s page with no sign-in', (await frames()).map((x) => x.r.text.slice(0, 300)))) return;

    // A message sent.
    const box = chat.f.locator('[contenteditable="true"], textarea').first();
    await box.click({ timeout: 10000 }).catch(() => {});
    await v.page.keyboard.type(PROBE).catch(() => {});
    await v.page.keyboard.press('Enter').catch(() => {});
    await sleep(3000);
    await keep('02-sent');

    // Full access picked in the composer.
    const target = chat;
    const picker = target.f.locator('button', { hasText: /Ask for approval|Approve for me|Default permissions|Agent|Read only/ }).first();
    const picked = await picker.click({ timeout: 10000 }).then(() => true, () => false);
    await sleep(800);
    await keep('04-permissions-menu', { picked });
    const full = target.f.locator('[role="menuitem"], [role="menuitemradio"], [role="option"], button', { hasText: /^Full access/ }).first();
    const fullPicked = await full.click({ timeout: 10000 }).then(() => true, () => false);
    await sleep(1200);
    await keep('05-full-access-asked', { fullPicked });
    const confirm = target.f.locator('button', { hasText: /Use Full access|Confirm|Continue|Turn on/ }).first();
    await confirm.click({ timeout: 5000 }).catch(() => {});
    await sleep(1500);
    const banner = await keep('06-full-access-on');
    await shot('cx-scope-official-01-full-access', { on: v.page, features: ['cx-scope-official'],
      expect: 'Codex\'s own page in an editor tab, in a VS Code where only the Codex extension is installed: a new chat with Full access picked, and anything Codex shows over its message box once Full access is on.' });
    check(picked && fullPicked, 'cx-scope-official: Full access can be picked in the composer', banner.map((r) => r.buttons.slice(0, 40)));

    // The settings.
    await openRoute('/settings/general-settings');
    let settings = await until(async () => (await frames()).find((x) => /Follow-up|Review delivery|Speed/.test(x.r.text)) || null, 20000);
    if (!settings) {
      /* Else through the composer's slash menu, as a user opens them. */
      const into = (await frames()).filter((x) => COMPOSER.test(x.r.text)).pop();
      if (into) {
        await into.f.locator('[contenteditable="true"], textarea').first().click({ timeout: 10000 }).catch(() => {});
        await v.page.keyboard.type('/settings').catch(() => {});
        await sleep(800);
        await keep('07a-slash-settings');
        await v.page.keyboard.press('Enter').catch(() => {});
      }
      settings = await until(async () => (await frames()).find((x) => /Follow-up|Review delivery|Speed/.test(x.r.text)) || null, 20000);
    }
    await keep('07-settings-general');
    await shot('cx-scope-official-02-settings', { on: v.page, features: ['cx-scope-official'],
      expect: 'Codex\'s own settings in an editor tab, at General, with the list of its sections beside it.' });
    check(!!settings, 'cx-scope-official: Codex\'s settings open at General', (await frames()).map((x) => x.r.text.slice(0, 300)));
  } catch (e) {
    check(false, 'cx-scope-official: every look at Codex\'s page finished without an error', (e && e.stack) || String(e));
  } finally {
    if (v) await v.close().catch(() => {});
  }
}

module.exports = { run, CONFIG };
