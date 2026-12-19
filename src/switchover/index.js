// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The switch from the extensions Agent Tower replaces, done by Agent Tower itself when it starts: their data comes over
 * once (run.js, in a process of its own), and the user is asked once, on this machine, whether to uninstall them.
 *
 * check() runs after the window's other one-off notices. Its first call in a window starts the gather, unless the
 * machine's record (state.js) says it is done or nothing of the old extensions is in the usual places; later calls in
 * the window wait for that one. Once data has come over and the old extensions are still installed here, or
 * remote.SSH.defaultExtensions still lists one, one notice says what came over and asks: Uninstall Them uninstalls them
 * (old-extensions.js uninstall()) and puts Agent Tower in their place in remote.SSH.defaultExtensions; Keep Them for Now
 * leaves both, and the warning old-extensions.js gives for them is not given again on this profile either. The pick is
 * kept in the record, so no window asks again; closing the notice without a pick leaves it to the next window. The old
 * extensions are known by their ids alone (old-extensions.js), and Keep Them for Now covers each at the version it was
 * picked for: a later release, such as the last one that only undoes what the earlier ones changed, is warned about
 * once more by old-extensions.js. With none of them left to ask about, a notice of its own says what came over and where
 * the backup is, once on this machine (tellMoved). Either says how many key bindings of Agent Plus's commands the gather
 * renamed (gather.js gatherKeys); a machine whose switch was done before that step existed has it done once on its own,
 * and says so in a notice; a remote window says once that the key bindings of the computer it is shown on are out of
 * reach (tellLocalKeys).
 *
 * remote.SSH.defaultExtensions is an application setting of Remote - SSH, which runs where the window is shown. Written
 * with ConfigurationTarget.Global it goes into the user settings there, also from a remote window, whose extension host
 * is on the other machine: the workbench writes a user setting into the remote machine's settings only when the setting
 * is a machine one or is set there already. Settings Sync syncs it like any user setting.
 *
 * Settings Sync syncs the extensions of the VS Code a window is shown in, not those installed on a remote. So in a local
 * window whose Settings Sync is on and syncs extensions, the notice says that uninstalling them here uninstalls them on
 * the other machines signed in to the same account, unless settingsSync.ignoredExtensions leaves all of them out.
 *
 * Once the record is done after a gather that copied something, the window's first look, after that question if it
 * asks one, also says once in each profile how to hide the Claude Code and Codex extensions' icon and buttons
 * (official.js).
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const noticeTime = require('../notice-time');
const { nameList } = require('../dependents');
const oldExtensions = require('../old-extensions');
const official = require('./official');
const record = require('./state');

const TOWER_ID = 'xnervwang.agent-tower';
/* The ids Remote - SSH may list for the extensions Agent Tower replaces: those old-extensions.js looks for. */
const OLD_IDS = oldExtensions.IDS;
const SSH_SECTION = 'remote.SSH';
const SSH_KEY = 'defaultExtensions';
const SSH_SETTING = `${SSH_SECTION}.${SSH_KEY}`;
/* A gather of a large home folder reads and copies a few hundred megabytes; one that has not ended by then is left to
   run, and this window asks nothing. */
const GATHER_WAIT_MS = 20 * 60 * 1000;
/* How much lower than the window the gather runs. */
const NICE = 10;
/* How often a window whose gather found another one running looks whether that one has ended. */
const LOCK_POLL_MS = 2000;

const lower = (s) => String(s).toLowerCase();
function aliveHere(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
}
const isOld = (id) => typeof id === 'string' && OLD_IDS.includes(lower(id));
const exists = (p) => { try { fs.lstatSync(p); return true; } catch (_) { return false; } };
const namesIn = (dir) => { try { return fs.readdirSync(dir); } catch (_) { return []; } };

/*
 * Whether anything of the old extensions may be on this machine, by looking only at the usual places: their folders in
 * the home folder and the one OPENCODE_AGENT_PLUS_HOME names, their plugins' data folders and their uninstalls' copies in the Claude Code and Codex folders of the
 * home folder and of CLAUDE_CONFIG_DIR and CODEX_HOME, and their storage beside this extension's in `storage`. The
 * gather itself (gather.js discover) looks in more places; this only spares a machine that never had them a process.
 */
