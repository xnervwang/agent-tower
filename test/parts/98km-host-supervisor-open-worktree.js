// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's --open --worktree <name> [--base <ref>] in the conversation host (src/agent-host/host-supervisors.js,
 * src/supervisors/open-worktree.js), in a real git repository, with a stand-in for the host's moduleApi and the host's
 * own checks (src/agent-host/checks.js), which confirm each request from the supervisor's Bash call of steward-relay.js
 * that the stand-in reports first, as the host confirms a Claude Code supervisor's:
 *   - refused, with nothing made: a name that is not one folder and branch name, a start without a worktree (both in
 *     the relay, src/supervisors/relay.js), a folder in no repository, a worktree folder or branch that exists, a start
 *     that is no commit, and, with --tab, a repository no window has a folder of first;
 *   - made: <main work tree>/.claude/worktrees/<name> on a new branch <name> from the start, else the folder's HEAD;
 *     the conversation is started in it, registered as its worktree (src/resources.js register()) before its first
 *     message goes, the repository's info/exclude keeps it out of git status, and the answer names it;
 *   - a window whose first folder is another working tree of the same repository is enough, and the tab opens there;
 *   - taken back, worktree and branch, when the conversation does not start;
 *   - without --worktree, --tab needs a window whose first folder is that folder, and an open with no tab needs none.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SUP = '5b000000-0000-4000-8000-0000000000a1';
const M = '5b000000-0000-4000-8000-0000000000b2';

