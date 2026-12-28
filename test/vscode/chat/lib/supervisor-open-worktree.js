// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step supervisor-open-worktree of test/vscode/chat/run.js: a supervisor opens a conversation in a new worktree, from
 * its own request, on the fake backend. The window's folder is made a git repository with one commit, and an OpenCode
 * conversation, "Worktree lead", is made a supervisor in Agent Tower's supervisors' table of this window, with "New
 * conversations" on and none ticked. The user asks it to call supervise_open with `worktree`; the fake backend runs
 * the plugin's own supervise-tool.js, which writes the request through the shared scripts, and Agent Tower in this
 * window takes it (src/supervisors/relay.js): it asks this extension whether Worktree lead made that call, with every
 * field the call has, and then makes the worktree and opens the conversation there (src/supervisors/window.js,
 * open-worktree.js), as for a supervisor of any agent.
 *
 *   - a worktree whose branch exists is refused, and nothing is made;
 *   - the worktree goes in <main work tree>/.claude/worktrees/<name>, on a new branch from HEAD; the tool's answer names
 *     it; info/exclude keeps it out of git status;
 *   - it is registered as the new conversation's worktree, and the plan of that conversation's deletion offers it,
 *     ticked, with its branch.
 *
 * On Windows the paths git prints with forward slashes and the temporary folder's short names meet the real paths here.
 * Afterwards the worktree, its branch and the repository are taken away, and the supervisors' table is as before.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../../../src/files');

/* `folder` made a git repository with one commit on main, unless it is one already: a function that undoes it, or one
   that does nothing. */
function makeRepo(folder, git) {
  const dot = path.join(folder, '.git');
  if (fs.existsSync(dot)) return () => {};
  git('init', '-q');
  git('checkout', '-q', '-B', 'main');
  git('add', '-A');
  git('commit', '-q', '--allow-empty', '-m', 'Start');
  return () => { try { fs.rmSync(dot, { recursive: true, force: true }); } catch (_) { /* left */ } };
}