function mayHaveOld({ home = os.homedir(), env = process.env, storage = '' } = {}) {
  const dirs = [path.join(home, '.agent-plus'), path.join(home, '.agent-plus-chat'), path.join(home, '.opencode-agent-plus')];
  if (env.OPENCODE_AGENT_PLUS_HOME) dirs.push(path.resolve(env.OPENCODE_AGENT_PLUS_HOME));
  const data = ['agent-work-plan-agent-plus', 'agent-work-plan-claude-code-plus', 'agent-work-plan-claude-code-extras',
    'agent-work-plan-codex-plus', 'agent-work-plan-codex-extras'];
  for (const base of new Set([path.join(home, '.claude'), path.join(home, '.codex'), env.CLAUDE_CONFIG_DIR, env.CODEX_HOME].filter(Boolean))) {
    dirs.push(...data.map((d) => path.join(base, 'plugins', 'data', d)));
    if (namesIn(base).some((n) => n.startsWith('agent-work-plan-plans-'))) return true;
  }
  if (storage) dirs.push(path.join(path.dirname(storage), 'xnervwang.agent-plus'), path.join(path.dirname(storage), 'xnervwang.claude-code-plus'));
  return dirs.some(exists);
}

/* The VS Code User folder of the profile `storage` (this extension's global storage folder) is in. */
function userDirOf(storage) {
  for (let d = storage; d && path.dirname(d) !== d; d = path.dirname(d)) if (path.basename(d) === 'User') return d;
  return storage ? path.dirname(path.dirname(storage)) : '';
}

/*
 * Starts run.js with `arg` and resolves to the outcome it prints, or { outcome: 'failed', why } when it prints none
 * or does not end within GATHER_WAIT_MS. It runs as plain Node under the window's program, at a lower priority.
 */
function runGather(arg, { spawn = cp.spawn, waitMs = GATHER_WAIT_MS, script = path.join(__dirname, 'run.js') } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(process.execPath, [script, JSON.stringify(arg)], {
        stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      });
    } catch (e) { resolve({ outcome: 'failed', why: String((e && e.message) || e) }); return; }
    try { os.setPriority(child.pid, NICE); } catch (_) { /* left at the window's priority */ }
    let out = '', err = '', settled = false;
    const finish = (v) => { if (settled) return; settled = true; clearTimeout(timer); resolve(v); };
    const timer = setTimeout(() => finish({ outcome: 'failed', why: `the gather has not ended after ${Math.round(waitMs / 60000)} minutes` }), waitMs);
    if (timer && typeof timer.unref === 'function') timer.unref();
    if (child.stdout) child.stdout.on('data', (b) => { out += b; });
    if (child.stderr) child.stderr.on('data', (b) => { err = (err + b).slice(-2000); });
    child.on('error', (e) => finish({ outcome: 'failed', why: String((e && e.message) || e) }));
    child.on('close', (code) => {
      const line = out.trim().split('\n').pop() || '';
      try { finish(JSON.parse(line)); } catch (_) { finish({ outcome: 'failed', why: `the gather ended with ${code}: ${err.trim().split('\n').pop() || 'nothing said'}` }); }
    });
  });
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/* What a gather's `counts` (gather.js run.count) says came over, for the notice: '' when nothing did. The work plans
   are those of the conversations whose plan came over; `names` counts those of which only the name the old extensions
   recorded came over (their title records), and `sides` the conversations of which neither did, which go unnamed
   (gather.js countConversations). */
function movedText(counts = {}) {
  const n = (k) => (Number.isFinite(counts[k]) && counts[k] > 0 ? counts[k] : 0);
  const kinds = [['claude', 'Claude Code'], ['codex', 'Codex'], ['chat', 'OpenCode']].filter(([k]) => n(k));
  const parts = [];
  if (kinds.length === 1) parts.push(`the work plans of ${plural(n(kinds[0][0]), `${kinds[0][1]} conversation`)}`);
  else if (kinds.length) {
    const each = kinds.map(([k, name]) => `${n(k)} ${name}`);
    parts.push(`the work plans of ${nameList(each)} conversations`);
  }
  if (n('names')) parts.push(`the names of ${plural(n('names'), 'conversation')}`);
  if (n('supervisors')) parts.push(`${plural(n('supervisors'), 'record')} of the supervisors`);
  if (n('choices')) parts.push(`the model and effort of ${plural(n('choices'), 'conversation')}`);
  if (n('downloads')) parts.push(`${plural(n('downloads'), 'download')} of OpenCode`);
  if (n('files')) parts.push(`${plural(n('files'), parts.length ? 'other file' : 'file')}`);
  return nameList(parts);
}

