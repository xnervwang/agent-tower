// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plans of Claude Code and Codex conversations while another extension's copy of the work plan plugin keeps them
 * in Agent Tower's place: the window's pass finds that copy (chat/src/host/claude-work-plan.js and codex-work-plan.js
 * plansFrom), the chat pages' sources point planPath() into its data folder and name it in planReadDirs()
 * (chat/src/host/engine-source.js), and the core draws the plan from there in the plan summary, the Work plan view and
 * the questions, watching that folder. Nothing is written in that folder, a plan there this build cannot read gives no
 * summary and throws nothing, and once the other copy goes the plans are read from this copy's folder again.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const CC = 'c1a0d000-1111-4222-8333-444455556677';
const CX = '01a20000-0000-7000-8000-00000000c0e1';
const CLAUDE_OTHER = 'agent-work-plan@kept-market';
const CODEX_OTHER = 'agent-work-plan@codex-market';
const PY = { launcher: ['python3'], executable: '/usr/bin/python3', version: '3.9' };
const row = (title, state, more = {}) => Object.assign({ title, state }, more);

/* Every file under `dir` with its name, size, time and bytes, as one digest: the same digest, nothing written. */
function digestOf(dir) {
  const h = crypto.createHash('sha256');
  const walk = (d, rel) => {
    let names = [];
    try { names = fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)); } catch (_) { return; }
    for (const e of names) {
      const p = path.join(d, e.name), r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { h.update(`d ${r}\n`); walk(p, r); continue; }
      const st = fs.statSync(p);
      h.update(`f ${r} ${st.size} ${st.mtimeMs}\n`).update(fs.readFileSync(p));
    }
  };
  walk(dir, '');
  return h.digest('hex');
}

/* Stand-ins for the Codex engine's work plan methods that matter here: Codex loads `st.others`, and every call is
   recorded. */
function codexEngine(codexHome) {
  const calls = [];
  const st = { others: [CODEX_OTHER] };
  const skipped = () => ({ skipped: `Codex loads ${st.others.join(', ')}`, others: st.others.slice() });
  const e = {
    pluginStatus: async () => { calls.push('pluginStatus'); return { home: codexHome, installed: { current: false, why: 'not installed' }, load: 'no entry', others: st.others.slice() }; },
    dropStrayPlugins: async () => { calls.push('dropStrayPlugins'); return { dropped: [], left: [] }; },
    installPlugin: async () => { calls.push('installPlugin'); return st.others.length ? skipped() : { version: '1.0.0', python: 'python3', loaded: true, home: codexHome }; },
    pluginTokenMode: async () => { calls.push('pluginTokenMode'); return 'left'; },
    pluginHooks: async () => { calls.push('pluginHooks'); return { total: 0, review: [] }; },
    writePluginSettings: async () => { calls.push('writePluginSettings'); return true; },
    writePluginTimeZone: () => { calls.push('writePluginTimeZone'); return true; },
    setPluginLoaded: async () => { calls.push('setPluginLoaded'); return { enabled: false }; },
  };
  return { e, calls, st, open: async (fn) => fn(e) };
}

