// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Antigravity's work plan plugin put in place while agy runs in its folder, for test/vscode/chat/run.js on the stand-in
 * agy (lib/agy.js): FAKE_AGY_PLUGIN_CWD=1 makes the stand-in's agy acp run in the plugin's folder, as agy's process of
 * the plugin's MCP server does, and on Windows a folder a process runs in cannot be renamed. With an Antigravity
 * conversation open and answered, the copy there is made to look like an older build's (another digest in its marker,
 * one hook script changed, one file this build's copy lacks), and a change of the token mode has the window install the
 * plugin again: the copy becomes this build's all the same, its files this build's and the extra file gone, with no
 * warning, and the conversation still answers. The token mode, the channel and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const agy = require('./agy');

const MODE = 'agentTower.tokenMode';
const MARKER = '.agent-tower-plugin.json';
const OLDER = 'a-made-up-older-digest';
const TOAST = '.notifications-toasts .notification-toast';
const EDITOR = '#workbench\\.parts\\.editor';

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const k = agy.kit(t);
  const was = await k.was();
  const modeWas = await call(`return vscode.workspace.getConfiguration().inspect("${MODE}").globalValue;`);
  const home = await call('return require("os").homedir();');
  const dir = path.join(home, '.gemini', 'config', 'plugins', 'agent-work-plan');
  const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
  const marker = () => json(path.join(dir, MARKER));
  const toasts = () => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), TOAST).catch(() => []);
  let id = '';
  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    const own = await until(() => { const m = marker(); return m && m.by === 'agent-tower' && m.digest ? m : null; }, 30000, 300);
    check(!!own, 'the window put its copy of the plugin in Antigravity\'s plugins folder as it started', { dir, marker: marker() });
    if (!own) return;
    await k.channel({ FAKE_AGY_PLUGIN_CWD: '1' });
    const o = await k.open();
    id = o.id;
    if (o.f) await k.send(o.f, 'one with agy in the plugin folder');
    const first = o.f ? await until(() => k.answered('one with agy in the plugin folder'), 30000, 300) : null;
    check(!!first, 'a new Antigravity conversation answers, its agy acp running in the plugin folder', { id });

    /* The copy there, as an older build left it. */
    const hook = fs.readdirSync(path.join(dir, 'hooks')).find((n) => n.endsWith('.js'));
    const shipped = fs.readFileSync(path.join(dir, 'hooks', hook), 'utf8');
    fs.writeFileSync(path.join(dir, MARKER), `${JSON.stringify({ ...own, digest: OLDER, build: { version: '2.28.0', installed: 1, id: 'made-up' } })}\n`);
    fs.writeFileSync(path.join(dir, 'hooks', hook), '// an older script\n');
    fs.writeFileSync(path.join(dir, 'hooks', 'gone-in-this-build.js'), '// only the older copy has this\n');

    /* A change of the token mode makes the window install the plugin again. */
    const next = modeWas === 'essential' ? 'all' : 'essential';
    await call(`await vscode.workspace.getConfiguration().update("${MODE}", arg, vscode.ConfigurationTarget.Global); return true;`, next);
    const back = await until(() => { const m = marker(); return m && m.digest === own.digest ? m : null; }, 30000, 300);
    const extra = fs.existsSync(path.join(dir, 'hooks', 'gone-in-this-build.js'));
    const same = fs.readFileSync(path.join(dir, 'hooks', hook), 'utf8') === shipped;
    const warned = (await toasts()).filter((x) => /work plan plugin/i.test(x));
    const beside = fs.readdirSync(path.dirname(dir)).filter((n) => n !== 'agent-work-plan' && n.startsWith('agent-work-plan'));
    check(!!back && !extra && same && !warned.length && !beside.length,
      `with agy running in its folder (${process.platform}), the window puts this build's copy in place all the same: its marker and files this build's, the older copy's extra file gone, nothing left beside the folder, no warning`,
      { marker: marker(), extra, same, warned, beside });

    if (o.f) await k.send(o.f, 'one after the plugin went in');
    const second = o.f ? await until(() => k.answered('one after the plugin went in'), 30000, 300) : null;
    check(!!second, 'the conversation still answers afterwards', { id });
    if (second) {
      await page.mouse.move(2, 450);
      await shot('antigravity-plugin-busy-01-answers', { on: page, part: EDITOR, features: ['antigravity-plugin-busy'],
        expect: 'An Antigravity chat page in a tab: two messages, "one with agy in the plugin folder" and "one after the plugin went in", each with the reply "you said" and the message. No warning or error notification, no words cut off, nothing overlapping.' });
    }
  } finally {
    await call(`await vscode.workspace.getConfiguration().update("${MODE}", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;`, modeWas === undefined ? null : modeWas).catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