/* What a gather's `counts.keys` says it changed in the key bindings: '' for none. */
const keysText = (counts = {}) => {
  const n = Number.isFinite(counts.keys) && counts.keys > 0 ? counts.keys : 0;
  return n ? ` It also changed ${plural(n, 'keyboard shortcut')} in keybindings.json from Agent Plus's commands to Agent Tower's.` : '';
};
/* What the window says when only the key bindings were renamed (run.js keysAlone): `counts` and `stamp` as a gather's. */
const keysAloneText = ({ counts, stamp, home = '~' }) => `Agent Tower changed ${plural(counts.keys, 'keyboard shortcut')} in keybindings.json from Agent Plus's `
  + `commands to Agent Tower's. A copy of the file as it was is in ${path.join(home, '.agent-tower-migration', stamp)}.`;
/* What a remote window says about the key bindings of the computer it is shown on. */
const LOCAL_KEYS = 'Agent Tower runs on the remote machine in this window, so it cannot change the keyboard shortcuts of the computer you are using. '
  + 'If you set any there for Agent Plus commands, run Preferences: Open Keyboard Shortcuts (JSON) and replace agentPlus. with agentTower. in them.';
/* The buttons of the notices that say what came over and what changed in the key bindings. A notification with a button
   is shown whole, where VS Code draws one with none as a single line cut at its width, and these say more than one
   line holds. KEYS_OPEN opens the user's keybindings.json (workbench.action.openGlobalKeybindingsFile), the file both
   key binding notices are about; for a remote window, the file on the computer the window is shown on. */
const OK = 'OK';
const KEYS_OPEN = 'Open Keyboard Shortcuts (JSON)';
const KEYS_COMMAND = 'workbench.action.openGlobalKeybindingsFile';

/* remote.SSH.defaultExtensions in the user settings with the old ids replaced by Agent Tower's, once: { list, old, next },
   `next` null when it lists none of them. */
function sshDefaults(vscode) {
  let info;
  try { info = vscode.workspace.getConfiguration(SSH_SECTION).inspect(SSH_KEY); } catch (_) { info = undefined; }
  const list = info && Array.isArray(info.globalValue) ? info.globalValue.filter((x) => typeof x === 'string') : [];
  const old = list.filter(isOld);
  if (!old.length) return { list, old, next: null };
  const next = [];
  for (const id of list) {
    const keep = isOld(id) ? TOWER_ID : id;
    if (!next.some((x) => lower(x) === lower(keep))) next.push(keep);
  }
  return { list, old, next };
}

/* Whether uninstalling `ids` here syncs to the other machines: Settings Sync on and syncing extensions (`sync`, run.js),
   in a local window, with one of them not in settingsSync.ignoredExtensions. */
function uninstallSyncs(vscode, sync, ids) {
  if (vscode.env && vscode.env.remoteName) return false;
  if (!sync || sync.error || sync.on !== true || sync.extensions === false) return false;
  let ignored = [];
  try { ignored = (vscode.workspace.getConfiguration('settingsSync').get('ignoredExtensions') || []).map(lower); } catch (_) { ignored = []; }
  return ids.some((id) => !ignored.includes(lower(id)));
}

/*
 * Where the conversations of the list the old extensions' core draws open: Claude Code Plus's in the Claude Code panel
 * and Codex Plus's in the Codex panel, under their earlier ids too, and OpenCode Agent Plus's in its own chat tabs. The
 * core, Agent Plus, has no conversations of its own, and alone it draws no list.
 */
const PANELS = Object.freeze([['Claude Code', ['xnervwang.claude-code-plus', 'xnervwang.claude-code-extras']], ['Codex', ['xnervwang.codex-plus', 'xnervwang.codex-extras']]]);
const OWN_TABS = 'xnervwang.opencode-agent-plus';

/* Where the old list opens conversations with `list` installed, as "the Claude Code and Codex panels and in OpenCode
   Agent Plus's chat tabs"; '' when none of them gives it any. A last release, which keeps only its settings
   (old-extensions.js working()), opens nothing. */