module.exports = async ({ eq, ok, bad, tmp, root, wait }) => {
  const cw = require(path.join(root, 'chat', 'src', 'claude-workplan'));
  const { createClaudeWorkPlan } = require(path.join(root, 'chat', 'src', 'host', 'claude-work-plan.js'));
  const { createCodexWorkPlan, dataDirOf: codexDataDirOf } = require(path.join(root, 'chat', 'src', 'host', 'codex-work-plan.js'));
  const { createEngineSource, readDirOf, AGENTS } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const check = (cond, msg, got) => { if (cond) ok(msg); else bad(`${msg}: got ${JSON.stringify(got)}`); };

  /* ── the other copy's folder, from its name ── */
  {
    const d = (name) => path.join('/c', 'plugins', 'data', name);
    eq([cw.dataDirOf('agent-work-plan@agent-tower', '/c'), cw.dataDirOf('agent-work-plan@claude-code-extras', '/c'), cw.dataDirOf('agent-work-plan@my.market', '/c'),
      cw.dataDirOf('other-plugin@market', '/c'), cw.dataDirOf('agent-work-plan@', '/c'), cw.dataDirOf(undefined, '/c')],
    [d('agent-work-plan-agent-tower'), d('agent-work-plan-claude-code-extras'), d('agent-work-plan-my-market'), '', '', ''],
    'Claude Code: a copy\'s data folder is its ref with every character but a letter, a digit, _ and - made a -, as this copy\'s own is; another plugin has none');
    const h = (name) => path.join('/h', 'plugins', 'data', name);
    eq([codexDataDirOf('agent-work-plan@codex-extras', '/h'), codexDataDirOf('agent-work-plan@agent-tower', '/h'), codexDataDirOf('agent-work-plan@a/b', '/h'),
      codexDataDirOf('other-plugin@market', '/h'), codexDataDirOf('agent-work-plan@codex-extras', '')],
    [h('agent-work-plan-codex-extras'), '', '', '', ''],
    'Codex: a copy\'s data folder is <plugin>-<marketplace> in its home; this copy, a marketplace name with a separator, another plugin and no home give none');
    const there = new Set([path.join('/b', `${CC}.json`)]);
    eq([readDirOf([], '/own', CC), readDirOf(['/a'], '/own', CC), readDirOf(['/a', '/b'], '/own', CC, (p) => there.has(p)), readDirOf(['/a', '/b'], '/own', CX, () => false),
      readDirOf(['relative', 7, null], '/own', CC)],
    ['/own', '/a', '/b', '/a', '/own'],
    'the folder a plan is read from: its own with no other copy, the other copy\'s, the first of two that has the plan or else the first, and its own when none given is usable');
  }

  const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false } });
  let claude = null, codex = null;
  try {
    const ws = tmp('ws');
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(ws) }];
    const home = tmp('home');
    const config = path.join(home, '.claude'), codexHome = path.join(home, '.codex');
    const claudeOwn = cw.planDir(config), claudeOther = cw.dataDirOf(CLAUDE_OTHER, config);
    const codexOwn = path.join(codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower'), codexOther = codexDataDirOf(CODEX_OTHER, codexHome);
    const ccFile = path.join(claudeOther, `${CC}.json`);

    /* What Claude Code and Codex hold: the other copy registered and loaded, its plans and the files its hooks keep
       beside them, and an older plan in this copy's own folder that does not count while the other copy keeps them. */
    fs.mkdirSync(path.join(config, 'plugins'), { recursive: true });
    fs.writeFileSync(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [CLAUDE_OTHER]: [] } }));
    const writePlan = (dir, id, body) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `${id}.json`), typeof body === 'string' ? body : JSON.stringify(body)); };
    const ccPlan = { title: 'Tidy the import script', nodes: [row('Collect the requirements', 'done'), row('Export', 'doing', { children: [row('Write the exporter', 'doing')] }),
      row('Which month', 'waiting', { waitingOn: 'user', question: 'This month or last month?', asked: new Date().toISOString() })] };
    writePlan(claudeOther, CC, ccPlan);
    fs.writeFileSync(path.join(claudeOther, 'config.json'), JSON.stringify({ enabled: true }));
    fs.mkdirSync(path.join(claudeOther, 'closed'), { recursive: true });
    fs.writeFileSync(path.join(claudeOther, 'closed', `${CC}.json`), JSON.stringify({ nodes: [] }));
    writePlan(codexOther, CX, { nodes: [row('Fix the login redirect', 'done'), row('Handle refunds', 'doing'), row('Skip negative amounts?', 'discussing', { waitingOn: 'user', question: 'Skip them?' })] });
    writePlan(claudeOwn, CC, { nodes: [row('An old plan of this copy', 'doing')] });
    const before = { claude: digestOf(claudeOther), codex: digestOf(codexOther) };

    /* The chat pages' two sources, registered with the core before the window's passes have looked. */
    const engines = { [CC]: 'claude', [CX]: 'codex' };
    const deleted = [];
    const rows = [{ id: CC, engine: 'claude', title: 'Tidy the import script', cwd: ws, createdAt: 1, lastActiveAt: 1000, status: 'idle' },
      { id: CX, engine: 'codex', title: 'Login redirect', cwd: ws, createdAt: 1, lastActiveAt: 1000, status: 'idle' }];
    const backend = { listSessions: async () => rows, engineOf: (id) => engines[id] || '', onDidChangeSessions: () => ({ dispose() {} }),
      renameSession: async () => {}, deleteSession: async (id) => { deleted.push(id); } };
    const manager = { has: () => false, snapshot: () => null, list: () => [], panelOf: () => null, send() {}, onDidChange: () => ({ dispose() {} }) };
    const listeners = new Set();
    const moved = () => { for (const fn of [...listeners]) fn(); };
    const deps = { vscode: b.vscode, backend, manager, home, env: {}, folders: () => [ws], log: () => {}, isChatTab: () => false, sessionOfUri: () => '',
      open: async () => true, create: async () => '',
      plansFrom: (e) => (e === 'claude' ? (claude ? claude.plansFrom() : []) : (codex ? codex.plansFrom() : [])),
      onDidChangePlansFrom: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; } };
    const made = AGENTS.map((a) => createEngineSource(a, deps));
    const [ccSource, cxSource] = made.map((m) => m.source);
    const regs = made.map((m) => b.api.registerSource(m.source));
    eq(regs.map((r) => r.accepted), [true, true], 'both sources register with the core');
    eq([ccSource.planPath(CC), ccSource.planReadDirs(), cxSource.planPath(CX)], [path.join(claudeOwn, `${CC}.json`), [], path.join(codexOwn, `${CX}.json`)],
      'before the passes have looked, each source reads its agent\'s own plan folder');
    const watched = () => b.control.state.watchers.filter((w) => !w.disposed).map((w) => w.pattern.base.fsPath);
    const fireIn = (dir, file) => { for (const w of b.control.state.watchers.filter((x) => !x.disposed && x.pattern.base.fsPath === dir)) w.fire('change', b.vscode.Uri.file(file)); };

    /* ── Claude Code: the window's pass ── */
    claude = createClaudeWorkPlan({ vscode: b.vscode, storage: tmp('cw-storage'), claude: '', env: { CLAUDE_CONFIG_DIR: config }, home: tmp('cw-home'),
      installed: () => true, find: async () => PY });
    claude.onDidChangePlansFrom(moved);
    await claude.sync();
    eq([claude.plansFrom(), cw.listed(config, cw.REF)], [[claudeOther], false],
      'Claude Code: while it loads another copy an installed extension keeps, this copy is not registered and the plans are read from that copy\'s folder');
    eq([ccSource.planPath(CC), ccSource.planReadDirs()], [ccFile, [claudeOther]], 'the Claude Code source points planPath() into that folder and names it for the core');
    check(watched().includes(claudeOther), 'the core watches that folder once the source says its plans moved', watched());
    check(b.control.state.said.some((m) => /Agent Tower shows the plans that plugin keeps, and leaves them to it/.test(m.message || '')),
      'and the notice says the plans shown are that plugin\'s', b.control.state.said.map((m) => m.message));

    /* ── Codex: the window's pass ── */
    const fake = codexEngine(codexHome);
    codex = createCodexWorkPlan({ vscode: b.vscode, storage: tmp('cx-storage'), open: fake.open, find: async () => PY, home: tmp('cx-home'), env: { CODEX_HOME: codexHome } });
    codex.onDidChangePlansFrom(moved);
    await codex.sync();
    await codex.whenIdle();
    const writes = () => fake.calls.filter((c) => /^(installPlugin|setPluginLoaded|pluginTokenMode|writePluginSettings|writePluginTimeZone)$/.test(c));
    eq([codex.plansFrom(), writes(), (codex.planNotice() || {}).title], [[codexOther], [], 'Another work plan plugin is loaded in Codex'],
      'Codex: while it loads the plugin from another marketplace, nothing is written, the row above the plan stays, and the plans are read from that copy\'s folder');
    check(/The plans shown are the ones that copy keeps/.test((codex.planNotice() || {}).detail || ''), 'and the row says the plans shown are that copy\'s', codex.planNotice());
    eq([cxSource.planPath(CX), cxSource.planReadDirs()], [path.join(codexOther, `${CX}.json`), [codexOther]], 'the Codex source points planPath() into that folder');
    check(watched().includes(codexOther), 'and the core watches it', watched());
    const cxStatus = await codex.statusLines({ planDir: codexOwn });
    check(cxStatus.includes(`Codex plans: ${codexOther}, read from the other copy`), 'Show Status names the folder the Codex plans are read from', cxStatus);

    /* ── what the core draws from there ── */
    await ccSource.listSessions({ folders: [ws] });
    await cxSource.listSessions({ folders: [ws] });
    const listed = [...(await ccSource.listConversations()), ...(await cxSource.listConversations())].map((c) => [c.sessionId, c.running]);
    eq(listed, [[CC, false], [CX, false]], 'the stopped conversations whose plans are in the other copy\'s folders are listed for the Conversations view');
    await wait(120);
    const cc = b.api.planSummary('claude-code', CC), cx = b.api.planSummary('codex', CX);
    eq([cc && cc.total, cc && cc.done, cc && cc.current && cc.current.number, cc && cc.questions, cx && cx.total, cx && cx.done, cx && cx.questions],
      [4, 1, '2.1', 1, 3, 1, 1], 'the plan bar\'s figures come from the other copy\'s plans, not from this copy\'s old one: rows, done, the current row and the questions');
    await b.control.state.handlers['agentTower.showWorkPlanOf']({ sourceId: 'claude-code', sessionId: CC });
    await wait(30);
    const view = b.control.state.views['agentTower.workPlan'];
    const labels = () => view.provider.getChildren().map((e) => String(view.provider.getTreeItem(e).label || ''));
    const drawn = labels();
    check(drawn.some((l) => /Export$/.test(l)) && drawn.some((l) => /Which month$/.test(l)) && !drawn.some((l) => /An old plan/.test(l)),
      'the Work plan view draws the other copy\'s plan of the Claude Code conversation', drawn);
    await b.control.state.handlers['agentTower.answerQuestionOf']({ sourceId: 'claude-code', sessionId: CC });
    const answer = b.control.state.webviews['agentTower.answer'];
    eq([answer.current && answer.current.question], ['This month or last month?'], 'and its question waiting for the user opens in the Answer view');

    /* Deleting the Codex conversation takes this copy's files of it, never the other copy's. */
    writePlan(codexOwn, CX, { nodes: [row('This copy\'s file of it', 'done')] });
    const del = await cxSource.runSessionAction('delete', [CX], {});
    eq([del.results[0].outcome, deleted, fs.existsSync(path.join(codexOwn, `${CX}.json`)), fs.existsSync(path.join(codexOther, `${CX}.json`))], ['done', [CX], false, true],
      'deleting a Codex conversation removes its plan in this copy\'s folder and leaves the one in the other copy\'s');

    /* ── nothing written in the other copies' folders ── */
    await claude.sync();
    await codex.sync();
    await codex.whenIdle();
    await ccSource.listSessions({ folders: [ws] });
    await ccSource.listConversations();
    b.api.planSummary('claude-code', CC);
    b.api.planSummary('codex', CX);
    eq([digestOf(claudeOther) === before.claude, digestOf(codexOther) === before.codex], [true, true],
      'the passes, the listing, the Work plan view, the Answer view, the summaries and a delete write nothing in the other copies\' folders: their digests are as before');

    /* ── a change the other copy's hooks make is seen through the watcher ── */
    const told = [];
    let heard = () => {};
    const telling = new Promise((r) => { heard = r; });
    const sub = b.api.onDidChangePlanSummary((e) => { told.push([e.sourceId, e.sessionId]); if (e.sourceId === 'claude-code' && e.sessionId === CC) heard(); });
    b.api.planSummary('claude-code', CC);
    ccPlan.nodes[1].state = 'done';
    ccPlan.nodes[1].children[0].state = 'done';
    writePlan(claudeOther, CC, ccPlan);
    fireIn(claudeOther, ccFile);
    /* The core gathers a plan folder's events for a moment before it reads the plans again and tells of a change, so
       the check waits for that telling; the bound only ends a run that hangs. */
    let bound = null;
    await Promise.race([telling, new Promise((r) => { bound = setTimeout(r, 30000); })]);
    clearTimeout(bound);
    const after = b.api.planSummary('claude-code', CC);
    eq([told.some((t) => t[0] === 'claude-code' && t[1] === CC), after && after.done, after && after.current], [true, 3, null],
      'a change to the plan in the other copy\'s folder fires onDidChangePlanSummary, and the figures follow it');
    sub.dispose();

    /* ── a plan this build cannot read ── */
    /* Written a minute ago: a file that has just been written and does not parse yet shows the last plan that did for
       a moment (src/views.js planOf), and these stay as they are. */
    let ago = 60;
    for (const [body, what] of [['{"nodes": [', 'cut short'], ['[1, 2, 3]', 'an array'], ['{"format": 1, "nodes": "rows"}', 'rows of the wrong type']]) {
      writePlan(claudeOther, CC, body);
      const then = (Date.now() / 1000) - (ago += 5);
      fs.utimesSync(ccFile, then, then);
      let threw = '';
      let s;
      try {
        fireIn(claudeOther, ccFile);
        await wait(80);
        s = b.api.planSummary('claude-code', CC);
        view.provider.refresh();
        labels();
      } catch (e) { threw = (e && e.message) || String(e); }
      eq([s === null, threw], [true, ''], `a plan in the other copy's folder that is ${what} gives no plan bar and throws nothing`);
    }
    writePlan(claudeOther, CC, { format: 7, nodes: [row('A row of a newer format', 'doing', { effort: 'large' }), row('A state this build does not know', 'reviewing')] });
    fireIn(claudeOther, ccFile);
    await wait(80);
    const newer = b.api.planSummary('claude-code', CC);
    view.provider.refresh();
    eq([newer && newer.total, newer && newer.current && newer.current.title, view.provider.getChildren().some((e) => e.kind === 'newer')], [1, 'A row of a newer format', true],
      'a plan of a newer format is drawn as far as this build reads it, with the row that says it is newer');

    /* ── once the other copy goes, the plans are this copy's again ── */
    fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { [CLAUDE_OTHER]: false } }));
    await claude.sync();
    fake.st.others = [];
    fs.writeFileSync(path.join(codexHome, 'config.toml'), '# changed\n');
    const at = new Date(Date.now() + 5000);
    fs.utimesSync(path.join(codexHome, 'config.toml'), at, at);
    await codex.sync();
    await codex.whenIdle();
    eq([claude.plansFrom(), codex.plansFrom(), ccSource.planPath(CC), cxSource.planPath(CX), ccSource.planReadDirs(), cxSource.planReadDirs()],
      [[], [], path.join(claudeOwn, `${CC}.json`), path.join(codexOwn, `${CX}.json`), [], []],
      'once Claude Code and Codex no longer load the other copy, each source reads its own folder again');
    check(!watched().includes(claudeOther) && !watched().includes(codexOther) && watched().includes(claudeOwn) && watched().includes(codexOwn),
      'and the core watches only the sources\' own folders', watched());
  } catch (e) {
    bad(`the other copy's plans: ${(e && e.stack) || e}`);
  } finally {
    if (claude) claude.dispose();
    if (codex) codex.dispose();
    b.close();
  }
};
