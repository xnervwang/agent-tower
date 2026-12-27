// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Archive Closed Rows (agentTower.archiveClosedRows in src/views.js, src/plan-archive.js): from the Work plan view's
 * title bar for the plan it shows, from a plan bar's menu for { sourceId, sessionId }, and from the Supervisor panel for
 * several conversations at once, each plan archived by its own agent's plan-row.js, for the four agents. The rows stay
 * in the Work plan view; a plan another copy of the plugin keeps, a source with no plugin here and Restricted Mode
 * archive nothing; the title bar's button is enabled only while the plan shown has rows to move.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const KEY = 'agentTower.workPlanCanArchive';
const IDS = { 'claude-code': 'aaaaaaaa-0000-4000-8000-0000000000c1', codex: 'aaaaaaaa-0000-4000-8000-0000000000c2',
  opencode: 'ses_0123456789abcdefArchiveCmd', antigravity: 'aaaaaaaa-0000-4000-8000-0000000000c4' };
const TITLES = { 'claude-code': 'Port the parser', codex: 'Fix the importer', opencode: 'Tidy the docs', antigravity: 'Draw the chart' };
/* A Claude Code conversation whose plan another copy of the plugin keeps, and one of a source with no plugin here. */
const ELSEWHERE = 'aaaaaaaa-0000-4000-8000-0000000000e1';
const THIRD = 'aaaaaaaa-0000-4000-8000-0000000000f1';

