// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extensions Agent Tower replaces, when they are installed beside it. Their core draws a second conversation list
 * in the activity bar, beside this one's, and the conversations it lists open in the Claude Code and Codex panels, not
 * in Agent Tower; a window with both looks as if Agent Tower opened them there. So the window says so once, with a
 * button that uninstalls them and one that keeps it from saying so again.
 *
 * They are found in vscode.extensions.all, which lists the enabled extensions of this extension host: one installed on
 * the other side of a remote connection, or disabled, is not seen, and a disabled one draws nothing either. A release
 * of one of them that depends on Agent Tower is one of Agent Tower's sources, not one it replaces, and is left out.
 *
 * The uninstalls go through workbench.extensions.uninstallExtension, which removes an extension from whichever side
 * it is installed on and asks nothing. An extension cannot be uninstalled while another one installed depends on it,
 * and the three feature extensions depend on the core, so IDS lists the core last and the uninstalls go in that order.
 * The extensions keep running until the window is reloaded, which the notice after the uninstalls offers.
 */
const noticeTime = require('./notice-time');
const { SELF, nameList } = require('./dependents');

/* In the order they are uninstalled in: the feature extensions under their current and their earlier ids, then the
   core they depend on. */
const IDS = Object.freeze(['xnervwang.claude-code-plus', 'xnervwang.codex-plus', 'xnervwang.opencode-agent-plus',
  'xnervwang.claude-code-extras', 'xnervwang.codex-extras', 'xnervwang.agent-plus']);
/* globalState: the ids the user said not to be told about again. */
const KEPT_KEY = 'agentTower.oldExtensionsKept';
const UNINSTALL = 'workbench.extensions.uninstallExtension';
const SHOW = 'workbench.extensions.action.showExtensionsWithIds';
const RELOAD = 'Reload Window';
const KEEP = 'Don\'t Show Again';
const SHOW_BUTTON = 'Show in Extensions';

const field = (o, k) => { try { return o == null ? undefined : o[k]; } catch (_) { return undefined; } };
const lower = (s) => String(s).toLowerCase();

/** The extensions of IDS in `all` (vscode.extensions.all), in the order of IDS: [{ id, name }]. */
function found(all, self = SELF) {
  let list = [];
  try { list = Array.from(all || []); } catch (_) { list = []; }
  const out = [];
  for (const want of IDS) {
    const ext = list.find((e) => typeof field(e, 'id') === 'string' && lower(e.id) === want);
    if (!ext) continue;
    const pkg = field(ext, 'packageJSON') || {};
    const deps = field(pkg, 'extensionDependencies');
    if (Array.isArray(deps) && deps.some((d) => typeof d === 'string' && lower(d) === lower(self))) continue;
    const name = field(pkg, 'displayName');
    out.push({ id: ext.id, name: typeof name === 'string' && name.trim() ? name.trim() : ext.id });
  }
  return out;
}

const names = (list) => nameList(list.map((x) => x.name));
const one = (list) => list.length === 1;

/** The warning and its buttons for `list`, found() of the extensions installed. */
function wording(list) {
  const single = one(list);
  return {
    message: `${names(list)} ${single ? 'is' : 'are'} installed beside Agent Tower, which replaces ${single ? 'it' : 'them'}. `
      + `While ${single ? 'it is' : 'they are'}, a second conversation list sits beside Agent Tower's in the activity bar, and the `
      + 'conversations it opens go to the Claude Code and Codex panels rather than to Agent Tower.',
    uninstall: single ? 'Uninstall It' : 'Uninstall Them',
    keep: KEEP,
  };
}

const reasonOf = (e) => String((e && e.message) || e || 'unknown error').trim().replace(/\.+$/, '');

/*
 * Uninstalls `list` in its order and says how it went: a notice with Reload Window when every one is gone, else a
 * warning with each one that is not and why, and Show in Extensions for those. Resolves to { done, failed }, the ids.
 */
async function uninstall(vscode, list, say = () => {}) {
  const done = [], failed = [];
  for (const x of list) {
    try {
      await vscode.commands.executeCommand(UNINSTALL, x.id);
      done.push(x);
      say(`uninstalled ${x.id}`);
    } catch (e) {
      failed.push(Object.assign({ why: reasonOf(e) }, x));
      say(`could not uninstall ${x.id}: ${reasonOf(e)}`);
    }
  }
  const gone = done.length ? `${names(done)} ${one(done) ? 'is' : 'are'} uninstalled.` : '';
  let pick;
  if (!failed.length) {
    pick = await noticeTime.info(vscode, `${gone} Reload the window to finish.`, RELOAD);
  } else {
    const left = failed.map((f) => `${f.name} could not be uninstalled: ${f.why}.`).join(' ');
    pick = await noticeTime.warning(vscode, [gone, left].filter(Boolean).join(' '), ...(done.length ? [RELOAD] : []), SHOW_BUTTON);
  }
  if (pick === RELOAD) await vscode.commands.executeCommand('workbench.action.reloadWindow');
  else if (pick === SHOW_BUTTON) await vscode.commands.executeCommand(SHOW, failed.map((f) => f.id));
  return { done: done.map((x) => x.id), failed: failed.map((x) => x.id) };
}

/*
 * One window's watch. check() looks at the installed extensions and, when some of IDS are there, warns about them:
 * once for each set found in this window, never again for one the user picked Don't Show Again for (on this profile,
 * kept in `memento`, the globalState), unless an extension it did not cover is found with it, and not again in this
 * window for one the user had uninstalled. Resolves to 'none', 'told' (this set was said), 'kept', 'dismissed' or
 * uninstall()'s result. quiet() takes the set installed now as said in this window, for a notice that says it instead
 * (src/switchover/).
 */
function create({ vscode, memento, say = () => {} }) {
  let told = '';
  const uninstalled = new Set();
  const current = () => found(vscode.extensions.all).filter((x) => !uninstalled.has(lower(x.id)));
  const keyOf = (list) => list.map((x) => lower(x.id)).join(',');
  function quiet() { told = keyOf(current()); }
  async function check() {
    const list = current();
    if (!list.length) { told = ''; return 'none'; }
    const key = keyOf(list);
    if (key === told) return 'told';
    told = key;
    const kept = (memento && memento.get(KEPT_KEY, [])) || [];
    if (list.every((x) => kept.includes(lower(x.id)))) return 'kept';
    const w = wording(list);
    say(`installed beside Agent Tower: ${list.map((x) => x.id).join(', ')}`);
    const pick = await noticeTime.warning(vscode, w.message, w.uninstall, w.keep);
    if (pick === w.keep) {
      if (memento) await memento.update(KEPT_KEY, [...new Set(kept.concat(list.map((x) => lower(x.id))))]);
      return 'kept';
    }
    if (pick !== w.uninstall) return 'dismissed';
    for (const x of list) uninstalled.add(lower(x.id));
    return uninstall(vscode, list, say);
  }
  return { check, quiet };
}

module.exports = { IDS, KEPT_KEY, found, wording, uninstall, create };
