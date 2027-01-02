// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An upgrade from Agent Tower 1.1.0, installed beside full releases of two of the extensions it replaces with Keep Them
 * for Now picked, to this build. The upgrade also updates those two to their last releases, which depend on Agent Tower
 * alone and contribute only their settings (src/old-extensions.js). This build warns about them once (1.1.0 had stayed
 * silent about them), without the second conversation list the full releases drew, and Don't Show Again keeps the next
 * window quiet. In a separate VS Code with its own home folder (run.js instance()), with no Marketplace, so that
 * nothing puts a release from there in place of the stand-ins. Agent Tower 1.1.0 is a .vsix from old-extensions.js
 * fetchVsix(): the one beside the repository when it is there, else downloaded.
 *
 * Then, on another home, 1.1.0 beside the full releases records in the workspace that it asked about the official
 * panels' tabs (it does so with none open), and the full releases are uninstalled before this build first starts: this
 * build takes that record for one made beside them (chat/src/host/official-tabs.js oldBefore) and asks once more.
 */
const fs = require('fs');
const path = require('path');
const oldExt = require('./old-extensions');
const { pack } = require('./tab-icons');
const corpusHome = require('../../lib/corpus');

const TOWER = 'xnervwang.agent-tower';
/* The release the upgrade starts from. */
const FROM = '1.1.0';
const CORE = 'xnervwang.agent-plus', CLAUDE = 'xnervwang.claude-code-plus';
const SID = '00000000-1111-4222-8333-0000000000a1';
const NO_MARKETPLACE = { 'http.proxy': 'http://127.0.0.1:9', 'http.proxySupport': 'override', 'http.noProxy': ['127.0.0.1', 'localhost'],
  'extensions.autoUpdate': false, 'extensions.autoCheckUpdates': false };

/* A .vsix of a stand-in of `id` at `version` with manifest fields `more`, packed into a folder of its own. */
function standIn(dir, id, name, version, more) {
  const [publisher, short] = id.split('.');
  const manifest = { name: short, publisher, version, displayName: name, description: 'A stand-in of a window test.', engines: { vscode: '^1.80.0' }, ...more };
  return pack(path.join(dir, `${id}-${version}`), id, { 'package.json': JSON.stringify(manifest, null, 2) });
}

/* The notifications on window `page`: [{ text, buttons }]. */
const toasts = (page) => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].map((n) => ({
  text: (n.querySelector('.notification-list-item-message') || n).innerText.replace(/\s+/g, ' ').trim(),
  buttons: [...n.querySelectorAll('.monaco-button')].map((b) => b.innerText.trim()).filter(Boolean),
}))).catch(() => []);
/* Clicks the `label` button on the notification whose text matches `match`. */
async function press(page, match, label) {
  const item = page.locator('.notification-list-item').filter({ hasText: match }).first();
  await item.locator('.monaco-button', { hasText: label }).first().click().catch(() => {});
}

