// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Archive Closed Rows (agentTower.archiveClosedRows in src/views.js, src/plan-archive.js): from the Work plan view's
 * title bar for the plan it shows, from a plan bar's menu for { sourceId, sessionId }, and from the Supervisor panel for
 * several conversations at once, each plan archived by its own agent's plan-row.js, for the four agents. One modal
 * dialog asks first, with how many rows go and where, and for several conversations each one's count; Cancel writes
 * nothing and says nothing, and with nothing to move there is no dialog. The rows stay in the Work plan view; a plan
 * another copy of the plugin keeps, a source with no plugin here and Restricted Mode archive nothing; the title bar's
 * button is enabled only while the plan shown has rows to move.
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
  /* The confirmation: each modal dialog shown, and what the user picks in it ('Archive', or undefined for Cancel).
     Notifications go on to the stand-in. */
  const asked = [];
  let pick = 'Archive';
  const notify = b.vscode.window.showWarningMessage;
  b.vscode.window.showWarningMessage = (message, ...rest) => {
    const o = rest.find((x) => x && typeof x === 'object' && x.modal === true);
    if (!o) return notify(message, ...rest);
    asked.push({ message, detail: o.detail, buttons: rest.filter((x) => typeof x === 'string') });
    return Promise.resolve(pick);
  };
  const dialogs = () => asked.splice(0);
  const STILL = 'The Work plan view still shows them in their places, and no row number changes.';
  const bytes = (f) => [fs.readFileSync(f, 'utf8'), fs.statSync(f).mtimeMs, fs.existsSync(closedOf(f))];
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
  const untouched = bytes(files['claude-code']);
  pick = undefined;
  await run();
  await wait(80);
  const cancelled = dialogs();
  eq(cancelled.map((d) => [d.message, d.buttons]), [[`Archive 3 closed rows of "${TITLES['claude-code']}"?`, ['Archive']]],
    'before anything moves, one modal dialog asks, with how many rows of which conversation');
  eq(cancelled[0] && cancelled[0].detail, `They move out of the plan file into ${path.join('closed', path.basename(files['claude-code']))}, the archive beside it.\n${STILL}`,
    'and says where they go, and that the Work plan view still shows them');
  eq([bytes(files['claude-code']), said(), b.control.state.context[KEY]], [untouched, [], true],
    'Cancel writes nothing and says nothing, and the button stays as it was');
  pick = 'Archive';
  await run();
  await wait(80);
  eq([dialogs().length, placeholders(files['claude-code']), archivedRows(files['claude-code']), said()],
    [1, MOVED, ['1', '2.2'], [`Moved 3 closed rows of "${TITLES['claude-code']}" out of its plan into the archive beside it. The Work plan view still lists them.`]],
    'with nothing given and Archive chosen, it archives the plan the view shows and says how many rows it moved');
  eq([labels(), b.control.state.context[KEY]], [shownBefore, false],
    'the view lists the same rows after the move, and the button is greyed out with nothing left to move');
  await run();
  eq([dialogs().length, said()], [0, [`"${TITLES['claude-code']}" has no closed rows to archive: a closed row stays in the plan while a row under it is open.`]],
    'run again, it asks nothing and says there is nothing to move');

  /* ── A plan bar's menu ── */
  await run({ sourceId: 'codex', sessionId: IDS.codex });
  eq([dialogs().map((d) => d.message), placeholders(files.codex), archivedRows(files.codex), said()],
    [[`Archive 3 closed rows of "${TITLES.codex}"?`], MOVED, ['1', '2.2'], [`Moved 3 closed rows of "${TITLES.codex}" out of its plan into the archive beside it. The Work plan view still lists them.`]],
    'a plan bar\'s menu names the conversation, whatever the view shows, and the dialog asks about that one');

  /* ── The Supervisor panel: several at once ── */
  const before = [fs.readFileSync(files.other, 'utf8'), fs.readFileSync(files.third, 'utf8')];
  const several = { conversations: [{ sourceId: 'opencode', sessionId: IDS.opencode }, { sourceId: 'antigravity', sessionId: IDS.antigravity },
    { sourceId: 'claude-code', sessionId: IDS['claude-code'] }, { sourceId: 'claude-code', sessionId: ELSEWHERE },
    { sourceId: 'third-party', sessionId: THIRD }, { sourceId: 'opencode', sessionId: IDS.opencode }] };
  const kept = [bytes(files.opencode), bytes(files.antigravity)];
  pick = undefined;
  await run(several);
  const once = dialogs();
  eq(once.map((d) => [d.message, d.detail]), [['Archive 6 closed rows of 2 conversations?', `"${TITLES.opencode}": 3 closed rows\n"${TITLES.antigravity}": 3 closed rows\n\n`
    + `Each plan's rows move out of its plan file into the file of the same name in the closed folder beside it.\n${STILL}`]],
  'for several conversations one dialog asks, listing each one with rows to move and its count, and where they go');
  eq([bytes(files.opencode), bytes(files.antigravity), said()], [...kept, []], 'Cancel there writes none of the plans and says nothing');
  pick = 'Archive';
  await run(several);
  eq(dialogs().length, 1, 'Archive chosen, the plans are archived after that one dialog');
  eq([placeholders(files.opencode), archivedRows(files.opencode), placeholders(files.antigravity), archivedRows(files.antigravity)],
    [MOVED, ['1', '2.2'], MOVED, ['1', '2.2']], 'the OpenCode and Antigravity plans are archived by their own agents\' commands');
  eq([fs.readFileSync(files.other, 'utf8'), fs.readFileSync(files.third, 'utf8'), fs.existsSync(closedOf(files.other)), fs.existsSync(closedOf(files.third))],
    [...before, false, false], 'a plan another copy of the plugin keeps, and one of a source with no plugin here, are left as they are');
  eq(said(), ['Moved 6 closed rows of 2 conversations out of their plans into the archives beside them. The Work plan view still lists them. '
    + 'Not archived: "Kept elsewhere" (another copy of the work plan plugin keeps its plan, and Agent Tower changes none of that copy\'s plans); '
    + '"Third agent" (Agent Tower has no work plan plugin for its agent).'],
  'one notification says what came of them all, each conversation once');
  await run({ conversations: [{ sourceId: 'codex', sessionId: IDS.codex }, { sourceId: 'claude-code', sessionId: IDS['claude-code'] }] });
  eq([dialogs().length, said()], [0, ['None of the 2 conversations had closed rows to archive.']], 'with nothing to move in any, it asks nothing and says so');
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
