// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether this window's VS Code has registered the views this copy of Agent Tower declares, and a notice with Reload
 * Window when it has not, for src/views.js.
 *
 * Restart Extensions, once another version of a running extension is installed, starts the new version's code but
 * leaves VS Code with what it registered from the earlier version's package.json: it compares the extensions before and
 * after the restart by their id alone, finds none added or removed, and so registers none of the new version's views,
 * view containers, command titles or menus. A view only the new version declares is then missing, and createTreeView
 * for it makes VS Code show "No view is registered with id: …" and throws nothing. A reload of the window registers
 * them.
 *
 * VS Code gives each view it registered a "<view id>.focus" command, so a view of package.json whose command is not
 * among vscode.commands.getCommands() is one this window lacks. When none of them has one, the editor gives views no
 * such command, and nothing is counted from it. A view whose making threw, which the caller reports with failed(), is
 * counted as well. The notice is shown once in a window: the id VS Code gives the window's session (env.sessionId) is
 * kept in globalState, the same id while the window's extension host restarts.
 */
const noticeTime = require('./notice-time');
const PACKAGE = require('../package.json');

const KEY = 'agentTower.viewsReloadTold';
/* The sessions remembered; a window still open after this many others were told is told again. */
const KEEP = 20;
const RELOAD = 'Reload Window';

/** The ids of the views `manifest` declares. */
function declaredViews(manifest) {
  const views = (manifest && manifest.contributes && manifest.contributes.views) || {};
  return Object.values(views).flatMap((list) => (Array.isArray(list) ? list : [])).map((v) => v && v.id).filter((id) => typeof id === 'string' && id);
}

/** Of the views `manifest` declares, those whose focus command is not in `commands`; none when not one of them has it. */
function missingViews(manifest, commands) {
  const have = new Set(commands || []);
  const ids = declaredViews(manifest);
  const without = ids.filter((id) => !have.has(`${id}.focus`));
  return without.length === ids.length ? [] : without;
}

const text = (version) => `Agent Tower ${version} started, but this window still has the views and menus of the version before it, so some are missing. `
  + 'Reload the window once to add them.';

/*
 * `host` is { vscode, memento: the extension's globalState, say }. Returns { failed(id, error), check() }: check()
 * resolves to { missing: the view ids, told: whether this call showed the notice }.
 */
function createViewCheck({ vscode, memento = null, say = () => {}, manifest = PACKAGE }) {
  const failed = new Set();
  let told = false;
  const session = () => { try { return String((vscode.env && vscode.env.sessionId) || ''); } catch (_) { return ''; } };
  const sessions = () => { const list = memento ? memento.get(KEY, []) : []; return Array.isArray(list) ? list : []; };
  const toldHere = () => told || (!!session() && sessions().includes(session()));
  const markTold = async () => {
    told = true;
    const s = session();
    if (!s || !memento) return;
    try { await memento.update(KEY, sessions().filter((x) => x !== s).concat(s).slice(-KEEP)); } catch (_) { /* told in this extension host only */ }
  };

  async function check() {
    let commands = [];
    try { commands = typeof vscode.commands.getCommands === 'function' ? await vscode.commands.getCommands(true) : []; } catch (e) {
      say(`views: the commands could not be listed: ${(e && e.message) || e}`);
    }
    const missing = [...new Set(missingViews(manifest, commands).concat([...failed]))];
    if (!missing.length) return { missing, told: false };
    say(`views: this window has not registered ${missing.join(', ')} of ${manifest.version}; it still has another version's views until it is reloaded`);
    if (toldHere()) return { missing, told: false };
    await markTold();
    Promise.resolve(noticeTime.info(vscode, text(manifest.version), RELOAD))
      .then((pick) => (pick === RELOAD ? vscode.commands.executeCommand('workbench.action.reloadWindow') : undefined)).catch(() => {});
    return { missing, told: true };
  }

  return {
    failed: (id, e) => { failed.add(id); say(`views: ${id} could not be made: ${(e && e.message) || e}`); },
    check,
  };
}

module.exports = { createViewCheck, missingViews, declaredViews, KEY, RELOAD };