/* t: { page, call, ext, check, until, sleep, frameWith, folder, home } */
async function run(t) {
  const { page, call, ext, check, until, sleep, frameWith, folder, home } = t;
  const git = (...args) => cp.execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args],
    { cwd: folder, stdio: 'pipe', encoding: 'utf8', windowsHide: true }).trim();
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  const where = await call('const p = require("path"), os = require("os"); return { dir: p.join(process.env.AGENT_WORK_PLAN_HOME || p.join(os.homedir(), ".agent-work-plan"), "supervisors"), home: os.homedir() };');
  if (!check(!!where && where.dir.startsWith(where.home), "Agent Tower's supervisors folder is under the window's own home", where)) return;
  const tableFile = path.join(where.dir, 'stewards.json');
  let before = null;
  try { before = fs.readFileSync(tableFile, 'utf8'); } catch (_) { before = null; }
  const undoRepo = makeRepo(folder, git);
  const real = (p) => fs.realpathSync.native(p);
  const wt = (n) => path.join(real(folder), '.claude', 'worktrees', n);
  const branch = (n) => { try { return git('rev-parse', '--verify', '-q', `refs/heads/${n}`); } catch (_) { return ''; } };
  try {
    git('branch', 'taken');
    const head = git('rev-parse', 'HEAD');

    // The supervisor: a new OpenCode conversation, named, and made a supervisor in the table.
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    await sleep(1500);
    const f = await frameWith(page, '#input', 30000);
    const id = f ? await until(async () => (await inFront()) || null, 10000) : '';
    if (!check(!!f && !!id, 'a new conversation opens for the supervisor', id)) return;
    const idle = () => until(() => f.evaluate(() => document.body.dataset.status === 'idle' || null), 60000);
    const say = async (text) => {
      await f.fill('#input', text);
      await f.press('#input', 'Enter');
      await until(() => f.evaluate((w) => [...document.querySelectorAll('#log .msg.user .bubble')].some((b) => b.textContent === w) || null, text), 15000);
      return idle();
    };
    await say('Reply with only the word ready.');
    await ext('return api.test.rename(arg.id, arg.title);', { id, title: 'Worktree lead' });
    const OC = (await ext('return api.test.source.id;')) || 'opencode';
    const leadKey = `${OC}:${id}`;
    fs.mkdirSync(where.dir, { recursive: true });
    const table = (() => { try { return JSON.parse(before || ''); } catch (_) { return null; } })() || { version: 5, stewards: {}, leads: {}, tickets: {} };
    /* With "New conversations" on, as the Supervisor panel's switch writes it, it is a supervisor with no conversation ticked yet. */
    table.stewards = Object.assign({}, table.stewards, { [leadKey]: { manages: [], at: Date.now(), title: 'Worktree lead', names: {}, paths: {}, newSince: Date.now() } });
    writeAtomic(tableFile, JSON.stringify(table));
    const supervises = await until(async () => {
      const all = await call('const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower; return ap.allConversations().filter((c) => c.sessionId === arg).map((c) => c.steward === true);', id);
      return Array.isArray(all) && all[0] === true ? true : null;
    }, 30000);
    check(supervises === true, 'Agent Tower lists Worktree lead as a supervisor', supervises);

    /* What the fake backend recorded of the supervisor's tool results. */
    const toolResult = (re) => until(() => {
      let db = null;
      try { db = JSON.parse(fs.readFileSync(path.join(home, 'fake-backend.json'), 'utf8')); } catch (_) { return null; }
      const ev = ((db.sessions[id] || {}).events || []).filter((e) => e.type === 'toolResult' && re.test(e.content || '')).pop();
      return ev ? ev.content : null;
    }, 90000);

    // A worktree whose branch exists: refused, nothing made.
    await say(`Use the supervise_open tool to open ${folder} in the new worktree taken with this message: Reply with only the word started.`);
    const refused = await toolResult(/supervise_open|branch taken|Not done|Opened/);
    check(!!refused && /^Not done: .*the branch taken already exists/.test(refused) && !fs.existsSync(wt('taken')),
      'a supervisor\'s open in a worktree whose branch exists is refused, and nothing is made', refused);

    // The supervisor's open in a new worktree: confirmed, made, opened there.
    await say(`Use the supervise_open tool to open ${folder} in the new worktree reader with this message: Reply with only the word started.`);
    const said = await toolResult(/^Opened/);
    const dir = wt('reader');
    const out = { said, there: fs.existsSync(path.join(dir, '.git')), at: '', branch: '', status: '' };
    if (out.there) Object.assign(out, { at: git('-C', dir, 'rev-parse', 'HEAD'), branch: git('-C', dir, 'rev-parse', '--abbrev-ref', 'HEAD'), status: git('status', '--porcelain') });
    check(!!said && /[\\/]\.claude[\\/]worktrees[\\/]reader\b/.test(said) && /on the new branch reader/.test(said),
      'the supervisor\'s supervise_open with a worktree is confirmed and done, and its answer names the worktree and its branch', said);
    check(out.there && out.at === head && out.branch === 'reader', 'the worktree is made in the main work tree\'s .claude/worktrees/reader, on a new branch reader from HEAD', out);
    check(out.there && !/\.claude/.test(out.status), 'git status in the main work tree leaves the worktree out', out.status);

    // Registered as the new conversation's worktree; its deletion offers it, ticked, with its branch.
    const m = /(?:Its key: (?:[a-z-]+:)?|Session id: )(\S+)/.exec(said || '');
    const sid = m ? m[1] : '';
    const reg = sid ? await until(() => call(`
      const path = require('path');
      const tower = vscode.extensions.getExtension('xnervwang.agent-tower');
      const R = require(path.join(tower.extensionPath, 'src', 'resources.js')).createResources({});
      const entries = R.read(arg.source, arg.sid).entries.map((e) => [e.kind, e.path]);
      const plan = await R.plan([{ sourceId: arg.source, sessionId: arg.sid }], { workspace: [arg.folder], branches: true });
      return entries.length ? { entries, items: (plan[0] ? plan[0].items : []).map((i) => [i.kind, i.picked, i.locked]) } : null;`, { source: OC, sid, folder }), 15000) : null;
    check(!!reg && reg.entries.length === 1 && reg.entries[0][0] === 'worktree' && real(reg.entries[0][1]).toLowerCase() === real(dir).toLowerCase()
      && JSON.stringify(reg.items) === JSON.stringify([['worktree', true, false], ['branch', true, false]]),
    'it is registered as the new conversation\'s worktree, and its deletion offers the worktree and its branch, both ticked', { sid, reg });
  } finally {
    await call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    try { git('worktree', 'remove', '--force', wt('reader')); } catch (_) { /* not made */ }
    for (const b of ['reader', 'taken']) { try { git('branch', '-D', b); } catch (_) { /* none */ } }
    try { fs.rmSync(path.join(folder, '.claude'), { recursive: true, force: true }); } catch (_) { /* left */ }
    undoRepo();
    try { if (before === null) fs.unlinkSync(tableFile); else writeAtomic(tableFile, before); } catch (_) { /* left */ }
  }
}

module.exports = { run };
