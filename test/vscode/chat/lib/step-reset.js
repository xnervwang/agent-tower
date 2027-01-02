// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What one step of a window test leaves in its window, put back before the steps after it see it, for
 * test/vscode/chat/run.js and test/vscode/ui.js (createStepReset()). The steps of a window share it, and a step may rely
 * on what the steps it names in its `needs` left there: the conversations they started, the tabs they opened. Any other
 * step finds the window as it would running alone after the run's base steps, whichever steps ran before it. So what a
 * step changes in the places below is put back when it ends, unless a later step of the run needs it (`keep`):
 *   settings     the user's settings.json and the workspace folder's .vscode/settings.json, key by key as the step
 *                found them: through VS Code's configuration API, and by editing the file for a key the API refuses
 *                (an extension's setting with no extension to declare it, a language's block)
 *   storage      the localStorage of each webview of the window, Agent Tower's pages and those of the extensions
 *                beside it (with `storage`): storageJournal() keeps in JOURNAL of each webview origin what its storage
 *                held when a step first saw it, and once a later step has begun puts the storage back to that. It runs
 *                as each step starts, in the frames open then, and in each webview's outer frame before that frame's
 *                scripts (the page's script the window is given), so before the page inside it, which VS Code writes
 *                into an inner frame of the same origin, reads the storage
 *   left open    a quick pick or input (VS Code's simple file dialog is one), a context menu or a modal dialog a step
 *                left open, which would take the keys and the clicks of the next step (closeLeftOpen())
 *   remembered   with `memo`, what the chat pages remember across conversations in the extension's global state and
 *                give their test handle to read and set: the mode the last Claude Code conversation started in, which
 *                the next one starts in, and the model the last OpenCode conversation used
 * The editor tabs and the conversations a step leaves stay: the steps after it are written against them. So does the
 * workspace folder, the same for the whole run.
 *
 *   createStepReset(o)  o: { page(), call(), ext, until, files, keep, say, storage, memo }; page() and call() give the
 *                       window of the moment (null while none is open), ext(body) runs `body` with the chat pages'
 *                       test handle, files the settings files (settingsFiles()), keep a Set of the names of the steps
 *                       whose leftovers stay, say(line) a note of the run. Returns
 *     begin(name, { settings })  as step `name` starts: what the places hold, then `settings` (a map of keys to
 *                                values, undefined removing a key) in the user's settings for this step alone
 *     end()                      as the step ends: each place put back as begin() found it, unless the step is kept;
 *                                resolves to the notes it said
 *     settle()                   the localStorage of the webview frames open now settled as begin() left it
 */
const fs = require('fs');
const path = require('path');

/* The key, in each webview origin's localStorage, under which storageJournal() keeps what the storage held. */
const JOURNAL = 'agent-tower-test-step-storage';
/* How long a setting put back may take to show in VS Code's configuration. */
const SETTLE_MS = 15000;

/* The settings files of a window on user data folder `user` and workspace folder `folder`. */
function settingsFiles({ user, folder }) {
  return [{ file: path.join(user, 'User', 'settings.json'), scope: 'user' },
    ...(folder ? [{ file: path.join(folder, '.vscode', 'settings.json'), scope: 'workspace' }] : [])];
}

/* The object settings file `file` holds: {} for none or an empty one, null for one that is not a JSON object. */
function readSettings(file) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return e && e.code === 'ENOENT' ? {} : null; }
  if (!text.trim()) return {};
  try {
    const o = JSON.parse(text);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
  } catch (_) { return null; }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* What takes the settings `now` back to `was`: [{ key, value }] with `remove: true` for a key `was` did not have, in
   the order of the keys of `now` and then of `was`. */
function settingsChanges(was, now) {
  const keys = [...new Set([...Object.keys(now || {}), ...Object.keys(was || {})])];
  const out = [];
  for (const key of keys) {
    const had = Object.prototype.hasOwnProperty.call(was || {}, key), has = Object.prototype.hasOwnProperty.call(now || {}, key);
    if (had && has && same(was[key], now[key])) continue;
    if (!had && !has) continue;
    out.push(had ? { key, value: was[key] } : { key, remove: true });
  }
  return out;
}

/* Settings file `file` with `changes` made in it, for the keys VS Code's API refused. */
function editSettings(file, changes) {
  const o = readSettings(file) || {};
  for (const c of changes) {
    if (c.remove) delete o[c.key];
    else o[c.key] = c.value;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(o, null, 2)}\n`);
}

/* For call(): `arg.changes` made in the settings of `arg.scope` through VS Code's configuration API; resolves to those
   it refused, { key, error }. */
const UPDATE = `const target = arg.scope === 'workspace' ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
  const refused = [];
  for (const c of arg.changes) {
    try { await vscode.workspace.getConfiguration().update(c.key, c.remove ? undefined : c.value, target); }
    catch (e) { refused.push({ key: c.key, error: String((e && e.message) || e) }); }
  }
  return refused;`;
/* For call(): the keys of `arg.changes` whose value in the settings of `arg.scope` VS Code does not give yet. A
   language's block ([markdown]) is not asked for: the file says it. */
const UNSEEN = `const out = [];
  for (const c of arg.changes) {
    if (/^\\[/.test(c.key)) continue;
    const i = vscode.workspace.getConfiguration().inspect(c.key);
    const v = i ? (arg.scope === 'workspace' ? i.workspaceValue : i.globalValue) : undefined;
    if (JSON.stringify(v === undefined ? null : v) !== JSON.stringify(c.remove ? null : c.value)) out.push(c.key);
  }
  return out;`;

/*
 * Makes `changes` in the settings of `scope` (file `file`) of the window that `call` reaches, and waits until VS Code
 * gives them: through the API, the file edited for what it refused or left unchanged; with no window, the file alone.
 * Resolves to a note, '' when all went through.
 */
async function putSettings({ call, until, file, scope, changes }) {
  if (!changes.length) return '';
  if (!call) { editSettings(file, changes); return ''; }
  const refused = await call(UPDATE, { scope, changes }).catch((e) => changes.map((c) => ({ key: c.key, error: String((e && e.message) || e) })));
  const after = readSettings(file) || {};
  const behind = changes.filter((c) => (c.remove ? Object.prototype.hasOwnProperty.call(after, c.key) : !same(after[c.key], c.value)));
  if (behind.length) editSettings(file, behind);
  const unseen = await until(async () => { const left = await call(UNSEEN, { scope, changes }); return Array.isArray(left) && !left.length ? [] : null; }, SETTLE_MS, 100);
  const bad = Array.isArray(refused) ? refused.filter((r) => behind.some((c) => c.key === r.key)) : [];
  const parts = [];
  if (bad.length) parts.push(`${bad.map((r) => r.key).join(', ')} written into ${path.basename(path.dirname(file))}/${path.basename(file)} itself (${bad[0].error})`);
  if (!unseen) parts.push(`VS Code did not give ${changes.map((c) => c.key).join(', ')} as put back within ${SETTLE_MS / 1000} s`);
  return parts.join('; ');
}

/*
 * In a webview frame (vscode-webview:), as a step starts in the frames open then, and in each webview's outer frame before
 * its scripts, both with `plan` { epoch, kept, via }: the number of the step under way (0 before the first), the numbers
 * of the steps whose changes stay, and who runs it ('step' or 'init'). The journal under JOURNAL in the origin's
 * localStorage holds the step it is of and what the storage held when that step first saw it. A journal of an earlier
 * step that is not kept is undone, every key given what it held then and a key added since taken out, and the journal of
 * this step begun from what the storage holds now; a journal of this step or a later one is left as it is, so a frame
 * that loads later in the same step keeps what that step changed. Returns { at, put, via } (the step the journal is
 * now of, the keys put back, who ran it), { error } when the storage could not be read or written, or null outside a
 * webview. Self-contained: it runs in the page.
 */
function storageJournal(plan) {
  const KEY = 'agent-tower-test-step-storage';
  try {
    if (typeof location === 'undefined' || location.protocol !== 'vscode-webview:') return null;
    const store = window.localStorage;
    if (!store) return null;
    const all = () => {
      const o = {};
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (k !== null && k !== KEY) o[k] = store.getItem(k);
      }
      return o;
    };
    let j = null;
    try {
      j = JSON.parse(store.getItem(KEY) || 'null');
      if (!(j && typeof j.epoch === 'number' && j.held && typeof j.held === 'object')) j = null;
    } catch (_) { j = null; }
    if (j && j.epoch >= plan.epoch) return { at: j.epoch, put: [], via: plan.via || '' };
    const put = [];
    if (j && !plan.kept.includes(j.epoch)) {
      const now = all();
      for (const k of Object.keys(now)) if (!Object.prototype.hasOwnProperty.call(j.held, k)) { store.removeItem(k); put.push(k); }
      for (const k of Object.keys(j.held)) if (now[k] !== j.held[k]) { store.setItem(k, j.held[k]); put.push(k); }
    }
    store.setItem(KEY, JSON.stringify({ epoch: plan.epoch, held: all() }));
    return { at: plan.epoch, put, via: plan.via || '' };
  } catch (e) { return { error: String((e && e.message) || e) }; }
}

/* The page's script that runs storageJournal() with `plan` in each frame before the frame's own scripts. */
const storageScript = (plan) => `(${storageJournal.toString()})(${JSON.stringify(plan)});`;

/* `p` with a time limit: its value, or `fallback` once `ms` have gone by. */
const within = (p, ms, fallback) => Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms).unref())]);

/*
 * What a step left open over the window of `page`, closed: a quick pick or input (VS Code's simple file dialog is one)
 * with workbench.action.closeQuickOpen through `call`, and a context menu or a modal dialog with Escape, pressed only
 * while the keyboard is in it. Resolves to a line for each, what it was and whether it went.
 */
async function closeLeftOpen({ page, call, until }) {
  const out = [];
  if (!page || (typeof page.isClosed === 'function' && page.isClosed())) return out;
  const quick = page.locator('.quick-input-widget').first();
  const quickShown = () => quick.isVisible().catch(() => false);
  if (await quickShown()) {
    const what = await page.evaluate(() => {
      const w = document.querySelector('.quick-input-widget');
      const t = w && w.querySelector('.quick-input-title');
      const i = w && w.querySelector('input');
      return [t && t.textContent.trim(), i && i.getAttribute('placeholder'), i && i.value].filter(Boolean).join(' / ');
    }).catch(() => '');
    if (call) await call('await vscode.commands.executeCommand("workbench.action.closeQuickOpen"); return true;').catch(() => {});
    const gone = await until(async () => (!(await quickShown()) ? true : null), 5000, 100);
    out.push(`a quick input${what ? ` (${what})` : ''}${gone ? ' was closed' : ' was left open: workbench.action.closeQuickOpen did not close it'}`);
  }
  for (const [kind, sel] of [['a context menu', '.context-view .monaco-menu'], ['a dialog', '.monaco-dialog-box']]) {
    const open = () => page.evaluate((s) => {
      const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length > 0);
      if (!el) return null;
      const a = document.activeElement;
      return { focused: !!a && el.contains(a), text: (el.innerText || '').trim().split('\n').slice(0, 3).join(' / ').slice(0, 120) };
    }, sel).catch(() => null);
    const was = await open();
    if (!was) continue;
    if (was.focused) await page.keyboard.press('Escape').catch(() => {});
    const gone = was.focused && await until(async () => (!(await open()) ? true : null), 5000, 100);
    out.push(`${kind}${was.text ? ` (${was.text})` : ''}${gone ? ' was closed with Escape' : ' was left open: the keyboard was not in it'}`);
  }
  return out;
}

/*
 * No quick pick or input open over `page` before a step presses a key whose effect it reads from whether one shows:
 * one that is open is closed first. Resolves to { was, closed }: what was open ('' for none) and whether it went.
 */
async function noQuickInput({ page, call, until }) {
  const quick = page.locator('.quick-input-widget').first();
  const shown = () => quick.isVisible().catch(() => false);
  if (!(await shown())) return { was: '', closed: true };
  const was = await page.evaluate(() => {
    const w = document.querySelector('.quick-input-widget');
    const t = w && w.querySelector('.quick-input-title');
    const i = w && w.querySelector('input');
    return [t && t.textContent.trim(), i && i.getAttribute('placeholder'), i && i.value].filter(Boolean).join(' / ') || 'a quick input';
  }).catch(() => 'a quick input');
  await call('await vscode.commands.executeCommand("workbench.action.closeQuickOpen"); return true;').catch(() => {});
  const closed = !!(await until(async () => (!(await shown()) ? true : null), 5000, 100));
  return { was, closed };
}

function createStepReset({ page = () => null, call = () => null, ext = null, until, files = [], keep = new Set(), say = () => {}, storage = false, memo = false }) {
  let now = null;
  let epoch = 0;
  const kept = [0];
  let script = null;
  /* The journal's plan for the step under way, as a page's script for each frame before its own, and in the frames
     open now. */
  const plan = (via) => ({ epoch, kept: kept.slice(), via });
  /* With AGENT_TOWER_CHAT_STEP_RESET_TRACE set, a line for the page's script and each webview frame as a step starts. */
  const trace = /^(1|on|true|yes)$/i.test(process.env.AGENT_TOWER_CHAT_STEP_RESET_TRACE || '');
  const settle = async () => {
    const pg = page();
    if (!storage || !pg || (typeof pg.isClosed === 'function' && pg.isClosed())) return [];
    let added = '';
    const next = await within(pg.addInitScript(storageScript(plan('init'))).catch((e) => { added = String((e && e.message) || e); return null; }), 10000, null);
    if (script && typeof script.dispose === 'function') await within(script.dispose().catch(() => {}), 10000, null);
    script = next;
    const put = [];
    const seen = [];
    for (const f of pg.frames()) {
      let url = '';
      try { url = f.url(); } catch (_) { continue; }
      if (!/^vscode-webview:/.test(url)) continue;
      const r = await within(f.evaluate(storageJournal, plan('step')).catch((e) => ({ error: String((e && e.message) || e) })), 5000, { error: 'no answer in 5 s' });
      if (r && Array.isArray(r.put)) put.push(...r.put);
      if (trace) seen.push(`${url.replace(/^vscode-webview:\/\/([^/]{0,8})[^/]*\/([^?]*).*$/, '$1…/$2')} ${JSON.stringify(r)}`);
    }
    if (trace) say(`step-reset trace, step ${epoch}: page script ${added || (next ? 'added' : 'added, no handle to take it off')}; ${seen.length} webview frame(s)${seen.length ? `: ${seen.join('; ')}` : ''}`);
    return [...new Set(put)];
  };
  const remembered = async () => {
    if (!memo || !ext) return null;
    const claude = await ext('return api.test.claudeLastMode ? api.test.claudeLastMode() : null;').catch(() => null);
    const opencode = await ext('return api.test.openCodeKept ? api.test.openCodeKept() : null;').catch(() => null);
    return { claude, opencode };
  };

  async function begin(name, { settings = null } = {}) {
    epoch += 1;
    const put = await settle();
    if (put.length) say(`localStorage of the webviews: ${put.join(', ')} put back as the step before ${name} found them`);
    const found = {};
    for (const f of files) found[f.file] = readSettings(f.file);
    now = { name, found, memo: await remembered(), own: settings ? Object.keys(settings) : [] };
    if (settings && Object.keys(settings).length) {
      const user = files.find((f) => f.scope === 'user');
      const changes = Object.entries(settings).map(([key, value]) => (value === undefined ? { key, remove: true } : { key, value }));
      const said = user ? await putSettings({ call: call(), until, file: user.file, scope: 'user', changes }) : 'no user settings file';
      say(`${name} has ${Object.keys(settings).join(', ')} in the user's settings while it runs${said ? `: ${said}` : ''}`);
    }
  }

  async function end() {
    const was = now;
    now = null;
    if (!was) return [];
    if (keep.has(was.name)) { kept.push(epoch); return []; }
    const notes = [];
    const c = call();
    for (const f of files) {
      const before = was.found[f.file];
      if (!before) continue;
      const after = readSettings(f.file);
      if (!after) { notes.push(`${f.file} is not a JSON object now, so its settings were not put back`); continue; }
      const changes = settingsChanges(before, after);
      if (!changes.length) continue;
      const said = await putSettings({ call: c, until, file: f.file, scope: f.scope, changes });
      const own = f.scope === 'user' ? changes.filter((x) => was.own.includes(x.key)).map((x) => x.key) : [];
      const left = changes.filter((x) => !own.includes(x.key)).map((x) => x.key);
      if (left.length) notes.push(`${was.name} left ${left.join(', ')} changed in the ${f.scope === 'user' ? "user's" : "workspace folder's"} settings; put back as it found them${said ? ` (${said})` : ''}`);
      if (own.length) notes.push(`${was.name}'s own ${own.join(', ')} taken out of the user's settings again${said && !left.length ? ` (${said})` : ''}`);
    }
    if (was.memo && ext) {
      const mem = await remembered();
      if (mem && mem.claude !== null && was.memo.claude !== null && mem.claude !== was.memo.claude) {
        await ext('return api.test.claudeLastMode(arg);', was.memo.claude).catch(() => {});
        notes.push(`${was.name} left the mode the next Claude Code conversation starts in at ${mem.claude || 'none'}; put back to ${was.memo.claude || 'none'}`);
      }
      if (mem && mem.opencode !== null && was.memo.opencode !== null && mem.opencode !== was.memo.opencode) {
        await ext('return api.test.openCodeKept(arg);', was.memo.opencode).catch(() => {});
        notes.push(`${was.name} left the model the next OpenCode conversation takes at ${mem.opencode || 'none'}; put back to ${was.memo.opencode || 'none'}`);
      }
    }
    const left = await closeLeftOpen({ page: page(), call: c, until }).catch(() => []);
    for (const l of left) notes.push(`${was.name} left ${l}`);
    for (const n of notes) say(n);
    return notes;
  }

  return { begin, end, settle };
}

module.exports = { JOURNAL, settingsFiles, readSettings, settingsChanges, editSettings, putSettings, storageJournal, storageScript, closeLeftOpen, noQuickInput, createStepReset };