function opensIn(list) {
  list = oldExtensions.working(list);
  const ids = list.map((x) => lower(x.id));
  const panels = PANELS.filter(([, of]) => of.some((id) => ids.includes(id))).map(([name]) => name);
  const places = panels.length ? [`the ${nameList(panels)} panel${panels.length > 1 ? 's' : ''}`] : [];
  for (const x of list) if (lower(x.id) === OWN_TABS) places.push(`${x.name}'s chat tabs`);
  return places.join(' and in ');
}

/* The notice's text and buttons for the old extensions installed (`list`, old-extensions found()), what came over
   (`counts`), the backup's `stamp`, the Remote - SSH setting `ssh` and whether the uninstall syncs. With neither old
   extensions nor the setting to ask about, only what came over, with no buttons. */
function wording({ list, counts, stamp, ssh, syncs, home = '~' }) {
  const moved = movedText(counts);
  const where = stamp ? ` A backup of everything as it was is in ${path.join(home, '.agent-tower-migration', stamp)}.` : '';
  const head = moved ? `Agent Tower has copied over what the extensions it replaces kept on this machine: ${moved}.${keysText(counts)}${where}` : '';
  const single = list.length === 1;
  const sshIds = ssh && ssh.next ? ssh.old : [];
  if (list.length) {
    const names = nameList(list.map((x) => x.name));
    const opens = opensIn(list);
    const still = `${names} ${single ? 'is' : 'are'} still installed`;
    const parts = [head, opens ? `${still}, and while ${single ? 'it is' : 'they are'}, a second conversation list sits beside Agent Tower's and opens conversations in ${opens}.` : `${still}.`];
    if (syncs) parts.push(`Settings Sync is on and syncs extensions, so uninstalling ${single ? 'it' : 'them'} here uninstalls ${single ? 'it' : 'them'} `
      + 'on your other machines signed in to the same account too.');
    if (sshIds.length) parts.push(`Uninstalling also puts Agent Tower in ${single ? 'its' : 'their'} place in ${SSH_SETTING}.`);
    return { message: parts.filter(Boolean).join(' '), go: single ? 'Uninstall It' : 'Uninstall Them', keep: single ? 'Keep It for Now' : 'Keep Them for Now', warn: true };
  }
  if (!sshIds.length) return { message: head, go: '', keep: '', warn: false };
  const one = sshIds.length === 1;
  const parts = [head, `${SSH_SETTING} lists ${nameList(sshIds)}, so Remote - SSH installs ${one ? 'it' : 'them'} on every remote it connects to.`];
  return { message: parts.filter(Boolean).join(' '), go: 'Use Agent Tower There', keep: one ? 'Leave It' : 'Leave Them', warn: false };
}

/*
 * One window's part. `olds` is the window's old-extensions.js watch, whose warning this one stands in for. `run`
 * replaces runGather() and `home` the home folder, in the tests.
 */