/* t: the fields run.js gives its corpus steps (corpusT). */
async function run(t) {
  const { check, until, sleep, root } = t;
  const dir = path.join(root, 'shells-upgrade');
  fs.mkdirSync(dir, { recursive: true });
  const record = {};
  const keep = (part, what) => { record[part] = what; fs.writeFileSync(path.join(t.out, 'shells-upgrade.json'), JSON.stringify(record, null, 2)); };
  let first;
  try { first = await oldExt.fetchVsix(TOWER, FROM, path.join(dir, `tower-${FROM}`)); } catch (e) { check(false, `shells-upgrade: a marketplace gives Agent Tower ${FROM}`, String(e.message)); return; }
  const full = [
    standIn(dir, CORE, 'Agent Plus', '1.27.0', { contributes: { viewsContainers: { activitybar: [{ id: 'standInAgentPlus', title: 'Agent Plus', icon: 'README.md' }] },
      views: { standInAgentPlus: [{ id: 'standInAgentPlus.list', name: 'Conversations' }] } } }),
    standIn(dir, CLAUDE, 'Claude Code Plus', '1.34.1', { extensionDependencies: [CORE], contributes: { commands: [{ command: 'standIn.claudeCodePlus', title: 'Stand-in' }] } }),
  ];
  const last = [CORE, CLAUDE].map((id) => standIn(dir, id, id === CORE ? 'Agent Plus' : 'Claude Code Plus', '1.99.0',
    { extensionDependencies: [TOWER], contributes: { configuration: { title: 'Stand-in', properties: {} } } }));
  /* What Claude Code Plus kept, so that Agent Tower has something to gather and asks. */
  const home = path.join(root, 'home-shells');
  const data = path.join(home, '.claude', 'plugins', 'data', 'agent-work-plan-claude-code-plus');
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'data-folder.json'), '{}');
  fs.writeFileSync(path.join(data, `${SID}.json`), JSON.stringify({ nodes: [{ title: 'A plan Claude Code Plus kept', state: 'doing' }] }));
  const folder = path.join(home, 'work', 'shells');
  fs.mkdirSync(folder, { recursive: true });
  const homes = corpusHome.envOf(home);
  const extra = { ...homes.set };
  for (const k of homes.unset) extra[k] = undefined;
  const recordFile = path.join(home, '.agent-tower', 'switchover.json');
  const readRecord = () => { try { return JSON.parse(fs.readFileSync(recordFile, 'utf8')); } catch (_) { return null; } };
  const ASK = /Agent Tower has copied over/;
  const WARN = /installed beside Agent Tower, which replaces them/;

  /* 1. Agent Tower 1.1.0 beside the full releases: Keep Them for Now. */
  let a = await t.instance('shells-110', { home, folder, extra, install: [...full, first], tower: false, settings: NO_MARKETPLACE });
  try {
    const asked = await until(async () => (await toasts(a.page)).find((x) => ASK.test(x.text)) || null, 120000, 1000);
    keep('asked-110', { asked, record: readRecord() });
    check(!!asked && asked.buttons.includes('Keep Them for Now'), 'shells-upgrade: installed beside the full releases, Agent Tower 1.1.0 asks its question, offering Keep Them for Now', asked || await toasts(a.page));
    if (asked) await press(a.page, ASK, 'Keep Them for Now');
    const kept = await until(() => { const d = readRecord(); return d && d.answer && d.answer.pick === 'keep' ? d : null; }, 20000, 500);
    check(!!kept, 'shells-upgrade: the machine\'s record stores the choice Keep Them for Now', readRecord());
  } finally { await a.close().catch(() => {}); }

  /* 2. This build, with the two updated to their last releases. */
  a = await t.instance('shells-110', { home, folder, extra, install: last, tower: true, settings: NO_MARKETPLACE });
  try {
    const listed = a.code(['--list-extensions', '--show-versions']).out;
    keep('installed', listed.split('\n'));
    check(/xnervwang\.agent-plus@1\.99\.0/i.test(listed) && /xnervwang\.claude-code-plus@1\.99\.0/i.test(listed), 'shells-upgrade: both old extensions are now at their last releases, installed beside this build', listed);
    await until(async () => { const l = (await toasts(a.page)).filter((x) => WARN.test(x.text)); return l.length ? l : null; }, 60000, 1000);
    await sleep(5000);
    const all = await toasts(a.page);
    keep('warned', { all, record: readRecord() });
    const said = all.filter((x) => WARN.test(x.text));
    check(said.length === 1 && !all.some((x) => ASK.test(x.text)),
      'shells-upgrade: one warning about the two old extensions, and no second question about what was carried over', all);
    check(said.length === 1 && !/second conversation list/.test(said[0].text) && /Uninstalling them deletes no conversation/.test(said[0].text)
      && said[0].buttons.join('|') === 'Uninstall Them|Don\'t Show Again',
      'shells-upgrade: the warning names them, says uninstalling them deletes no conversation, with Uninstall Them and Don\'t Show Again, and no second conversation list appears', said);
    await t.shot('shells-upgrade-01-warned', { on: a.page, features: ['shells-upgrade'],
      expect: 'A warning at the bottom right that Claude Code Plus and Agent Plus are installed beside Agent Tower, which replaces them, and that uninstalling them deletes no conversation, with Uninstall Them and Don\'t Show Again. No second conversation list in the activity bar; no other notice about what came over.' });
    if (said.length) await press(a.page, WARN, 'Don\'t Show Again');
    await sleep(1500);
    await a.reload().catch(() => null);
    await until(() => a.ext('return !!(api && api.test);').catch(() => false), 90000);
    await sleep(8000);
    const after = await toasts(a.page);
    keep('after-reload', after);
    check(!after.some((x) => WARN.test(x.text) || ASK.test(x.text)), 'shells-upgrade: after Don\'t Show Again, the next window says nothing more about them', after);
  } finally { await a.close().catch(() => {}); }

  /* 3. 1.1.0's record of the official tabs question, the old extensions gone before this build starts. */
  const home2 = path.join(root, 'home-shells-tabs');
  const data2 = path.join(home2, '.claude', 'plugins', 'data', 'agent-work-plan-claude-code-plus');
  fs.mkdirSync(data2, { recursive: true });
  fs.writeFileSync(path.join(data2, 'data-folder.json'), '{}');
  fs.writeFileSync(path.join(data2, `${SID}.json`), JSON.stringify({ nodes: [{ title: 'A plan Claude Code Plus kept', state: 'doing' }] }));
  const folder2 = path.join(home2, 'work', 'tabs');
  fs.mkdirSync(folder2, { recursive: true });
  const homes2 = corpusHome.envOf(home2);
  const extra2 = { ...homes2.set };
  for (const k of homes2.unset) extra2[k] = undefined;
  const record2 = path.join(home2, '.agent-tower', 'switchover.json');
  const gathers = () => { try { return JSON.parse(fs.readFileSync(record2, 'utf8')).gathers || []; } catch (_) { return []; } };
  let b = await t.instance('shells-tabs', { home: home2, folder: folder2, extra: extra2, install: [...full, first], tower: false, settings: NO_MARKETPLACE });
  try {
    const g = await until(() => (gathers().some((x) => x.final === false) ? gathers() : null), 120000, 1000);
    check(!!g, 'shells-upgrade: 1.1.0\'s first start beside the full releases gathers their data, and the record says the gathering is not final', gathers());
    /* 1.1.0 offers to move the official tabs 4 seconds after it starts, and with none open records that it asked. */
    await sleep(10000);
  } finally { await b.close().catch(() => {}); }
  for (const id of [CLAUDE, CORE]) b.code(['--uninstall-extension', id]);
  b = await t.instance('shells-tabs', { home: home2, folder: folder2, extra: extra2, install: [], tower: true, settings: NO_MARKETPLACE });
  try {
    /* offer() (chat/src/host/official-tabs.js) writes its mark before it takes 1.1.0's record and asks, and each write
       waits for VS Code to store it, so a reading taken just after the mark still shows OLD_SEEN set. With no tab open
       the offer ends by clearing it: milliseconds after the mark when it asks again, and never when it does not. */
    const stateOf = () => b.ext('return api.test.officialTabsState();').catch(() => null);
    const begun = await until(() => stateOf().then((x) => (x && x.marked ? x : null)), 90000);
    const st = begun && (await until(() => stateOf().then((x) => (x && x.marked && !x.oldSeen ? x : null)), 10000) || await stateOf());
    const logs = [];
    const walk = (d) => { let n = []; try { n = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; } for (const e of n) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/Agent Tower Chat\.log$/.test(e.name)) logs.push(p); } };
    const said = await until(() => { logs.length = 0; walk(path.join(b.profile.user, 'logs')); return logs.some((f) => /asked by an earlier release while the extensions Agent Tower replaces were on this machine/.test(fs.readFileSync(f, 'utf8'))) || null; }, 60000, 1000);
    keep('tabs', { begun, state: st, said: !!said, logs, gathers: gathers() });
    check(!!st && st.asked && !st.oldSeen && !!said,
      'shells-upgrade: this build, first started after the full releases were uninstalled, treats 1.1.0\'s record of the official tabs question as one made beside them and asks again, at once since no tab is open', { begun, st, said: !!said, logs });
  } finally { await b.close().catch(() => {}); }
}

module.exports = { run, FROM };
