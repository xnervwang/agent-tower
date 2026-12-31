// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step antigravity-temp-open of test/vscode/chat/run.js: an Antigravity supervisor asks for a temporary Antigravity
 * conversation with steward-relay.js --open --temp while the agy the conversation host runs is 1.5.18, which deletes no
 * conversation. The script sends the request on, as for any agent; the host, which reads the version of the agy it
 * would run (src/agent-host/host-supervisors.js open, the engine's deleteRefusal()), turns it down with the reason and
 * starts nothing, and the script prints that reason after "Not done:". An ordinary --open of the same supervisor still
 * opens a new Antigravity conversation. Set up as step antigravity-relay is (lib/antigravity-relay.js): a window of its
 * own whose Antigravity channel, in its user settings, runs the stand-in agy (test/fake-agy.js, here with
 * --fake-version=1.5.18) with a home folder of its own.
 */
const fs = require('fs');
const path = require('path');
const agy = require('./agy');

const NAME = 'antigravity-temp-open';
const LEAD = 'text Temp lead';
const TARGET = 'text Temp target';
const TEMP_MESSAGE = 'Reply with the word TEMPORARY.';
const ORDINARY_MESSAGE = 'Reply with the word ORDINARY.';
const OLD = '1.5.18';
const REFUSED = 'Not done: Antigravity cannot start temporary conversations here (Antigravity CLI 1.5.18 cannot delete conversations; '
  + 'update it to 1.5.19 or later), so nothing was started; tell the user, and open an ordinary conversation only if they want one';
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const EDITOR = '#workbench\\.parts\\.editor';

/* A number for the stand-in's first conversation, apart from any other stand-in's of the run (lib/agy.js firstId). */
const firstId = () => String((Math.floor(Date.now() / 100) % 1e8) * 1000 + 1);

/* The command the lead runs with Node `node`: steward-relay.js with `args` and `message` on standard input, in the
   supervisor skill's form for the shell agy runs commands in. */
function openCommand(node, script, args, message) {
  if (process.platform === 'win32') {
    return `$OutputEncoding = [Text.UTF8Encoding]::new($false)\n$env:ELECTRON_RUN_AS_NODE = '1'\n@'\n${message}\n'@ | & '${node}' "${script}" ${args.map((a) => `"${a}"`).join(' ')}`;
  }
  return `'${node}' '${script}' ${args.map((a) => `'${a}'`).join(' ')} <<'EOF'\n${message}\nEOF`;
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

/* In a chat page: the words of its replies. */
function replies() {
  return [...document.querySelectorAll('#log .msg.reply .md')].map((r) => r.textContent);
}

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root, OUT }) */
async function run(t) {
  const { check, shot, until, sleep, ownWindow, root, OUT } = t;
  const plugin = require(path.join(ROOT, 'src', 'engines', 'antigravity', 'plugin.js'));
  const channelHome = path.join(root, `${NAME}-channel-home`);
  const log = path.join(root, `${NAME}-agy.jsonl`);
  const settings = {};
  const prof = ownWindow(NAME, { settings, env: { AGENT_TOWER_AUTOSTART_TABLE: path.join(root, `crontab-${NAME}`) } });
  const shared = path.join(prof.home, '.agent-work-plan');
  settings[agy.SETTING] = [{ name: 'Stand-in agy', program: process.execPath, args: [agy.FAKE_AGY, `--fake-version=${OLD}`],
    env: { HOME: channelHome, USERPROFILE: channelHome, AGENT_WORK_PLAN_HOME: shared, FAKE_AGY_LOG: log, FAKE_AGY_FIRST: firstId() } }];
  const agyHome = path.join(channelHome, '.gemini');
  const folder = path.join(root, `${NAME}-folder`);
  let w = null;
  const made = [];
  try {
    // AT1. The plugin in the channel's folder, the window's own copy turned off, and the channel in the user settings.
    fs.mkdirSync(channelHome, { recursive: true });
    fs.mkdirSync(folder, { recursive: true });
    const put = await plugin.install({ home: agyHome, load: true });
    const own = plugin.configFile(path.join(prof.home, '.gemini'));
    fs.mkdirSync(path.dirname(own), { recursive: true });
    fs.writeFileSync(own, JSON.stringify({ plugins: { [plugin.PLUGIN]: { enabled: false } } }, null, 2));
    const st = plugin.status({ home: agyHome });
    check(!!put && put.loaded === true && st.ours && st.loaded, `${NAME}: Agent Tower's plugin is in the channel's own .gemini and loads there`, put);
    w = await prof.start();
    const set = await until(() => w.call(`const c = vscode.workspace.getConfiguration().inspect("${agy.SETTING}"); return c && Array.isArray(c.globalValue) && c.globalValue.length === 1 ? c.globalValue[0].args : null;`).catch(() => null), 30000, 500);
    if (!check(Array.isArray(set) && set.includes(`--fake-version=${OLD}`), `${NAME}: the Antigravity channel runs the stand-in agy as ${OLD}`, set)) return;
    const k = agy.kit({ page: w.page, call: w.call, until });
    const front = async (id) => {
      await w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
        if (!t) return false; await vscode.commands.executeCommand("vscode.openWith", t.input.uri, t.input.viewType, { viewColumn: t.group.viewColumn, preserveFocus: false }); return true;`, id).catch(() => false);
      return until(async () => { const f = await k.pageOf(id); return f && await f.evaluate(() => document.visibilityState === 'visible').catch(() => false) ? f : null; }, 30000, 300);
    };
    await w.call(agy.LISTEN);

    // AT2. The supervisor and a conversation it leads, as the Supervisor panel writes the table.
    const lead = await k.open();
    if (lead.id) made.push(lead.id);
    if (!check(!!lead.f, `${NAME}: New Antigravity Conversation opens the supervisor's page`, lead.id)) return;
    await k.send(lead.f, LEAD);
    const target = await k.open();
    if (target.id) made.push(target.id);
    if (!check(!!target.f, `${NAME}: New Antigravity Conversation opens the led conversation's page`, target.id)) return;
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
    fs.writeFileSync(plan, JSON.stringify({ format: 1, nodes: [{ title: 'Wait for the lead', state: 'doing' }] }));
    const leadKey = `antigravity:${lead.id}`;
    await agy.lead(w.call, { key: leadKey, title: LEAD }, [{ key: `antigravity:${target.id}`, name: TARGET, plan }]);
    const steward = await until(async () => { const c = await agy.listed(w.call, lead.id); return c && c.steward ? c : null; }, 40000, 500);
    if (!check(!!steward, `${NAME}: once the table names it, Agent Tower lists the supervisor with steward true`, steward || await agy.listed(w.call, lead.id))) return;
    const ran = await until(() => (/host modules: the conversation host carries out/.test(hostLogText(prof.base)) ? true : null), 60000, 1000);
    check(!!ran, `${NAME}: the window's conversation host carries out the supervisors' requests`, hostLogs(prof.base));

    const script = path.join(plugin.pluginDir(agyHome), 'hooks', 'steward-relay.js');
    if (!check(fs.existsSync(script), `${NAME}: the plugin in the channel's folder has steward-relay.js`, script)) return;
    const leadPage = await front(lead.id);
    const said = async () => (leadPage ? leadPage.evaluate(replies).catch(() => []) : []);
    /* Runs steward-relay.js from the supervisor with `args`, and gives the answer it printed, the first reply after it. */
    const ask = async (args, message) => {
      const before = (await said()).length;
      await w.ext('return api.test.send(arg.id, arg.text);', { id: lead.id, text: `run ${openCommand(process.execPath, script, args, message)}` });
      return until(async () => { const r = (await said()).slice(before).find((x) => /\b(Opened|Not done)\b/.test(x)); return r || null; }, 120000, 1000);
    };
    /* The reply at the bottom of the log, with no notification over it (the agy version warning, say). */
    const bottom = async () => {
      await w.call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => false);
      if (leadPage) await leadPage.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = l.scrollHeight; }).catch(() => {});
      await w.page.mouse.move(2, 300);
    };

    // AT3. --open --temp: written as any request, turned down by the host with the reason, nothing started.
    const prompted = agy.prompts(log).length;
    /* The prompts agy was given since, but for the supervisor's own command, which holds the message too. */
    const given = () => agy.prompts(log).slice(prompted).filter((p) => !p.includes('steward-relay.js'));
    const temp = await ask(['--open', folder, '--temp'], TEMP_MESSAGE);
    check(!!temp && temp.includes(REFUSED), `${NAME}: steward-relay.js --open --temp prints the host's reason after Not done: agy ${OLD} cannot delete a temporary conversation`, temp || await said());
    const tempLogged = await until(() => (new RegExp(`confirm request open from ${leadKey}: confirmed`).test(hostLogText(prof.base)) ? true : null), 30000, 1000);
    check(!!tempLogged, `${NAME}: the script wrote the request, which the host confirmed from the supervisor's own call before it turned it down`,
      hostLogText(prof.base).split('\n').filter((l) => l.includes('confirm request') || l.includes('supervisor request')).slice(-6));
    check(!given().some((p) => p.includes(TEMP_MESSAGE)), `${NAME}: no conversation was given the first message: nothing was started`, given());
    await bottom();
    await shot('antigravity-temp-open-01-refused', { on: w.page, part: EDITOR, features: ['antigravity-temp-open'],
      expect: `The Antigravity conversation "${LEAD}" in front in the editor: under your message, a run_command row whose command runs steward-relay.js --open <folder> --temp with the message "${TEMP_MESSAGE}", and the reply "${REFUSED}". Not: "Opened", or an error notice.` });

    // AT4. An ordinary --open of the same supervisor still opens a new Antigravity conversation.
    const ordinary = await ask(['--open', folder], ORDINARY_MESSAGE);
    check(!!ordinary && /Opened: a new conversation was started and its first message sent\./.test(ordinary) && !/temporary/.test(ordinary),
      `${NAME}: an ordinary --open with that agy opens a new Antigravity conversation`, ordinary || await said());
    const newKey = /Its key: antigravity:([^\s]+)/.exec(ordinary || '');
    if (newKey) made.push(newKey[1].replace(/\.$/, ''));
    const got = await until(() => given().find((p) => p.includes(ORDINARY_MESSAGE)) || null, 60000, 500);
    check(!!got, `${NAME}: and the new conversation is given its first message`, given());
    await bottom();
    await shot('antigravity-temp-open-02-ordinary', { on: w.page, part: EDITOR, features: ['antigravity-temp-open'],
      expect: `The Antigravity conversation "${LEAD}" in front in the editor: after the refusal, a second run_command row running steward-relay.js --open <folder> without --temp, and the reply starting "Opened: a new conversation was started and its first message sent." with "Its key: antigravity:<id>". Not: "Not done", or an error notice.` });
    void sleep;
  } finally {
    if (w) {
      await agy.unlead(w.call).catch(() => {});
      for (const id of made) await agy.kit({ page: w.page, call: w.call, until }).close(id).catch(() => {});
      await w.call(agy.UNLISTEN).catch(() => {});
      await w.close().catch(() => {});
    }
    for (const f of hostLogs(prof.base)) { try { fs.copyFileSync(f, path.join(OUT, `${NAME}-host-${path.basename(path.dirname(f))}.log`)); } catch (_) { /* not copied */ } }
    prof.logs();
  }
}

module.exports = { run };