function create({ vscode, context, memento, olds, say = () => {}, run = runGather, home = os.homedir(), env = process.env, alive = aliveHere,
  pollMs = LOCK_POLL_MS, waitMs = GATHER_WAIT_MS }) {
  let gathered = null;
  let asked = false;
  /* The button picked on the notice about the Claude Code and Codex extensions' icon and buttons, once it shows. */
  let hiding = null;
  const storage = context && context.globalStorageUri ? context.globalStorageUri.fsPath : '';

  async function gatherOnce() {
    const st = record.read(home);
    /* A record done before the key bindings step existed has that step run once (run.js keysAlone). */
    if (st.done && st.keys) return { outcome: 'done' };
    if (!st.done && !mayHaveOld({ home, env, storage })) {
      try { record.update((d) => { const now = new Date().toISOString(); d.done = d.done || now; d.keys = d.keys || now; }, home); } catch (e) { say(`switchover record: ${(e && e.message) || e}`); }
      return { outcome: 'none' };
    }
    const installed = oldExtensions.found(vscode.extensions.all).map((x) => x.id);
    const arg = { userDir: userDirOf(storage), extensionsDir: context && context.extensionPath ? path.dirname(context.extensionPath) : '',
      installed, local: !(vscode.env && vscode.env.remoteName) };
    say(`switchover: gathering the old extensions' data (${installed.length ? `installed here: ${installed.join(', ')}` : 'none installed here'})`);
    const r = await run(arg);
    say(`switchover: ${r.outcome}${r.stamp ? ` into backup ${r.stamp}` : ''}${r.problems ? `, ${plural(r.problems, 'problem')}` : ''}${r.why ? ` (${r.why})` : ''}`);
    return r;
  }

  /* Resolves once no gather holds the migration's lock, or after `waitMs`. */
  const lockGone = () => new Promise((resolve) => {
    const end = Date.now() + waitMs;
    const look = () => {
      if (!exists(path.join(home, '.agent-tower-migration', 'lock')) || Date.now() > end) { resolve(); return; }
      setTimeout(look, pollMs);
    };
    look();
  });
  const quiet = () => { if (olds && typeof olds.quiet === 'function') olds.quiet(); };

  /* A key bindings notice, whose button opens keybindings.json. Not waited for. */
  const tellKeys = (text) => {
    Promise.resolve(noticeTime.info(vscode, text, KEYS_OPEN))
      .then((pick) => (pick === KEYS_OPEN ? vscode.commands.executeCommand(KEYS_COMMAND) : undefined))
      .catch((e) => say(`switchover notice: ${(e && e.message) || e}`));
  };

  /* The newest gather in the record that copied anything: its counts and stamp. */
  const lastMoved = () => [...record.read(home).gathers].reverse().find((g) => g && g.counts && movedText(g.counts));

  /*
   * A window whose gather found another window's running waits for it to end, and then asks as that window would. Once
   * the question is answered on this machine, a window of another profile does not warn about the extensions kept.
   */
  async function ask(result) {
    if (result && result.outcome === 'keys') {
      if (result.counts && result.counts.keys > 0) {
        say(`switchover: ${result.counts.keys} key binding(s) of Agent Plus's commands renamed`);
        tellKeys(keysAloneText({ counts: result.counts, stamp: result.stamp, home }));
      }
      return 'keys';
    }
    if (result && result.outcome === 'blocked') await lockGone();
    const st = record.read(home);
    if (st.answer) {
      const ids = Array.isArray(st.answer.ids) ? st.answer.ids : [];
      const list = oldExtensions.found(vscode.extensions.all);
      if (st.answer.pick === 'keep' && list.length && list.every((x) => ids.includes(oldExtensions.keyOf(x)))) quiet();
      return 'answered';
    }
    if (st.asking && st.asking.pid !== process.pid && st.asking.host === os.hostname() && alive(st.asking.pid)) { quiet(); return 'elsewhere'; }
    const last = lastMoved();
    const list = oldExtensions.found(vscode.extensions.all);
    const ssh = sshDefaults(vscode);
    /* With nothing come over, the old extensions installed are left to their warning (old-extensions.js); with none
       installed, Remote - SSH's list is still asked about. */
    if (!last && (list.length || !ssh.next)) return 'nothing';
    if (!list.length && !ssh.next) return tellMoved(last);
    const syncs = list.length > 0 && uninstallSyncs(vscode, result && result.sync, list.map((x) => x.id));
    const w = wording({ list, counts: last ? last.counts : {}, stamp: last ? last.stamp : '', ssh, syncs, home });
    quiet();
    record.update((d) => { d.asking = { pid: process.pid, host: os.hostname(), at: new Date().toISOString() }; d.told = d.told || new Date().toISOString(); }, home);
    let pick;
    try { pick = await (w.warn ? noticeTime.warning : noticeTime.info)(vscode, w.message, w.go, w.keep); } finally {
      const answered = pick === w.go || pick === w.keep;
      const ids = [...new Set([...list.map(oldExtensions.keyOf), ...ssh.old.map(lower)])];
      record.update((d) => {
        d.asking = null;
        if (answered) d.answer = { pick: pick === w.go ? 'uninstall' : 'keep', at: new Date().toISOString(), ids };
      }, home);
    }
    if (pick !== w.go && pick !== w.keep) return 'dismissed';
    if (pick === w.keep) {
      if (memento && list.length) {
        const kept = memento.get(oldExtensions.KEPT_KEY, []) || [];
        await memento.update(oldExtensions.KEPT_KEY, [...new Set(kept.concat(list.map(oldExtensions.keyOf)))]);
      }
      return 'kept';
    }
    let sshFailed = '';
    if (ssh.next) {
      try {
        await vscode.workspace.getConfiguration(SSH_SECTION).update(SSH_KEY, ssh.next, vscode.ConfigurationTarget.Global);
        say(`switchover: ${SSH_SETTING} now lists ${ssh.next.join(', ')}`);
      } catch (e) { sshFailed = String((e && e.message) || e).trim().replace(/\.+$/, ''); say(`switchover: ${SSH_SETTING} not changed: ${sshFailed}`); }
    }
    if (sshFailed) {
      noticeTime.warning(vscode, `${SSH_SETTING} could not be changed (${sshFailed}). In your user settings, replace ${nameList(ssh.old)} there with ${TOWER_ID}.`, OK);
    }
    if (list.length) await oldExtensions.uninstall(vscode, list, say);
    return 'uninstalled';
  }

  /* Once nothing is left to gather and something came over: how to hide the Claude Code and Codex extensions' icon and
     buttons, once in this profile. The notice is not waited for. */
  async function tellHiding() {
    if (!record.read(home).done || !lastMoved()) return 'not done';
    const r = await official.offer({ vscode, memento, say });
    if (!r.told) return r.why;
    hiding = r.picked.catch((e) => { say(`official buttons notice: ${(e && e.message) || e}`); return undefined; });
    return 'told';
  }

  /*
   * With none of the old extensions here to ask about, what came over (`last`, the newest gather that copied anything)
   * and where the backup is are said in a notice of their own, once on this machine (the record's `told`), as the
   * question says them when there is one, with an OK button (OK above). The notice is not waited for.
   */
  function tellMoved(last) {
    let first = false;
    record.update((d) => { if (!d.told) { d.told = new Date().toISOString(); first = true; } }, home);
    if (!first) return 'nothing';
    const w = wording({ list: [], counts: last.counts, stamp: last.stamp, ssh: null, syncs: false, home });
    say('switchover: telling what came over');
    Promise.resolve(noticeTime.info(vscode, w.message, OK)).catch((e) => say(`switchover notice: ${(e && e.message) || e}`));
    return 'told';
  }

  /*
   * In a remote window, the key bindings of the computer the window is shown on are out of reach of the gather, which
   * runs on the remote machine: once on that machine, a notice says how to rename Agent Plus's commands there, when
   * something of the old extensions came over. The notice is not waited for.
   */
  function tellLocalKeys() {
    if (!(vscode.env && vscode.env.remoteName) || !record.read(home).gathers.length) return 'not remote';
    let first = false;
    record.update((d) => { if (!d.localKeys) { d.localKeys = new Date().toISOString(); first = true; } }, home);
    if (!first) return 'told before';
    tellKeys(LOCAL_KEYS);
    return 'told';
  }

  /* Gathers once in this window and asks once on this machine, then lets the old extensions' warning look as it does. */
  async function check() {
    const once = () => gatherOnce().catch((e) => ({ outcome: 'failed', why: String((e && e.message) || e) }));
    if (!gathered) {
      gathered = once();
      /* A gather kept off by another one, such as the final gather of an earlier build after the uninstalls, finds the
         record done once that one ends; when the key bindings step is still to do (an earlier build had none), it
         runs here then rather than at the next start. */
      gathered = gathered.then(async (r) => {
        if (!r || r.outcome !== 'blocked') return r;
        await lockGone();
        const st = record.read(home);
        return st.done && !st.keys ? once() : r;
      });
    }
    const result = await gathered;
    if (!asked) {
      asked = true;
      try { await ask(result); } catch (e) { say(`switchover notice: ${(e && e.message) || e}`); }
      try { tellLocalKeys(); } catch (e) { say(`switchover notice: ${(e && e.message) || e}`); }
      try { await tellHiding(); } catch (e) { say(`official buttons notice: ${(e && e.message) || e}`); }
    }
    return olds ? olds.check() : 'none';
  }

  return { check, gathered: () => gathered, hiding: () => hiding };
}

module.exports = { create, runGather, mayHaveOld, userDirOf, movedText, keysText, keysAloneText, LOCAL_KEYS, OK, KEYS_OPEN, KEYS_COMMAND, sshDefaults, uninstallSyncs, wording, TOWER_ID, SSH_SETTING,
  GATHER_WAIT_MS };
