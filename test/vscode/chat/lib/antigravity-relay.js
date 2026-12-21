// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step antigravity-relay of test/vscode/chat/run.js: an Antigravity supervisor passes a message to the Antigravity
 * conversation it leads with steward-relay.py, and the conversation host carries the request out. It runs in a window of
 * its own (run.js ownWindow, agentTower.chat.runInBackground on) whose one Antigravity channel, in the window's user
 * settings, runs the stand-in agy (test/fake-agy.js, lib/agy.js) with HOME and USERPROFILE pointing at a folder of its
 * own, apart from the home of the window and of the conversation host it starts. Agent Tower's work plan plugin is put
 * in that folder's .gemini, where agy started with that environment looks for it; the copy the window puts in its own
 * home is turned off there in Antigravity's config.json, so only the channel's copy can make the plan run. The channel
 * keeps AGENT_WORK_PLAN_HOME at the window's folder, so that the scripts write their requests where the host reads them.
 *
 * - Two Antigravity conversations, "text Relay lead" and "text Relay target", and the supervisors' table making the
 *   first the second's lead, as the Supervisor panel writes it.
 * - The lead runs steward-relay.py from the plugin in the channel's folder, as agy's run_command runs it (the stand-in's
 *   run turn): a here-document on Linux and macOS, the here-string of the supervisor skill in PowerShell on Windows.
 *   The script says Sent; the target is sent the message after the supervisor's line (src/supervisor-line.js); and the
 *   host's log says it confirmed the request from the lead's own call, which it does only while it lists 'supervise'
 *   for Antigravity (src/agent-host/checks.js).
 * - Pictures of the lead's page with the call and the script's answer, and of the target's with the message drawn as
 *   the lead's. A page is read and pictured with its tab in front, where VS Code draws it.
 * With no Python 3.7 or later on the machine, the script is not run and that is said.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const agy = require('./agy');

const NAME = 'antigravity-relay';
const LEAD = 'text Relay lead';
const TARGET = 'text Relay target';
const MESSAGE = 'Reply with the word RELAY.';
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const EDITOR = '#workbench\\.parts\\.editor';

/* A number for the stand-in's first conversation, apart from any other stand-in's of the run (lib/agy.js firstId). */
const firstId = () => String((Math.floor(Date.now() / 100) % 1e8) * 1000 + 1);

/* A Python 3.7 or later on PATH, or ''. */
function findPython() {
  for (const p of ['python3', 'python']) {
    try { if (cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)'], { windowsHide: true }).status === 0) return p; } catch (_) { /* not this one */ }
  }
  return '';
}

/* The command the lead runs: the supervisor skill's form for the shell agy runs commands in. */
function relayCommand(python, script, to) {
  if (process.platform === 'win32') return `$OutputEncoding = [Text.UTF8Encoding]::new($false)\n@'\n${MESSAGE}\n'@ | ${python} "${script}" ${to}`;
  return `${python} '${script}' ${to} <<'EOF'\n${MESSAGE}\nEOF`;
}

/* The conversation host's log files under `base` (src/agent-host/launch.js logOf). */
function hostLogs(base) {
  const out = [];
  const walk = (dir, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isFile() && e.name === 'host.log') out.push(p);
      else if (e.isDirectory() && depth < 4) walk(p, depth + 1);
    }
  };
  walk(path.join(base, 'run'), 0);
  return out;
}
const hostLogText = (base) => hostLogs(base).map((f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return ''; } }).join('\n');

