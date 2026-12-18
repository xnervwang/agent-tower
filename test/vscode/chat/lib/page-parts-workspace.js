// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' look settings in a workspace's settings, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t3-replies-common.js). agentTower.chat.timestamps and agentTower.chat.turnFigures are window settings, as the
 * extensions they replace had them: set to false in this workspace's settings, with the user settings saying nothing,
 * a Claude Code page leaves out those parts (the page's body names them in data-off), and taken out of the workspace's
 * settings the page shows them again. agentTower.chat.escapeStops, which the chat pages take from the user settings
 * alone as Claude Code does, is refused in the workspace's settings. The folder's settings file is put back as it was.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');

const PARTS = Object.freeze(['timestamps', 'turnFigures']);

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, until } = t;
  const file = path.join(t.folder, '.vscode', 'settings.json');
  const had = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  const inWorkspace = (key, value) => call(`try { await vscode.workspace.getConfiguration().update(arg.key, arg.value === null ? undefined : arg.value, vscode.ConfigurationTarget.Workspace); return 'taken'; }
    catch (e) { return 'refused: ' + ((e && e.message) || e); }`, { key, value: value === undefined ? null : value });
  const user = (key) => call('const i = vscode.workspace.getConfiguration().inspect(arg); return i && i.globalValue !== undefined ? i.globalValue : null;', key);
  const c = await common.open(t, 'page-parts-workspace', {});
  if (!c) return;
  try {
    const off = () => c.f.evaluate(() => String(document.body.dataset.off || '').split(' ').filter(Boolean)).catch(() => null);
    const first = await off();
    check(!!first && PARTS.every((p) => !first.includes(p)), 'with nothing set, the page shows its times and turn figures', first);
    const wrote = [];
    for (const p of PARTS) wrote.push(await inWorkspace(`agentTower.chat.${p}`, false));
    check(wrote.every((w) => w === 'taken'), "agentTower.chat.timestamps and turnFigures are taken in the workspace's settings", wrote);
    const hid = await until(async () => { const o = await off(); return o && PARTS.every((p) => o.includes(p)) ? o : null; }, 15000);
    check(!!hid, "with the workspace's settings turning them off, the page leaves both parts out", await off());
    await t.shot('page-parts-workspace-01', { features: ['page-parts-workspace'], part: common.EDITOR,
      expect: 'A Claude Code chat page with no message yet, its message box at the foot. Nothing on the page is cut off or drawn over another part. No error.' });
    const users = [];
    for (const p of PARTS) users.push(await user(`agentTower.chat.${p}`));
    check(users.every((v) => v === null), 'the user settings still say nothing of them', users);
    for (const p of PARTS) await inWorkspace(`agentTower.chat.${p}`, undefined);
    const back = await until(async () => { const o = await off(); return o && PARTS.every((p) => !o.includes(p)) ? o : null; }, 15000);
    check(!!back, "taken out of the workspace's settings, both parts show again", await off());
    const esc = await inWorkspace('agentTower.chat.escapeStops', false);
    check(esc.startsWith('refused'), "agentTower.chat.escapeStops, a user setting as in Claude Code, is refused in the workspace's settings", esc);
    if (!esc.startsWith('refused')) await inWorkspace('agentTower.chat.escapeStops', undefined);
  } finally {
    for (const p of PARTS) await inWorkspace(`agentTower.chat.${p}`, undefined).catch(() => {});
    await c.close();
    if (had === null) { try { fs.rmSync(file, { force: true }); } catch (_) { /* none */ } } else fs.writeFileSync(file, had);
  }
}

module.exports = { run, PARTS };
