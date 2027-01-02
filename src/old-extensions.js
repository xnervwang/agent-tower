// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extensions Agent Tower replaces, when they are installed beside it. Their core draws a second conversation list
 * in the activity bar, beside this one's, and the conversations it lists open in the Claude Code and Codex panels, not
 * in Agent Tower; a window with both looks as if Agent Tower opened them there. So the window says so once, with a
 * button that uninstalls them and one that keeps it from saying so again.
 *
 * They are found in vscode.extensions.all, which lists the enabled extensions of this extension host: one installed on
 * the other side of a remote connection, or disabled, is not seen, and a disabled one draws nothing either. They are
 * known by their ids alone: any release of one of them is to be uninstalled, whatever it depends on. The last releases
 * depend on Agent Tower alone and do nothing but undo what the earlier ones changed outside their own folders.
 *
 * A choice not to be told again is stored per extension and version (keyOf), so that a release installed after it, such
 * as the last one in place of a full one, is named in the notice once more. Only a release that contributes more than
 * its settings (`works`) draws anything or opens anything, and only such releases are named.
 *
 * The uninstalls go through workbench.extensions.uninstallExtension, which removes an extension from whichever side
 * it is installed on and asks nothing. An extension cannot be uninstalled while another one installed depends on it,
 * and the three feature extensions depend on the core, so IDS lists the core last and the uninstalls go in that order.
 * The extensions keep running until the window is reloaded, which the notice after the uninstalls offers.
 */
const noticeTime = require('./notice-time');
const { nameList } = require('./dependents');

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

/* Whether manifest `pkg` contributes anything but settings: the last releases keep only their settings, so that Agent
   Tower can read the values set for them. */
function contributesMore(pkg) {
  const c = field(pkg, 'contributes');
  try { return !!c && typeof c === 'object' && Object.keys(c).some((k) => k !== 'configuration'); } catch (_) { return false; }
}

/** The extensions of IDS in `all` (vscode.extensions.all), in the order of IDS: [{ id, name, version, works }]. */
function found(all) {
  let list = [];
  try { list = Array.from(all || []); } catch (_) { list = []; }
  const out = [];
  for (const want of IDS) {
    const ext = list.find((e) => typeof field(e, 'id') === 'string' && lower(e.id) === want);
    if (!ext) continue;
    const pkg = field(ext, 'packageJSON') || {};
    const name = field(pkg, 'displayName');
    const version = field(pkg, 'version');
    out.push({ id: ext.id, name: typeof name === 'string' && name.trim() ? name.trim() : ext.id, version: typeof version === 'string' ? version : '',
      works: contributesMore(pkg) });
  }
  return out;
}

const names = (list) => nameList(list.map((x) => x.name));
const one = (list) => list.length === 1;
/** The key a choice about found extension `x` is stored under. */
const keyOf = (x) => `${lower(x.id)}@${x.version || ''}`;
/** The found extensions that contribute more than their settings. */
const working = (list) => list.filter((x) => x.works);

/** The warning and its buttons for `list`, found() of the extensions installed. */
function wording(list) {
  const single = one(list);
  const full = working(list);
  const parts = [`${names(list)} ${single ? 'is' : 'are'} installed beside Agent Tower, which replaces ${single ? 'it' : 'them'}.`];
  if (full.length) {
    const who = full.length === list.length ? (single ? 'it is' : 'they are') : `${names(full)} ${one(full) ? 'is' : 'are'}`;
    parts.push(`While ${who}, a second conversation list sits beside Agent Tower's in the activity bar, and the `
      + 'conversations it opens go to the Claude Code and Codex panels rather than to Agent Tower.');
  }
  /* The conversations are the claude, codex and opencode programs' own records, outside any extension's folders, and
     what the old extensions kept themselves Agent Tower copies (docs/migrate.md). */
  parts.push(`Uninstalling ${single ? 'it' : 'them'} deletes no conversation: the agents keep their conversations themselves.`);
  return { message: parts.join(' '), uninstall: single ? 'Uninstall It' : 'Uninstall Them', keep: KEEP };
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
 * kept in `memento`, the globalState), unless an extension or a version it did not cover is found with it, and not again in this
 * window for one the user had uninstalled. Resolves to 'none', 'told' (this set was said), 'kept', 'dismissed' or
 * uninstall()'s result. quiet() takes the set installed now as said in this window, for a notice that says it instead
 * (src/switchover/).
 */
function create({ vscode, memento, say = () => {} }) {
  let told = '';
  const uninstalled = new Set();
  const current = () => found(vscode.extensions.all).filter((x) => !uninstalled.has(lower(x.id)));
  const setKey = (list) => list.map(keyOf).join(',');
  function quiet() { told = setKey(current()); }
  async function check() {
    const list = current();
    if (!list.length) { told = ''; return 'none'; }
    const key = setKey(list);
    if (key === told) return 'told';
    told = key;
    const kept = (memento && memento.get(KEPT_KEY, [])) || [];
    if (list.every((x) => kept.includes(keyOf(x)))) return 'kept';
    const w = wording(list);
    say(`installed beside Agent Tower: ${list.map((x) => x.id).join(', ')}`);
    const pick = await noticeTime.warning(vscode, w.message, w.uninstall, w.keep);
    if (pick === w.keep) {
      if (memento) await memento.update(KEPT_KEY, [...new Set(kept.concat(list.map(keyOf)))]);
      return 'kept';
    }
    if (pick !== w.uninstall) return 'dismissed';
    for (const x of list) uninstalled.add(lower(x.id));
    return uninstall(vscode, list, say);
  }
  return { check, quiet };
}

module.exports = { IDS, KEPT_KEY, found, keyOf, working, wording, uninstall, create };