module.exports = async ({ eq, tmp, wait, root }) => {
  const at = new Date(Date.now() - 60000).toISOString();
  const doc = () => ({ nodes: [
    { title: 'Done a minute ago', state: 'done', closed: at, children: [{ title: 'Its child', state: 'dropped', closed: at }] },
    { title: 'Open parent', state: 'doing', children: [{ title: 'Open child', state: 'todo' }, { title: 'Closed child', state: 'done', closed: at }] },
    { title: 'Last', state: 'todo' }] });
  const viewOptions = { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, debounceMs: 20 };
  const ws = tmp('archive-ws');
  const dirs = {}, files = {};
  const start = (trusted) => {
    const b = boot(root, tmp, { trusted, viewOptions, config: { 'agentTower.notifications.enabled': false } });
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(ws) }];
    for (const id of Object.keys(IDS)) {
      const dir = dirs[id] = tmp(`archive-plans-${id}`);
      files[id] = path.join(dir, IDS[id] + '.json');
      fs.writeFileSync(files[id], JSON.stringify(doc(), null, 2));
      fs.rmSync(path.join(dir, 'closed'), { recursive: true, force: true });
      const extra = id === 'claude-code' ? [{ sessionId: ELSEWHERE, title: 'Kept elsewhere', cwd: ws, state: 'idle', running: true }] : [];
      b.api.registerSource({ protocol: 1, id, label: id, planDir: () => dir,
        planPath: (s) => (s === ELSEWHERE ? path.join(dirs.other, s + '.json') : path.join(dir, s + '.json')),
        listConversations: async () => [{ sessionId: IDS[id], title: TITLES[id], cwd: ws, state: 'idle', running: true }].concat(extra) });
    }
    dirs.other = dirs.other || tmp('archive-plans-other-copy');
    files.other = path.join(dirs.other, ELSEWHERE + '.json');
    fs.writeFileSync(files.other, JSON.stringify(doc(), null, 2));
    dirs.third = dirs.third || tmp('archive-plans-third');
    files.third = path.join(dirs.third, THIRD + '.json');
    fs.writeFileSync(files.third, JSON.stringify(doc(), null, 2));
    b.api.registerSource({ protocol: 1, id: 'third-party', label: 'Third', planDir: () => dirs.third, planPath: (s) => path.join(dirs.third, s + '.json'),
      listConversations: async () => [{ sessionId: THIRD, title: 'Third agent', cwd: ws, state: 'idle', running: true }] });
    return b;
  };
  const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const closedOf = (f) => path.join(path.dirname(f), 'closed', path.basename(f));
  const archivedRows = (f) => { try { return read(closedOf(f)).nodes.map((n) => n.row); } catch (_) { return null; } };
  const placeholders = (f) => { const n = read(f).nodes; return [n[0].archived === true, n[1].archived === true, n[1].children[1].archived === true, n[2].archived === true]; };
  const MOVED = [true, false, true, false];

  const b = start(true);
  await wait(150);
  const run = (arg) => b.control.state.handlers['agentTower.archiveClosedRows'](arg);
  const said = () => { const m = b.control.state.said.map((x) => x.message); b.control.state.said.length = 0; return m; };
  const view = b.control.state.views['agentTower.workPlan'];
  const labels = () => {
    const out = [];
    const walk = (els) => { for (const e of els) { out.push(view.provider.getTreeItem(e).label); walk(view.provider.getChildren(e)); } };
    walk(view.provider.getChildren());
    return out.sort();
  };

  /* ── The Work plan view's title bar ── */
  await b.control.state.handlers['agentTower.showWorkPlanOf']({ sourceId: 'claude-code', sessionId: IDS['claude-code'] });
  await wait(60);
  const shownBefore = labels();
  eq(b.control.state.context[KEY], true, 'the title bar\'s Archive Closed Rows is enabled while the plan shown has closed rows to move');
  said();
  await run();
  await wait(80);
  eq([placeholders(files['claude-code']), archivedRows(files['claude-code']), said()],
    [MOVED, ['1', '2.2'], [`Moved 3 closed rows of "${TITLES['claude-code']}" out of its plan into the archive beside it. The Work plan view still lists them.`]],
    'with nothing given it archives the plan the view shows and says how many rows it moved');
  eq([labels(), b.control.state.context[KEY]], [shownBefore, false],
    'the view lists the same rows after the move, and the button is greyed out with nothing left to move');
  await run();
  eq(said(), [`"${TITLES['claude-code']}" has no closed rows to archive: a closed row stays in the plan while a row under it is open.`],
    'run again, it says there is nothing to move');

  /* ── A plan bar's menu ── */
  await run({ sourceId: 'codex', sessionId: IDS.codex });
  eq([placeholders(files.codex), archivedRows(files.codex), said()],
    [MOVED, ['1', '2.2'], [`Moved 3 closed rows of "${TITLES.codex}" out of its plan into the archive beside it. The Work plan view still lists them.`]],
    'a plan bar\'s menu names the conversation, whatever the view shows');

  /* ── The Supervisor panel: several at once ── */
  const before = [fs.readFileSync(files.other, 'utf8'), fs.readFileSync(files.third, 'utf8')];
  await run({ conversations: [{ sourceId: 'opencode', sessionId: IDS.opencode }, { sourceId: 'antigravity', sessionId: IDS.antigravity },
    { sourceId: 'claude-code', sessionId: IDS['claude-code'] }, { sourceId: 'claude-code', sessionId: ELSEWHERE },
    { sourceId: 'third-party', sessionId: THIRD }, { sourceId: 'opencode', sessionId: IDS.opencode }] });
  eq([placeholders(files.opencode), archivedRows(files.opencode), placeholders(files.antigravity), archivedRows(files.antigravity)],
    [MOVED, ['1', '2.2'], MOVED, ['1', '2.2']], 'the OpenCode and Antigravity plans are archived by their own agents\' commands');
  eq([fs.readFileSync(files.other, 'utf8'), fs.readFileSync(files.third, 'utf8'), fs.existsSync(closedOf(files.other)), fs.existsSync(closedOf(files.third))],
    [...before, false, false], 'a plan another copy of the plugin keeps, and one of a source with no plugin here, are left as they are');
  eq(said(), ['Moved 6 closed rows of 2 conversations out of their plans into the archives beside them. The Work plan view still lists them. '
    + 'Not archived: "Kept elsewhere" (another copy of the work plan plugin keeps its plan, and Agent Tower changes none of that copy\'s plans); '
    + '"Third agent" (Agent Tower has no work plan plugin for its agent).'],
  'one notification says what came of them all, each conversation once');
  await run({ conversations: [{ sourceId: 'codex', sessionId: IDS.codex }, { sourceId: 'claude-code', sessionId: IDS['claude-code'] }] });
  eq(said(), ['None of the 2 conversations had closed rows to archive.'], 'with nothing to move in any, it says so');
  b.close();

  /* ── Restricted Mode ── */
  const r = start(false);
  await wait(150);
  const text = fs.readFileSync(files.codex, 'utf8');
  await r.control.state.handlers['agentTower.archiveClosedRows']({ sourceId: 'codex', sessionId: IDS.codex });
  eq([fs.readFileSync(files.codex, 'utf8') === text, archivedRows(files.codex), r.control.state.said.map((x) => x.message)],
    [true, null, ['Closed rows are archived only in a trusted workspace.']], 'in Restricted Mode nothing is archived');
  r.close();
};