module.exports = async ({ eq, tmp, root, note }) => {
  const git = (dir, ...args) => cp.execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try { git(root, '--version'); } catch (_) { note('git is not on the PATH here'); return; }
  const { createHostSupervisors } = require(path.join(root, 'src', 'agent-host', 'host-supervisors.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const { createResources } = require(path.join(root, 'src', 'resources.js'));
  const { createChecks } = require(path.join(root, 'src', 'agent-host', 'checks.js'));

  const real = (p) => fs.realpathSync(p);
  const repo = real(tmp('open-wt-repo'));
  git(repo, 'init', '-q', '-b', 'main');
  const commit = (m) => git(repo, '-c', 'user.name=t', '-c', 'user.email=t@e', 'commit', '-q', '--allow-empty', '-m', m);
  commit('one');
  const first = git(repo, 'rev-parse', 'HEAD');
  commit('two');
  const head = git(repo, 'rev-parse', 'HEAD');
  /* Another working tree of the same repository, as a window's first folder. */
  const beside = path.join(real(tmp('open-wt-beside')), 'tree');
  git(repo, 'worktree', 'add', '-q', '-b', 'beside', beside, head);
  const elsewhere = real(tmp('open-wt-elsewhere'));
  git(elsewhere, 'init', '-q', '-b', 'main');
  const plain = real(tmp('open-wt-plain'));
  const trees = () => git(repo, 'worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).length;
  const branch = (n) => { try { return git(repo, 'rev-parse', '--verify', '-q', `refs/heads/${n}`); } catch (_) { return ''; } };
  const wt = (n) => path.join(repo, '.claude', 'worktrees', n);

  const shared = tmp('open-wt-shared');
  const dir = path.join(shared, 'supervisors');
  const chatHome = tmp('open-wt-chat-home');
  const resources = createResources({ home: () => chatHome });
  const log = { created: [], delivered: [], actions: [], registeredAtDeliver: [] };
  let failCreate = false;
  const recs = new Map([[`claude:${SUP}`, { attached: 1 }]]);
  /* The host's listeners for its conversations' events: the supervisor's calls go to its checks. */
  const heard = new Set();
  const api = {
    onEvent(fn) { heard.add(fn); return { dispose() { heard.delete(fn); } }; },
    conversations: () => [{ id: SUP, engine: 'claude' }],
    hostKeyOf: (sourceId, sessionId) => (sourceId === 'claude-code' && sessionId ? `claude:${sessionId}` : ''),
    engineOfSource: (s) => (s === 'claude-code' ? 'claude' : ''),
    sourceIdOf: () => 'claude-code',
    sessions: () => [{ key: SUP, sourceId: 'claude-code', sessionId: SUP, engine: 'claude', title: 'Lead', cwd: repo, activity: 'stopped', running: true, lastUserAt: 0, lastActiveAt: 0, plan: '', open: true, shown: true, supervises: true }],
    record: (hk) => { const r = recs.get(hk); return r ? { key: hk, id: hk.slice(7), engine: 'claude', cwd: repo, state: 'stopped', attached: r.attached } : null; },
    open: async () => { throw new Error('not here'); },
    create: async (folder) => {
      if (failCreate) throw new Error('the agent did not start');
      const id = crypto.randomUUID();
      log.created.push(folder);
      recs.set(`claude:${id}`, { attached: 0 });
      return { key: `claude:${id}`, id, engine: 'claude' };
    },
    deliver: async (hk, text) => {
      log.delivered.push([hk, text]);
      log.registeredAtDeliver.push(resources.read('claude-code', hk.slice(7)).entries.map((e) => [e.kind, e.path]));
      return { outcome: 'submitted', reason: '' };
    },
    windowAction: async (name, args) => { log.actions.push([name, args]); return { outcome: 'opened', reason: '' }; },
    rename: async () => ({ outcome: 'done' }), close: () => true, setModel: async () => ({ outcome: 'set' }),
    handle: () => ({ dispose() {} }),
  };
  const checks = createChecks(api, { engines: ['claude'], confirmMs: 3000, pollMs: 20 });
  const sup = createHostSupervisors(api, { checks, engines: ['claude'], shared, passMs: 3600000, attachMs: 50, log: () => {}, resources });
  await sup.start();
  const svc = sup.service();
  table.setManaged(SUP, [M], { [M]: 'b2' }, { dir, title: 'Lead', now: Date.now() });
  await svc.pass();
  const windowEntry = (folders) => {
    fs.mkdirSync(path.join(dir, 'windows'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'windows', `${process.ppid}.json`), JSON.stringify({ at: Date.now(), pid: process.ppid, name: 'repo', folders, sessions: [SUP] }));
  };
  /* A word of a command line, quoted when the shell would split it. */
  const word = (w) => (/^[A-Za-z0-9_./:=-]+$/.test(w) ? w : `'${String(w).replace(/'/g, "'\\''")}'`);
  let calls = 0;
  /* The supervisor's Bash call of steward-relay.js --open, as Claude Code reports it. */
  const ran = (folder, extra, text) => {
    const args = ['--open', folder, ...['worktree', 'base'].filter((k) => k in extra).flatMap((k) => [`--${k}`, extra[k]]),
      ...['tab', 'show'].filter((k) => extra[k] === true).map((k) => `--${k}`)];
    const command = `node /plugin/hooks/steward-relay.js ${args.map(word).join(' ')} <<'EOF'\n${text}\nEOF`;
    for (const fn of [...heard]) fn({ id: SUP, engine: 'claude', ev: { type: 'toolCall', id: `bash${++calls}`, name: 'Bash', input: { command } } });
  };
  /* An --open as steward-relay.js writes it, with the call it carries, after the supervisor ran it. */
  const open = async (folder, extra = {}, { forged = false } = {}) => {
    const id = crypto.randomUUID();
    const text = 'Port the reader.';
    if (!forged) ran(folder, extra, text);
    const req = Object.assign({ id, at: Date.now(), seq: 1, steward: SUP, caller: SUP, via: 'command', action: 'open', to: folder, text, temp: false,
      call: Object.assign({ tool: 'steward-relay.js', text, folder, temp: false }, extra) }, extra);
    fs.writeFileSync(path.join(dir, 'relay', `${id}.v4.json`), JSON.stringify(req));
    await svc.take();
    try { return JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${id}.result.json`), 'utf8')); } catch (_) { return null; }
  };
  const said = (r) => [r && r.outcome, (r && r.reason) || ''];

  try {
    windowEntry([repo]);
    /* ── refused before anything is made ── */
    const refusals = [];
    for (const [why, folder, extra, re] of [
      ['name', repo, { worktree: 'a b' }, /worktree name "a b" is not 1 to 64 letters/],
      ['dot dot', repo, { worktree: 'a..b' }, /cannot be a branch name/],
      ['base alone', repo, { base: first }, /needs a new worktree/],
      ['option base', repo, { worktree: 'opt', base: '--orphan' }, /is not a commit, branch or tag name/],
      ['no repository', plain, { worktree: 'nowhere' }, /is not in a git repository with a work tree/],
      ['branch exists', repo, { worktree: 'beside' }, /the branch beside already exists/],
      ['not a commit', repo, { worktree: 'bad-start', base: 'no-such-ref' }, /no-such-ref is not a commit in the repository of/],
    ]) {
      if (why === 'no repository') windowEntry([plain]);
      const r = await open(folder, extra);
      if (why === 'no repository') windowEntry([repo]);
      refusals.push([why, r && r.outcome, re.test((r && r.reason) || '') || (r && r.reason)]);
    }
    fs.mkdirSync(wt('taken'), { recursive: true });
    const taken = await open(repo, { worktree: 'taken' });
    refusals.push(['folder exists', taken && taken.outcome, /taken already exists; name another worktree/.test((taken && taken.reason) || '') || (taken && taken.reason)]);
    windowEntry([elsewhere]);
    const noWindow = await open(repo, { worktree: 'nowin', tab: true });
    refusals.push(['no window of the repository', noWindow && noWindow.outcome, /no VS Code window has a folder of the git repository of .* as its first folder, so no tab can open there; open it without a tab$/.test((noWindow && noWindow.reason) || '') || (noWindow && noWindow.reason)]);
    eq(refusals, [['name', 'refused', true], ['dot dot', 'refused', true], ['base alone', 'refused', true], ['option base', 'refused', true],
      ['no repository', 'refused', true], ['branch exists', 'refused', true], ['not a commit', 'refused', true], ['folder exists', 'refused', true],
      ['no window of the repository', 'refused', true]],
    'a bad name, a start without a worktree or that is no commit, a folder in no repository, a worktree or branch that exists, and a tab in a repository no window has first are refused');
    eq([log.created, trees(), branch('nowin'), branch('bad-start'), fs.existsSync(wt('nowin'))], [[], 2, '', '', false], 'and nothing was made for any of them');

    /* ── one the supervisor did not run ── */
    const forgedOpen = await open(repo, { worktree: 'forged' }, { forged: true });
    eq([forgedOpen && forgedOpen.outcome, /does not confirm that this conversation itself ran .*steward-relay\.js --open with these parameters/.test((forgedOpen && forgedOpen.reason) || '') || (forgedOpen && forgedOpen.reason),
      branch('forged'), log.created], ['refused', true, '', []], 'an open the supervisor did not run is refused by the host\'s checks, and nothing is made');

    /* ── made, registered, opened in it ── */
    windowEntry([repo]);
    const made = await open(repo, { worktree: 'reader' });
    const dirOf = wt('reader');
    eq([said(made), made && made.worktree, log.created, branch('reader'), git(dirOf, 'rev-parse', 'HEAD'), git(dirOf, 'rev-parse', '--abbrev-ref', 'HEAD')],
      [['submitted', ''], { path: dirOf, branch: 'reader' }, [dirOf], head, head, 'reader'],
      'the worktree is made in the main work tree on a new branch from the folder\'s HEAD, the conversation starts in it, and the answer names it');
    const reg = resources.read('claude-code', made.sessionId).entries;
    eq([reg.map((e) => [e.kind, e.path, e.repo, e.machine === require('os').hostname(), !!e.stat]), log.registeredAtDeliver.slice(-1)],
      [[['worktree', dirOf, repo, true, true]], [[['worktree', dirOf]]]], 'it is registered as the new conversation\'s worktree before its first message goes to it');
    eq([git(repo, 'status', '--porcelain'), fs.readFileSync(path.join(repo, '.git', 'info', 'exclude'), 'utf8').split('\n').includes('**/.claude/worktrees/')], ['', true],
      'the repository\'s info/exclude keeps .claude/worktrees/ out of git status');
    const plannedDelete = await resources.plan([{ sourceId: 'claude-code', sessionId: made.sessionId }], { workspace: [repo], branches: true });
    eq(plannedDelete[0].items.map((i) => [i.kind, i.picked, i.locked]), [['worktree', true, false], ['branch', true, false]],
      'deleting the conversation offers to remove the worktree, ticked, and its branch, which has nothing the default branch lacks');

    /* ── a start, and a window on another working tree of the repository ── */
    windowEntry([beside]);
    log.actions.length = 0;
    const based = await open(repo, { worktree: 'based', base: first, show: true });
    eq([said(based), git(wt('based'), 'rev-parse', 'HEAD'), log.actions.filter(([n]) => n === 'openHere').map(([, a]) => a.folder)],
      [['submitted', ''], first, [beside]],
      'with --base it starts from that commit; a window whose first folder is another working tree of the repository is enough, and the tab opens in that window');

    /* ── taken back when the conversation does not start ── */
    windowEntry([repo]);
    failCreate = true;
    const failed = await open(repo, { worktree: 'failed' });
    failCreate = false;
    eq([failed && failed.outcome, /the new conversation was not started: the agent did not start; the worktree .* was taken back$/.test((failed && failed.reason) || '') || (failed && failed.reason),
      fs.existsSync(wt('failed')), branch('failed'), trees()], ['notReceived', true, false, '', 4],
    'when the conversation does not start, the worktree and its branch are taken back');

    /* ── without --worktree a tab needs a window whose workspace holds the folder; the conversation does not ── */
    windowEntry([repo]);
    log.created.length = 0;
    const inBeside = await open(beside, { tab: true });
    eq([inBeside && inBeside.outcome, /^no VS Code window has .* among its workspace folders or under one of them, so no tab can open there; open it without a tab$/.test((inBeside && inBeside.reason) || ''), log.created], ['refused', true, []],
      'an --open --tab without --worktree needs a window whose workspace holds that folder, and starts nothing without one');
    const noTab = await open(beside);
    eq([said(noTab), noTab && noTab.shown, log.created], [['submitted', ''], 'none', [beside]], 'with no tab it is started there all the same, though no window has that folder');
  } finally {
    sup.dispose();
    checks.dispose();
  }
};