/* In a chat page: the words of its last reply. */
function lastReply() {
  const r = [...document.querySelectorAll('#log .msg.reply .md')].pop();
  return r ? r.textContent : '';
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root, OUT }) */
async function run(t) {
  const { check, shot, until, sleep, ownWindow, root, OUT } = t;
  const plugin = require(path.join(ROOT, 'src', 'engines', 'antigravity', 'plugin.js'));
  const python = findPython();
  const channelHome = path.join(root, `${NAME}-channel-home`);
  const log = path.join(root, `${NAME}-agy.jsonl`);
  /* The window's user settings, read as it first starts (run.js ownWindow): the channel goes in once its home is known. */
  const settings = {};
  const prof = ownWindow(NAME, { settings, env: { AGENT_TOWER_AUTOSTART_TABLE: path.join(root, `crontab-${NAME}`) } });
  const shared = path.join(prof.home, '.agent-work-plan');
  settings[agy.SETTING] = [{ name: 'Stand-in agy', program: process.execPath, args: [agy.FAKE_AGY],
    env: { HOME: channelHome, USERPROFILE: channelHome, AGENT_WORK_PLAN_HOME: shared, FAKE_AGY_LOG: log, FAKE_AGY_FIRST: firstId() } }];
  const agyHome = path.join(channelHome, '.gemini');
  let w = null;
  const made = [];
  try {
    // AR1. The plugin in the channel's folder, the window's own copy turned off, and the channel in the user settings.
    fs.mkdirSync(channelHome, { recursive: true });
    const fit = python ? { launcher: [python], executable: python, version: '' } : undefined;
    const put = await plugin.install({ home: agyHome, ...(fit ? { python: fit } : {}), load: true });
    const own = plugin.configFile(path.join(prof.home, '.gemini'));
    fs.mkdirSync(path.dirname(own), { recursive: true });
    fs.writeFileSync(own, JSON.stringify({ plugins: { [plugin.PLUGIN]: { enabled: false } } }, null, 2));
    const st = plugin.status({ home: agyHome });
    check(!!put && put.loaded === true && st.ours && st.loaded,
      `${NAME}: Agent Tower's plugin is in the channel's own .gemini and loads there; the window's copy is turned off in its own home`, put);
    w = await prof.start();
    const set = await until(() => w.call(`const c = vscode.workspace.getConfiguration().inspect("${agy.SETTING}"); return c && Array.isArray(c.globalValue) && c.globalValue.length === 1 ? c.globalValue[0].env : null;`).catch(() => null), 30000, 500);
    if (!check(!!set && set.HOME === channelHome && set.USERPROFILE === channelHome, `${NAME}: the Antigravity channel, in the window's user settings, runs the stand-in agy with a home folder of its own`, set)) return;
    const k = agy.kit({ page: w.page, call: w.call, until });
    /* Brings conversation `id`'s tab to the front and gives its page, once VS Code draws it there. */
    const front = async (id) => {
      await w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
        if (!t) return false; await vscode.commands.executeCommand("vscode.openWith", t.input.uri, t.input.viewType, { viewColumn: t.group.viewColumn, preserveFocus: false }); return true;`, id).catch(() => false);
      return until(async () => { const f = await k.pageOf(id); return f && await f.evaluate(() => document.visibilityState === 'visible').catch(() => false) ? f : null; }, 30000, 300);
    };
    await w.call(agy.LISTEN);

    // AR2. The lead and the conversation it leads.
    const lead = await k.open();
    if (lead.id) made.push(lead.id);
    if (!check(!!lead.f, `${NAME}: New Antigravity Conversation opens the lead's page`, lead.id)) return;
    await k.send(lead.f, LEAD);
    const target = await k.open();
    if (target.id) made.push(target.id);
    if (!check(!!target.f, `${NAME}: New Antigravity Conversation opens the target's page`, target.id)) return;
    await k.send(target.f, TARGET);
    const listed = await until(async () => {
      const a = await agy.listed(w.call, lead.id);
      const b = await agy.listed(w.call, target.id);
      return a && b && a.title === LEAD && b.title === TARGET ? { a, b } : null;
    }, 30000, 300);
    if (!check(!!listed, `${NAME}: Agent Tower lists both Antigravity conversations by the titles agy gave them`, listed)) return;
    const planDir = plugin.planDir(agyHome);
    fs.mkdirSync(planDir, { recursive: true });
    const plan = path.join(planDir, `${target.id}.json`);
    fs.writeFileSync(plan, JSON.stringify({ format: 1, nodes: [{ title: 'Answer the lead', state: 'doing' }] }));
    const leadKey = `antigravity:${lead.id}`;
    const targetKey = `antigravity:${target.id}`;
    await agy.lead(w.call, { key: leadKey, title: LEAD }, [{ key: targetKey, name: TARGET, plan }]);
    const steward = await until(async () => { const c = await agy.listed(w.call, lead.id); return c && c.steward ? c : null; }, 40000, 500);
    if (!check(!!steward, `${NAME}: once the table names it, Agent Tower lists the lead with steward true`, steward || await agy.listed(w.call, lead.id))) return;
    const ran = await until(() => (/host modules: the conversation host carries out/.test(hostLogText(prof.base)) ? true : null), 60000, 1000);
    check(!!ran, `${NAME}: the window's conversation host carries out the supervisors' requests`, hostLogs(prof.base));

    // AR3. The lead runs steward-relay.py, and the host carries the message to the target.
    if (!python) {
      console.log(`  note  ${NAME}: no Python 3.7 or later here, so the lead does not run steward-relay.py`);
      return;
    }
    const script = path.join(plugin.pluginDir(agyHome), 'hooks', 'steward-relay.py');
    if (!check(fs.existsSync(script), `${NAME}: the plugin in the channel's folder has steward-relay.py`, script)) return;
    const before = agy.prompts(log).length;
    await w.ext('return api.test.send(arg.id, arg.text);', { id: lead.id, text: `run ${relayCommand(python, script, targetKey)}` });
    const leadPage = await front(lead.id);
    const said = async () => (leadPage ? leadPage.evaluate(lastReply).catch(() => '') : '');
    const answer = await until(async () => { const r = await said(); return /\b(Sent|Not sent)\b/.test(r) ? r : null; }, 120000, 1000);
    check(!!answer && /^Sent: /m.test(answer), `${NAME}: steward-relay.py, run by the lead, says Sent`, answer || await said());
    const got = await until(() => agy.prompts(log).slice(before).find((p) => p.includes(MESSAGE) && p.includes('Sent by the supervisor')) || null, 60000, 500);
    check(!!got && got.includes(`"${LEAD}"`), `${NAME}: the target is sent the message after the supervisor's line naming the lead`, got || agy.prompts(log).slice(before));
    const confirmed = await until(() => (new RegExp(`confirm request relay from ${leadKey}: confirmed`).test(hostLogText(prof.base)) ? true : null), 30000, 1000);
    const logged = hostLogText(prof.base).split('\n').filter((l) => l.includes('confirm request') || l.includes('supervisor request'));
    check(!!confirmed, `${NAME}: the conversation host confirmed the request from the lead's own call`, logged.slice(-6));
    const bottom = (f) => (f ? f.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = l.scrollHeight; }).catch(() => {}) : null);
    await bottom(leadPage);
    await w.page.mouse.move(2, 300);
    await shot('antigravity-relay-01-sent', { on: w.page, part: EDITOR, features: ['antigravity-relay'],
      expect: `The Antigravity conversation "${LEAD}" in front in the editor: under your message, a run_command row whose command runs steward-relay.py with ${targetKey} and the message "${MESSAGE}", and the reply "Sent: it reached the conversation as the user's message." Not: "Not sent", or an error notice.` });
    await bottom(await front(target.id));
    await w.page.mouse.move(2, 300);
    await shot('antigravity-relay-02-delivered', { on: w.page, part: EDITOR, features: ['antigravity-relay'],
      expect: `The Antigravity conversation "${TARGET}" in front in the editor: after its first turn, the message "${MESSAGE}" with "Sent by ${LEAD}" under it, and the stand-in's reply repeating the supervisor's line "Sent by the supervisor "${LEAD}" (antigravity:<id>) for the user:" and the message. Not: the message missing, or an error notice.` });
    void sleep;
  } finally {
    if (w) {
      await agy.unlead(w.call).catch(() => {});
      for (const id of made) await agy.kit({ page: w.page, call: w.call, until }).close(id);
      await w.call(agy.UNLISTEN).catch(() => {});
      await w.close().catch(() => {});
    }
    for (const f of hostLogs(prof.base)) { try { fs.copyFileSync(f, path.join(OUT, `${NAME}-host-${path.basename(path.dirname(f))}.log`)); } catch (_) { /* not copied */ } }
    prof.logs();
  }
}

module.exports = { run, relayCommand };
