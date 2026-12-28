// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The README's and the handbook's pictures of what the three kinds of conversation share: the Conversations list, the
 * chat page, the work plan, the Conversations panel and the rest. Each is a shot of test/vscode/readme-shots.js, whose
 * header says what a shot is and what the context `t` gives.
 *
 * prepare() leaves on the machine what OpenCode Agent Plus kept for the pack's OpenCode conversations, their work plans
 * and the model list among them, its models the stand-ins of demo-opencode.js standIns() (demo.opencodeModels), and a
 * stand-in of that extension, an empty one with its id: Agent Tower copies the data over when it
 * first starts and asks whether to uninstall the extension (migrate-notice), and the copied plans are those the
 * OpenCode pages show.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const EDITOR = '#workbench\\.parts\\.editor';
/* The Agent Tower Chat view, in the secondary side bar or, where VS Code has none, in a bar of its own
   (chat/src/host/chat-sidebar.js VIEWS). */
const SIDEBAR_VIEWS = ['agentTower.chat.sidebarSecondary', 'agentTower.chat.sidebar'];
/* What the second OpenCode conversation tells the first through Agent Tower. */
const MESSAGE = 'The importer keeps its category keywords in expenses/rules.json; read them from there if the --category filter needs the list.';

/* The side bar down to `bottom`, so that a short list leaves no empty half below. */
async function sidebarDown(t, bottom) {
  const sb = await t.sidebar();
  return sb && bottom ? { ...sb, height: Math.min(sb.height, Math.max(200, bottom - sb.y + 24)) } : sb;
}
/* The bottom of the last thing the Conversations list draws, in the window's pixels. */
async function listBottom(sl) {
  const el = await sl.frameElement().catch(() => null);
  const fb = el && await el.boundingBox().catch(() => null);
  if (!fb) return null;
  const b = await sl.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.sl-row, .sl-head, .sl-hover, .sl-ctx, .sl-ctx-item, .sl-new, .sl-search, .sl-section')]
    .filter((e) => e.offsetWidth && !e.closest('.sl-hidden')).map((e) => e.getBoundingClientRect().bottom)));
  return fb.y + b;
}
const listArea = async (t) => sidebarDown(t, await listBottom(await t.list()));
const treeBottom = (t) => t.page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('#workbench\\.parts\\.sidebar .monaco-list-row')]
  .filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect().bottom)));
/* The box of the first element `selector` finds in the window itself. */
const winBox = (t, selector) => t.page.evaluate((s) => {
  const e = [...document.querySelectorAll(s)].find((x) => x.offsetWidth);
  if (!e) return null;
  const b = e.getBoundingClientRect();
  return { x: b.left, y: b.top, width: b.width, height: b.height };
}, selector);
/* A status bar entry and the hover it opens. */
async function statusHover(t, id) {
  const item = t.page.locator(`.statusbar-item[id="xnervwang.agent-tower.${id}"]`).first();
  if (!await item.count()) { t.log(`no ${id} entry in the status bar`); return null; }
  await item.hover();
  const hover = await t.until(() => winBox(t, '.monaco-hover'), 5000, 200);
  return t.around(t.union(hover, await item.boundingBox()), 10);
}
/* The list's row of conversation `id`. */
const rowOf = (sl, id) => sl.locator(`.sl-row[data-key*="${id}"]`).first();
/* Opens a menu of the list's page with `open` and waits for it; once more when the first try showed none. */
async function listMenu(t, sl, open) {
  for (let i = 0; i < 2; i++) {
    await open();
    if (await t.until(() => sl.evaluate(() => { const m = document.querySelector('.sl-ctx'); return !!m && !!m.offsetHeight; }), 4000, 200)) return true;
    await t.page.keyboard.press('Escape');
    await t.sleep(400);
  }
  t.log('the list opened no menu');
  return false;
}
/*
 * The OpenCode conversations' plans, put where Agent Tower's chat keeps them when they are not there yet. The copy
 * Agent Tower makes of OpenCode Agent Plus's data when it first starts skips a conversation's plan once the window has
 * written a file of its own beside it, which listing the conversations does at once.
 */
function openCodePlans(t) {
  const from = path.join(t.demo.home, '.opencode-agent-plus', 'plans');
  const to = path.join(t.demo.home, '.agent-tower-chat', 'plans');
  for (const id of t.demo.opencode) {
    const src = path.join(from, `${id}.json`), dst = path.join(to, `${id}.json`);
    if (fs.existsSync(src) && !fs.existsSync(dst)) { fs.mkdirSync(to, { recursive: true }); fs.copyFileSync(src, dst); t.log(`put the plan of ${id} in place`); }
  }
}
/* The n-th OpenCode conversation opened in a chat tab, with its plan. */
async function openCode(t, n = 0) {
  openCodePlans(t);
  return t.open('opencode', n);
}
/* Scrolls the open "/" list of the chat page in frame `f` past its first section: the line at the top of the second
   goes just out of view. False when the list has no second section. */
const pastFirstSection = (f) => f.evaluate(() => {
  const m = document.getElementById('menu');
  const second = m && m.querySelector('.model-group-label.panel-section.after');
  if (!second) return false;
  const line = parseFloat(getComputedStyle(second).borderTopWidth) || 0;
  m.scrollTop += second.getBoundingClientRect().top + line - (m.getBoundingClientRect().top + m.clientTop);
  return true;
});
/* How far t.unpin may take a chat page's log in the pictures of a page at its end whose last reply leaves little room
   under it: 40 px past its end, or 30 px into the fade over the message box, which then covers only the buttons under
   that reply. */
const LOOSE = { past: 40, into: 30 };
/* Waits until the frame `f` of a chat page shows no turn at work. */
const idle = (t, f) => t.until(() => f.evaluate(() => { const s = document.getElementById('stop'); return !s || s.hidden; }), 30000);

/*
 * The walkthrough's pictures (images/walkthrough/, package.json walkthroughs), each 750 by 492 CSS pixels, 1500 by 984
 * at the shots' pixel density, as Claude Code's walkthrough pictures are 1500 by 985.
 */
const WALK = { width: 750, height: 492 };
/* The demo project's file that the walkthrough's pictures show. */
const WALK_FILE = ['expenses', 'report.py'];
/* The file in an editor of its own, the active one, and that editor's group. */
const showFile = (t, beside) => t.call(`const doc = await vscode.workspace.openTextDocument(arg.file);
  await vscode.window.showTextDocument(doc, { preview: false, viewColumn: arg.beside ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active });
  return true;`, { file: path.join(t.demo.folder, ...WALK_FILE), beside: !!beside });
/* A ring around the editor title bar's button whose label begins with `label`, and under it a box with `text` hanging
   from a line, as Claude Code's walkthrough pictures point at its buttons. Drawn over the window, gone with unmark(). */
const mark = (t, label, text) => t.page.evaluate(({ label, text }) => {
  const b = [...document.querySelectorAll('.editor-group-container.active .editor-actions .action-label')]
    .find((e) => (e.getAttribute('aria-label') || e.title || '').startsWith(label) && e.offsetWidth);
  if (!b) return false;
  const r = b.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.id = 'shots-walkthrough-mark';
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:100000;';
  const add = (css, words) => { const e = document.createElement('div'); e.style.cssText = `position:fixed;${css}`; if (words) e.textContent = words; layer.append(e); return e; };
  const pad = 4, cx = Math.round(r.left + r.width / 2), top = r.bottom + pad;
  add(`left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + 2 * pad - 4}px;height:${r.height + 2 * pad - 4}px;border:2px dashed #3794ff;border-radius:5px;`);
  add(`left:${cx - 1}px;top:${top}px;width:3px;height:70px;background:#0078d4;`);
  const box = add('background:#0078d4;color:#fff;font:600 21px system-ui,sans-serif;padding:12px 18px;white-space:nowrap;', text);
  document.body.append(layer);
  const w = box.getBoundingClientRect().width;
  box.style.left = `${cx + 2 - w}px`;
  box.style.top = `${top + 70}px`;
  return true;
}, { label, text });
const unmark = (t) => t.page.evaluate(() => { const e = document.getElementById('shots-walkthrough-mark'); if (e) e.remove(); });
/* The box of the visible editor group whose tabs do (`has`) or do not hold a tab whose label begins with `label`. */
const groupBox = (t, label, has) => t.page.evaluate(({ label, has }) => {
  const g = [...document.querySelectorAll('.part.editor .editor-group-container')].filter((e) => e.offsetWidth)
    .find((e) => [...e.querySelectorAll('.tab')].some((x) => (x.getAttribute('aria-label') || '').startsWith(label)) === has);
  if (!g) return null;
  const b = g.getBoundingClientRect();
  return { x: b.left, y: b.top, width: b.width, height: b.height };
}, { label, has });
/* The window back as every picture starts from: no editor, one group, the side bar 460 px wide with the list. */
async function walkBack(t) {
  await unmark(t).catch(() => {});
  await t.exec('workbench.action.closeAllEditors').catch(() => {});
  await t.exec('workbench.action.editorLayoutSingle').catch(() => {});
  await t.list();
  await t.sideTo(460);
  await t.sleep(800);
}

/*
 * The batch of conversations the README's first picture shows a supervisor looking after, besides the pack's own:
 * made-up ones that another VS Code window on the machine shows, written as that window's attention file
 * (src/attention.js), as a window tells the others what its conversations are doing; the Supervisor panel lists every
 * conversation such a file names as shown. Each is [agent, title, activity, unseen, minutes since it was last active].
 * No source lists them, so the Conversations side bar does not have them, and the picture leaves the side bar out.
 */
const BATCH = [
  ['claude', 'Add a --columns option to export', 'working', false, 0],
  ['claude', 'Fix rounding in the monthly totals', 'working', false, 1],
  ['claude', 'Speed up report on large files', 'waiting', false, 3],
  ['claude', 'Write tests for budgets.py', 'stopped', true, 6],
  ['codex', 'Move the store to SQLite', 'working', false, 0],
  ['codex', 'Add a --since filter to report', 'working', false, 2],
  ['codex', 'Package the CLI for pipx', 'background', false, 4],
  ['codex', "Review the importer's error messages", 'stopped', false, 18],
  ['opencode', 'Document the rules.json format', 'working', false, 1],
  ['opencode', 'Check the sample data for duplicates', 'waiting', false, 5],
  ['opencode', 'Clean up the CLI help text', 'stopped', true, 9],
];
/* The attention file of that window: named as src/attention.js names a window's (WINDOW). */
const BATCH_FILE = 'shots-0b5e7a11.json';
const BATCH_LABEL = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
/* The state an older window would write beside each activity (src/sources.js STATES). */
const BATCH_STATE = { working: 'working', background: 'working', waiting: 'prompt', stopped: 'idle' };
/* A made-up conversation's id, from its title: a UUID for Claude Code and Codex, ses_... for OpenCode. */
function batchId(kind, title) {
  const h = crypto.createHash('sha1').update(`agent-tower-shots:${kind}:${title}`).digest('hex');
  return kind === 'opencode' ? `ses_${h.slice(0, 26)}` : `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const attentionDir = (t) => path.join(t.demo.home, '.agent-work-plan', 'attention');
/* The source id the window's OpenCode pages registered, as its own attention file has it for the pack's conversations. */
function openCodeSource(t) {
  try {
    for (const n of fs.readdirSync(attentionDir(t))) {
      if (n === BATCH_FILE) continue;
      const d = JSON.parse(fs.readFileSync(path.join(attentionDir(t), n), 'utf8'));
      const it = (d.items || []).find((x) => x && t.demo.opencode.includes(x.sessionId));
      if (it) return it.sourceId;
    }
  } catch (_) { /* none written yet */ }
  return 'opencode';
}
/* Writes the batch's attention file as a live window does, `at` now (a file a minute old is a window gone), each
   conversation noted as told to the user, so that no window announces its wait; with `on` false, removes it. */
function writeBatch(t, on) {
  const file = path.join(attentionDir(t), BATCH_FILE);
  if (!on) { fs.rmSync(file, { force: true }); return; }
  const now = Date.now();
  const source = { claude: 'claude-code', codex: 'codex', opencode: t.batchOpenCode || 'opencode' };
  const items = BATCH.map(([kind, title, activity, unseen, ago]) => {
    const at = now - ago * 60000 - (ago ? 20000 : 0);
    return { sourceId: source[kind], source: BATCH_LABEL[kind], sessionId: batchId(kind, title), state: unseen ? 'unread' : BATCH_STATE[activity], activity, unseen,
      steward: false, lastActiveAt: at, lastUserAt: at - 90000, title, cwd: t.demo.folder, waitingFor: null, here: true };
  });
  fs.mkdirSync(attentionDir(t), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ format: 1, at: now, items, front: [], settled: items.map((i) => [i.sourceId, i.sessionId, now]),
    project: path.basename(t.demo.folder), needs: [], quiet: [] }));
}
const BOXES = 'input[type="checkbox"][data-key]';

/* The Agent Files view's section (src/agent-files-view.js) in the Agent Tower side bar, by its header, and the Work
   plan's above it. */
const AGENT_FILES = '[id="workbench.view.extension.agentTower"] .pane:has(> .pane-header[aria-label^="Agent Files"])';
const WORK_PLAN = '[id="workbench.view.extension.agentTower"] .pane:has(> .pane-header[aria-label^="Work plan"])';
const skillText = (name, description) => `---\nname: ${name}\ndescription: ${description}\n---\n\n${description}.\n`;
/*
 * Writes what the agent-files picture lists, as test/vscode/chat/lib/agent-files.js makes its home: skills and rules
 * of Claude Code, Codex and the agents that share ~/.agents in the demo HOME, a skill and an AGENTS.md in the
 * workspace, and two Claude Code plugins of directory marketplaces, registered as Claude Code registers them beside the
 * work plan plugin seed() lists: release-notes and Agent Tower's work plan plugin. Returns a function that takes it all
 * away again and puts installed_plugins.json and known_marketplaces.json back.
 */
function agentFiles(t) {
  const { home, folder } = t.demo;
  const made = [];
  const put = (file, text) => {
    let top = file;
    while (!fs.existsSync(path.dirname(top))) top = path.dirname(top);
    if (!fs.existsSync(top)) made.push(top);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  put(path.join(home, '.claude', 'skills', 'summarize-changes', 'SKILL.md'), skillText('summarize-changes', 'Summarizes the day\'s commits for a standup note'));
  put(path.join(home, '.claude', 'CLAUDE.md'), '# Personal notes\n\nKeep replies short.\n');
  put(path.join(home, '.claude', 'rules', 'commit-messages.md'), '# Commit messages\n\nOne line in the imperative mood.\n');
  put(path.join(home, '.agents', 'skills', 'write-tests', 'SKILL.md'), skillText('write-tests', 'Writes pytest cases for a function'));
  put(path.join(home, '.codex', 'AGENTS.md'), '# Codex\n\nRun the tests before you finish.\n');
  put(path.join(folder, '.claude', 'skills', 'import-statement', 'SKILL.md'), skillText('import-statement', 'Imports a bank statement CSV into the ledger'));
  put(path.join(folder, 'AGENTS.md'), '# expense-tracker\n\nRun `pytest` from the project folder.\n');
  const market = path.join(home, 'markets', 'team-tools');
  put(path.join(market, '.claude-plugin', 'marketplace.json'), JSON.stringify({ name: 'team-tools', owner: { name: 'team' },
    plugins: [{ name: 'release-notes', source: './release-notes', version: '1.0.0' }] }));
  put(path.join(market, 'release-notes', '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'release-notes', version: '1.0.0' }));
  put(path.join(market, 'release-notes', 'skills', 'draft-release-notes', 'SKILL.md'), skillText('draft-release-notes', 'Drafts release notes from the merged changes'));
  /* Agent Tower's work plan plugin for Claude Code, with its own skills, as a machine where Agent Tower installed it
     lists it. seed() names it in installed_plugins.json with no files behind it, so the view would show only the copy
     for Antigravity. Its marketplace has a name and a folder of its own, as in test/vscode/chat/lib/agent-files.js:
     Agent Tower stages its own copy in ~/.agent-tower/marketplace/claude as the window starts. */
  const workMarket = path.join(home, 'markets', 'at-market');
  put(path.join(workMarket, '.claude-plugin', 'marketplace.json'), JSON.stringify({ name: 'at-market', owner: { name: 'at' },
    plugins: [{ name: 'agent-work-plan', source: './agent-work-plan', version: '1.0.0' }] }));
  put(path.join(workMarket, 'agent-work-plan', '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'agent-work-plan', version: '1.0.0' }));
  const workSkills = path.join(__dirname, '..', '..', '..', 'shared', 'plugin', 'skills');
  for (const name of fs.readdirSync(workSkills)) {
    const skill = path.join(workSkills, name, 'SKILL.md');
    if (fs.existsSync(skill)) put(path.join(workMarket, 'agent-work-plan', 'skills', name, 'SKILL.md'), fs.readFileSync(skill, 'utf8'));
  }
  const plugins = path.join(home, '.claude', 'plugins');
  const installed = path.join(plugins, 'installed_plugins.json');
  const marketsFile = path.join(plugins, 'known_marketplaces.json');
  const before = fs.existsSync(installed) ? fs.readFileSync(installed, 'utf8') : null;
  const marketsBefore = fs.existsSync(marketsFile) ? fs.readFileSync(marketsFile, 'utf8') : null;
  const list = before ? JSON.parse(before) : { version: 2, plugins: {} };
  list.plugins['release-notes@team-tools'] = [{ scope: 'user', installPath: path.join(plugins, 'cache', 'team-tools', 'release-notes', '1.0.0'), version: '1.0.0' }];
  list.plugins['agent-work-plan@at-market'] = [{ scope: 'user', installPath: path.join(plugins, 'cache', 'at-market', 'agent-work-plan', '1.0.0'), version: '1.0.0' }];
  fs.mkdirSync(plugins, { recursive: true });
  fs.writeFileSync(installed, JSON.stringify(list, null, 2));
  fs.writeFileSync(marketsFile, JSON.stringify({ ...(marketsBefore ? JSON.parse(marketsBefore) : {}),
    'team-tools': { source: { source: 'directory', path: market }, installLocation: market },
    'at-market': { source: { source: 'directory', path: workMarket }, installLocation: workMarket } }, null, 2));
  return () => {
    for (const p of made.reverse()) fs.rmSync(p, { recursive: true, force: true });
    if (before === null) fs.rmSync(installed, { force: true }); else fs.writeFileSync(installed, before);
    if (marketsBefore === null) fs.rmSync(marketsFile, { force: true }); else fs.writeFileSync(marketsFile, marketsBefore);
  };
}
/* The Agent Files view's rows as drawn: title, level and whether they are open. */
const filesRows = (t) => t.page.evaluate((box) => [...document.querySelectorAll(`${box} .monaco-list-row`)].map((r) => ({
  title: ((r.querySelector('.label-name') || {}).textContent || '').trim(), level: Number(r.getAttribute('aria-level')), expanded: r.getAttribute('aria-expanded') }))
  .filter((r) => r.title), AGENT_FILES).catch(() => []);
/* Opens the Agent Files row `title` (at `level`, when given) when it is closed, clicking again while it stays closed: a
   click that lands as the view draws itself again goes to a row that is no longer there. */
async function expandRow(t, title, level) {
  const find = async () => (await filesRows(t)).findIndex((r) => r.title === title && (!level || r.level === level));
  for (let i = 0; i < 3; i++) {
    const at = await t.until(async () => { const n = await find(); return n >= 0 ? n + 1 : null; }, 8000, 250);
    if (!at) { t.log(`agent-files: no row ${title}`); return; }
    if ((await filesRows(t))[at - 1].expanded !== 'false') return;
    await t.page.locator(`${AGENT_FILES} .monaco-list-row`).nth(at - 1).click().catch(() => {});
    if (await t.until(async () => { const n = await find(); return n >= 0 && (await filesRows(t))[n].expanded === 'true' ? true : null; }, 3000, 200)) return;
  }
}

const shots = [
  {
    /* The notice Agent Tower gives once it has copied the old extensions' data, at the window's first start. */
    name: 'migrate-notice',
    notices: true,
    async arrange(t) {
      const toast = await t.until(() => winBox(t, '.notifications-toasts .notification-toast'), 90000, 500);
      if (!toast) t.log('migrate-notice: no notice came in 90 s');
      await t.sleep(800);
    },
    restore: async (t) => openCodePlans(t),
    async area(t) {
      const toast = await winBox(t, '.notifications-toasts .notification-toast');
      return toast ? t.around(toast, 12) : null;
    },
  },
  {
    /* The README's first picture: a supervisor looking after a batch of conversations. The demo Claude Code
       conversation, in front, manages the made-up batch (BATCH), some of it working and some waiting for you; the
       Supervisor panel under its page lists them all, as tall as its list. The side bar is closed, as no source lists
       the batch. Taken before the other pictures change the pack's conversations (a question left open, a turn left
       running), and put back so that the pictures after it start as from the one this used to be: the Claude Code
       conversation open in a tab, its newest question opened in the Answer view once, no supervisor. */
    name: 'overview',
    async arrange(t) {
      await t.exec('workbench.action.closeSidebar').catch(() => {});
      await t.open('claude');
      t.batchOpenCode = openCodeSource(t);
      writeBatch(t, true);
      t.batchBeat = setInterval(() => { try { writeBatch(t, true); } catch (_) { /* the next beat */ } }, 15000);
      await t.exec('agentTower.supervisor.focus');
      await t.sleep(2500);
      const f = await t.frame(`document.querySelectorAll('${BOXES}').length >= ${BATCH.length}`, 30000);
      if (!f) { t.log('overview: the Supervisor panel does not list the batch'); return; }
      const boxes = f.locator(`${BOXES}:not([disabled]):not(:checked)`);
      for (let i = await boxes.count(); i > 0; i--) { await boxes.first().click(); await t.sleep(500); }
      await t.sleep(1500);
      const ticked = await f.locator(`${BOXES}:checked`).count();
      if (ticked < BATCH.length) t.log(`overview: ${ticked} conversations ticked, not ${BATCH.length}`);
      /* The panel at its top, as tall as its list, the page over it keeping 300 px. */
      const top = () => f.evaluate(() => {
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        for (const e of [document.scrollingElement, ...document.querySelectorAll('*')]) if (e && e.scrollTop) e.scrollTop = 0;
      });
      await top();
      const fb = await t.box(f, 'body'), pb = await t.panel(), b = await t.body();
      const end = await f.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.head, .group')].map((e) => e.getBoundingClientRect().bottom)));
      if (fb && pb && b && end) await t.panelTo(Math.min(b.height - 300, Math.ceil(fb.y - pb.y + end + 14)));
      await t.sleep(1500);
      await top();
      /* The page, as short as the panel leaves it, with no line half under the pinned copy of your message. */
      const page = await t.chat(t.demo.claude[0]);
      if (page) await t.unpin(page, true, LOOSE);
      await t.quiet();
      await t.away();
      await t.sleep(500);
    },
    area: async (t) => { await t.quiet(); return t.body(); },
    async restore(t) {
      clearInterval(t.batchBeat);
      await t.unpin(await t.chat(t.demo.claude[0]), false);
      const f = await t.frame(`!!document.querySelector('${BOXES}')`, 5000);
      for (const [kind, title] of f ? BATCH : []) {
        const box = f.locator(`${BOXES}[data-key$="${batchId(kind, title)}"]:checked`);
        if (await box.count()) { await box.first().click(); await t.sleep(400); }
      }
      writeBatch(t, false);
      await t.exec('agentTower.answerQuestionOf', t.ask);
      await t.sleep(2500);
      await t.exec('workbench.action.closePanel').catch(() => {});
      await t.list();
      await t.sideTo(460);
      await t.sleep(800);
    },
  },
  {
    name: 'conversations',
    arrange: async (t) => { await t.list(); await t.sleep(800); },
    area: listArea,
  },
  {
    /* The pointer on a row: its buttons at its end. */
    name: 'conversations-hover',
    async arrange(t) {
      const sl = await t.list();
      await sl.locator('.sl-row').first().hover();
      await t.sleep(1500);
    },
    area: listArea,
  },
  {
    name: 'conversations-search',
    async arrange(t) {
      await t.list();
      await t.exec('agentTower.searchSessions');
      await t.sleep(600);
      await t.page.keyboard.type('import', { delay: 60 });
      await t.sleep(1200);
    },
    area: listArea,
    async restore(t) { await t.exec('agentTower.searchSessions').catch(() => {}); await t.sleep(500); },
  },
  {
    /* Find Conversation: a title or an id typed in its box. */
    name: 'conversations-find',
    async arrange(t) {
      await t.exec('agentTower.findConversation');
      await t.sleep(1200);
      await t.page.keyboard.type('import', { delay: 60 });
      await t.sleep(1200);
    },
    area: async (t) => t.around(await winBox(t, '.quick-input-widget'), 6),
  },
  {
    /* A row's context menu, with its Title Color submenu open. */
    name: 'conversations-menu',
    async arrange(t) {
      const sl = await t.list();
      await listMenu(t, sl, () => sl.locator('.sl-row').first().click({ button: 'right' }));
      await t.sleep(400);
      const color = sl.locator('.sl-ctx:not(.sl-ctx-sub) .sl-ctx-item').filter({ hasText: 'Title Color' }).first();
      if (await color.count()) { await color.hover(); await t.sleep(800); }
    },
    area: listArea,
    async restore(t) {
      const sl = await t.list();
      /* Escape closes only the innermost menu. */
      for (let i = 0; i < 4 && await sl.evaluate(() => !!document.querySelector('.sl-ctx')); i++) await t.page.keyboard.press('Escape');
    },
  },
  {
    /* The New bar with its list of agents open. */
    name: 'new-conversation',
    async arrange(t) {
      const sl = await t.list();
      await listMenu(t, sl, () => sl.locator('.sl-new-agent').click());
      await t.sleep(600);
    },
    async area(t) {
      const sl = await t.list();
      const sb = await t.sidebar();
      const menu = await t.box(sl, '.sl-ctx');
      const bar = await t.box(sl, '.sl-new');
      const bottom = Math.max(menu ? menu.y + menu.height : 0, bar ? bar.y + bar.height : 0);
      /* Clear of the row under the menu that the edge would cut in half. */
      const edge = bottom ? Math.max(bottom + 4, await t.edgeClear(sl, bottom + 16, 'up')) : 0;
      return sb && bottom ? { x: sb.x, y: sb.y, width: sb.width, height: edge - sb.y } : null;
    },
    async restore(t) {
      const sl = await t.list();
      for (let i = 0; i < 3 && await sl.evaluate(() => !!document.querySelector('.sl-ctx')); i++) await t.page.keyboard.press('Escape');
    },
  },
  {
    /* An OpenCode conversation in a chat tab: its replies, the plan bar and the message box with the model, with nothing
       showing half under the pinned copy of your message. The status bar, which the picture leaves out, is hidden, so
       that the page is taller by as much and what comes under the copy is the start of the reply, with room below it
       for t.unpin to take it under the copy. */
    name: 'chat-tab',
    async arrange(t) { await t.statusBar(false); const f = await openCode(t); await t.sleep(1500); await t.unpin(f, true, LOOSE); await t.away(); },
    area: (t) => t.editor(),
    async restore(t) { await t.unpin(await t.chat(t.demo.opencode[0]), false); await t.statusBar(true); },
  },
  {
    /* The message box's "/" list over the page as chat-tab shows it, scrolled past its first section so that it shows
       the first slash commands: the list is half the page high, at most 32em, which leaves them under its foot. */
    name: 'chat-slash-menu',
    async arrange(t) {
      await t.statusBar(false);
      const f = await openCode(t);
      await t.unpin(f, true, LOOSE);
      await f.click('#input');
      await f.fill('#input', '/');
      await t.until(() => f.evaluate(() => { const m = document.getElementById('menu'); return !!m && !!m.offsetHeight; }), 10000);
      await t.sleep(800);
      if (!await pastFirstSection(f)) t.log('chat-slash-menu: the list has one section');
      await t.sleep(400);
    },
    area: (t) => t.editor(),
    async restore(t) { const f = await t.chat(t.demo.opencode[0]); if (f) await f.fill('#input', '').catch(() => {}); await t.unpin(f, false); await t.statusBar(true); },
  },
  {
    /* Find in session, with a word typed and its matches lit. */
    name: 'chat-find',
    async arrange(t) {
      const f = await openCode(t);
      await f.click('#log');
      await t.page.keyboard.press('Control+F');
      await t.sleep(800);
      await t.page.keyboard.type('refund', { delay: 60 });
      await t.sleep(1200);
      /* The find bar over the page leaves the log less room: it may end a little further past its end. */
      await t.unpin(f, true, { ...LOOSE, past: 50 });
    },
    area: (t) => t.editor(),
    async restore(t) { await t.page.keyboard.press('Escape'); await t.unpin(await t.chat(t.demo.opencode[0]), false); },
  },
  {
    /* The same kind of page in the Agent Tower Chat view, opened from the list's Open in Sidebar. */
    name: 'chat-sidebar',
    async arrange(t) {
      const sl = await t.list();
      await listMenu(t, sl, () => rowOf(sl, t.demo.opencode[1]).click({ button: 'right' }));
      const item = sl.locator('.sl-ctx:not(.sl-ctx-sub) .sl-ctx-item').filter({ hasText: 'Open in Sidebar' }).first();
      if (await item.count()) await item.click(); else t.log('chat-sidebar: the row has no Open in Sidebar');
      await t.until(async () => !!(await t.chat(t.demo.opencode[1])), 30000);
      await t.sleep(2500);
      /* Both pages, the one in the sidebar and the tab beside it, with nothing half under their pinned copies. */
      await t.unpin(await t.chat(t.demo.opencode[1]), true, LOOSE);
      await t.unpin(await t.chat(t.demo.opencode[0]), true, LOOSE);
      await t.away();
    },
    area: (t) => t.body(),
    async restore(t) {
      await t.unpin(await t.chat(t.demo.opencode[0]), false);
      await t.exec('agentTower.chat.closeSidebarConversation').catch(() => {});
      /* With its conversation closed the view shows a new conversation's page, one made ahead for the user's next
         message (chat/src/host/chat-sidebar.js stand()), which the view keeps while it is hidden and which the
         Supervisor panel of a later picture lists as an open conversation of the demo project's. The view is taken out
         of its bar, which closes that page with it; Open in Sidebar puts it back. */
      for (const v of SIDEBAR_VIEWS) await t.exec(`${v}.removeView`).catch(() => {});
      await t.exec('workbench.action.closeAuxiliaryBar').catch(() => {});
    },
  },
  {
    name: 'work-plan',
    async arrange(t) {
      await t.open('claude');
      await t.exec('workbench.view.extension.agentTower');
      await t.sleep(2000);
      await t.away();
    },
    area: async (t) => sidebarDown(t, await treeBottom(t)),
  },
  {
    /* A row's dialog; a parked row has a description to show. */
    name: 'work-plan-dialog',
    async arrange(t) {
      await t.open('claude');
      await t.exec('workbench.view.extension.agentTower');
      await t.sleep(1500);
      const row = t.page.locator('[id="workbench.view.extension.agentTower"] .monaco-list-row').filter({ has: t.page.locator('.label-name', { hasText: /Document export/ }) }).first();
      if (await row.count()) { await row.click(); await t.sleep(1200); } else t.log('work-plan-dialog: the parked row is not in view');
    },
    area: async (t) => t.around(await winBox(t, '.monaco-dialog-box'), 8),
  },
  {
    /* The Agent Tower side bar with the Agent Files section open, below the Work plan's, over the files of agentFiles():
       a few agents' skills and rules in the demo HOME and the workspace, and the Claude Code plugins, release-notes
       open to its skill. The section is closed at first; focusing the view opens it. Opened for the first time it gets
       VS Code's smallest height, so the Work plan's section is closed and the Agent Files section has the side bar. */
    name: 'agent-files',
    async arrange(t) {
      t.agentFilesBack = agentFiles(t);
      await t.exec('workbench.view.extension.agentTower');
      await t.page.locator(`${WORK_PLAN} > .pane-header[aria-expanded="true"]`).first().click({ timeout: 3000 }).catch(() => {});
      await t.exec('agentTower.agentFiles.focus');
      await t.sleep(1500);
      const open = ['~/.claude/skills', '~/.agents/skills', '.claude/skills', 'release-notes'];
      for (const title of open) await expandRow(t, title);
      /* The plugin's own folders, the rows under its row once they are drawn. */
      const under = async () => {
        const rows = await filesRows(t);
        const at = rows.findIndex((r) => r.title === 'release-notes');
        const kids = [];
        for (let i = at + 1; at >= 0 && i < rows.length && rows[i].level > rows[at].level; i++) if (rows[i].level === rows[at].level + 1) kids.push(rows[i]);
        return at < 0 ? null : { level: rows[at].level + 1, kids };
      };
      const plugin = await t.until(async () => { const u = await under(); return u && u.kids.length ? u : null; }, 8000, 250);
      if (!plugin) t.log('agent-files: the view lists no release-notes plugin with folders');
      for (const k of plugin ? plugin.kids : []) if (k.expanded === 'false') await expandRow(t, k.title, plugin.level);
      /* No row selected: the clicks above leave the last one they opened selected. */
      await t.exec('list.clear').catch(() => {});
      await t.exec('workbench.action.focusActiveEditorGroup').catch(() => {});
      await t.sleep(600);
      await t.away();
    },
    area: async (t) => sidebarDown(t, await treeBottom(t)),
    async restore(t) {
      if (t.agentFilesBack) t.agentFilesBack();
      /* Closed again, and the Work plan's section open, as the pictures after it have them. */
      await t.page.locator(`${AGENT_FILES} > .pane-header[aria-expanded="true"]`).first().click({ timeout: 3000 }).catch(() => {});
      await t.page.locator(`${WORK_PLAN} > .pane-header[aria-expanded="false"]`).first().click({ timeout: 3000 }).catch(() => {});
      await t.list();
      await t.sleep(800);
    },
  },
  {
    /* The plan bar with the list its question pill opens, over the message box. A screenshot makes the page see the
       pointer leave, which closes the list, so the page holds those events back until the picture is taken and then
       gives the bar one, to close it as it closes itself. */
    name: 'plan-bar',
    async arrange(t) {
      const f = await t.open('claude');
      if (!f) return;
      await f.evaluate(() => {
        window.__shotHold = true;
        const stop = (e) => { if (window.__shotHold) e.stopImmediatePropagation(); };
        for (const type of ['pointerleave', 'mouseleave', 'pointerout', 'mouseout']) document.addEventListener(type, stop, true);
      });
      const cap = await t.box(f, '[data-agent-tower-plan-bar] .apb-q');
      /* The list opens only once the pointer moves onto a part of the bar. */
      if (cap) {
        await t.page.mouse.move(cap.x - 30, cap.y + cap.height / 2);
        await t.page.mouse.move(cap.x + cap.width / 2, cap.y + cap.height / 2, { steps: 8 });
        await t.sleep(1500);
      }
    },
    async area(t) {
      const f = await t.chat(t.demo.claude[0]);
      const bar = f && await t.box(f, '[data-agent-tower-plan-bar]');
      const ed = await t.editor();
      if (!bar || !ed) return null;
      const list = await t.box(f, '[data-agent-tower-plan-bar-list]');
      const first = Math.min(bar.y, list ? list.y : bar.y);
      /* Clear of a line of the page over the list that the edge would cut in half. */
      const top = Math.max(ed.y, Math.min(first - 4, await t.edgeClear(f, first - 16, 'down')));
      return { x: ed.x, y: top, width: ed.width, height: ed.y + ed.height - top };
    },
    async restore(t) {
      const f = await t.chat(t.demo.claude[0]);
      if (f) await f.evaluate(() => { window.__shotHold = false; const bar = document.querySelector('[data-agent-tower-plan-bar]'); if (bar) for (const type of ['pointerleave', 'mouseleave']) bar.dispatchEvent(new MouseEvent(type, { bubbles: false })); }).catch(() => {});
    },
  },
  {
    /* The Conversations panel with the Answer view on the newest question. */
    name: 'panel',
    async arrange(t) {
      await t.open('claude');
      await t.exec('agentTower.answerQuestionOf', t.ask);
      await t.sleep(1500);
      await t.panelTo(470);
      await t.quiet();
    },
    area: (t) => t.panel(),
  },
  {
    /* An answer typed in the Answer view. */
    name: 'answer',
    async arrange(t) {
      await t.exec('agentTower.answerQuestionOf', t.ask);
      await t.sleep(1500);
      await t.panelTo(470);
      const box = 'textarea[placeholder^="Your answer"]';
      const f = await t.frame(() => !!document.querySelector('textarea[placeholder^="Your answer"]'), 15000);
      if (f) {
        await f.click(box);
        await f.fill(box, 'Both: warnings always go to stderr, and report exits with status 1 only when it is run with --strict.');
        await t.sleep(600);
      } else t.log('answer: no answer box');
      await t.quiet();
    },
    area: (t) => t.panel(),
  },
  {
    /* A conversation's brief, picked in the Conversations view. */
    name: 'brief',
    async arrange(t) {
      await t.exec('agentTower.conversations.focus');
      await t.panelTo(470);
      await t.sleep(600);
      const row = t.page.locator('[id="workbench.parts.panel"] .monaco-list-row').filter({ has: t.page.locator('.label-name') }).first();
      if (await row.count()) { await row.click(); await t.sleep(2000); }
    },
    area: (t) => t.panel(),
    restore: (t) => t.exec('workbench.action.closePanel').catch(() => {}),
  },
  {
    /* Account & usage at the top of the list, open. */
    name: 'account-usage',
    async arrange(t) {
      await openCode(t);
      const sl = await t.list();
      const head = sl.locator('.sl-head').filter({ has: sl.locator('.sl-head-label', { hasText: /^Account & usage$/i }) }).first();
      if (await head.count() && !await head.evaluate((e) => e.parentElement.classList.contains('sl-open'))) await head.click();
      await t.sleep(1500);
    },
    area: listArea,
    async restore(t) {
      const sl = await t.list();
      const head = sl.locator('.sl-head').filter({ has: sl.locator('.sl-head-label', { hasText: /^Account & usage$/i }) }).first();
      if (await head.count() && await head.evaluate((e) => e.parentElement.classList.contains('sl-open'))) await head.click();
    },
  },
  {
    /* A message the second OpenCode conversation sends the first through Agent Tower, in the first's page, with nothing
       showing half under the pinned copy of your message (t.unpin). */
    name: 'messages',
    async arrange(t) {
      const [to, from] = t.demo.opencode;
      await openCode(t, 0);
      const f = await openCode(t, 1);
      await f.fill('#input', `Use the message_conversation tool to send opencode:${to} this message: ${MESSAGE}`);
      await f.press('#input', 'Enter');
      await idle(t, f);
      const g = await openCode(t, 0);
      const got = await t.until(() => g.evaluate((words) => document.getElementById('log').textContent.includes(words.slice(0, 40)), MESSAGE), 30000, 500);
      if (!got) t.log(`messages: ${from} sent nothing that came`);
      await idle(t, g);
      /* The reply's line of figures above it, and the message's under it, leave the test run's output above the
         message half under the pinned copy of your message at the log's end, with room for no move under the page's
         end line; the page without the tab bar and the status bar is tall enough for it to show whole. */
      await t.tabBar(false);
      await t.statusBar(false);
      await t.sleep(1000);
      await t.unpin(g, true, LOOSE);
      await t.away();
    },
    area: (t) => t.editor(),
    async restore(t) { await t.unpin(await t.chat(t.demo.opencode[0]), false); await t.statusBar(true); await t.tabBar(true); await t.sleep(800); },
  },
  {
    /* A conversation whose tab is closed while its turn goes on in the background, in the list. */
    name: 'background',
    async arrange(t) {
      const f = await openCode(t, 1);
      await f.fill('#input', 'Demo: running');
      await f.press('#input', 'Enter');
      await t.until(() => f.evaluate(() => { const s = document.getElementById('stop'); return !!s && !s.hidden; }), 15000);
      await t.sleep(1500);
      await t.exec('workbench.action.closeActiveEditor');
      await t.sleep(3000);
      await t.list();
      await t.sleep(1000);
    },
    area: listArea,
  },
  {
    /* An OpenCode conversation asks a question and its tab is closed while it waits, its turn going on in the
       background: the notification that comes once no tab shows it. */
    name: 'notification',
    async arrange(t) {
      /* Only a focused window shows notifications. */
      await t.page.bringToFront().catch(() => {});
      const f = await openCode(t, 0);
      if (!f) return;
      await f.fill('#input', 'Demo: question');
      await f.press('#input', 'Enter');
      await t.until(() => f.evaluate(() => !!document.querySelector('#log .question:not(.settled)')), 15000, 300);
      await t.sleep(1000);
      await t.exec('workbench.action.closeActiveEditor');
      const toast = await t.until(() => t.page.evaluate(() => [...document.querySelectorAll('.notifications-toasts .notification-toast')]
        .some((e) => e.textContent.includes('has a question for you'))), 60000, 500);
      if (!toast) t.log(`notification: none came in 60 s; the window is ${await t.call('return vscode.window.state.focused === true;') ? '' : 'not '}focused`);
      await t.sleep(800);
    },
    async area(t) {
      const toast = await winBox(t, '.notifications-toasts .notification-toast');
      return toast ? t.around(toast, 12) : null;
    },
  },
  {
    /* The status bar's entries for the conversations that need you, the token mode and Agent Tower, with the first's
       hover. */
    name: 'status',
    arrange: async (t) => { await t.sleep(500); },
    area: (t) => statusHover(t, 'agentTower.conversations'),
  },
  {
    name: 'token-mode-hover',
    arrange: async (t) => { await t.sleep(300); },
    area: (t) => statusHover(t, 'agentTower.tokenMode'),
  },
  {
    name: 'token-mode',
    async arrange(t) {
      /* The command waits for the choice, so it is started without waiting for it. */
      await t.call('setTimeout(() => vscode.commands.executeCommand("agentTower.chooseTokenMode"), 0); return true;');
      await t.sleep(1500);
    },
    area: async (t) => t.around(await winBox(t, '.quick-input-widget'), 6),
  },
  {
    /* The Supervisor panel of the OpenCode conversation in front, managing the other two open conversations. */
    name: 'supervisor',
    async arrange(t) {
      await t.open('claude');
      await openCode(t, 1);
      await openCode(t, 0);
      await t.exec('agentTower.supervisor.focus');
      await t.panelTo(420);
      await t.sleep(1500);
      const f = await t.frame(() => !!document.querySelector('input[type="checkbox"][data-key]'), 20000);
      if (!f) { t.log('supervisor: the panel lists no conversation'); return; }
      const boxes = f.locator('input[type="checkbox"][data-key]:not([disabled]):not(:checked)');
      for (let i = await boxes.count(); i > 0; i--) { await boxes.first().click(); await t.sleep(700); }
      await t.sleep(1000);
    },
    area: (t) => t.panel(),
    restore: (t) => t.exec('workbench.action.closePanel').catch(() => {}),
  },
  {
    name: 'walkthrough',
    async arrange(t) {
      await t.exec('workbench.action.closeAllGroups');
      await t.sleep(800);
      await t.exec('agentTower.chat.openWalkthrough');
      await t.sleep(2000);
      /* It opens beside the editors, in a group of its own. */
      await t.exec('workbench.action.joinAllGroups').catch(() => {});
      await t.sleep(1500);
      await t.quiet();
      await t.away();
    },
    /* The editor group that shows it, which VS Code may open beside the others. */
    area: async (t) => (await winBox(t, '.editor-group-container.active')) || t.editor(),
    restore: (t) => t.exec('workbench.action.closeActiveEditor').catch(() => {}),
  },
  {
    /* The walkthrough's Start a conversation: a file of the demo project in the editor, and the Agent Tower button at
       the right end of the editor's tab bar marked, as Claude Code's picture marks its own button. The side bar is
       widened so that the editor area is the picture's width. */
    name: 'walkthrough-start',
    file: 'images/walkthrough/start.png',
    async arrange(t) {
      await t.exec('workbench.action.closeAllEditors');
      const sb = await t.sidebar(), ed = await t.editor();
      if (sb && ed) await t.sideTo(sb.width + ed.width - WALK.width);
      await showFile(t);
      await t.sleep(1500);
      await t.away();
      if (!await mark(t, 'Agent Tower: Open', 'Click here to open Agent Tower')) t.log('walkthrough-start: no Agent Tower button on the tab bar');
      await t.sleep(400);
    },
    async area(t) {
      const ed = await t.editor();
      return ed && { x: ed.x + Math.max(0, ed.width - WALK.width), y: ed.y, width: Math.min(ed.width, WALK.width), height: WALK.height };
    },
    restore: walkBack,
  },
  {
    /* The walkthrough's Chat with the agent: the demo Claude Code conversation in a chat tab beside the file, with lines
       of the file taken along by Ctrl+Esc from its editor and a message typed. The picture is the foot of the chat tab:
       the end of a reply, the plan bar and the message box. */
    name: 'walkthrough-chat',
    file: 'images/walkthrough/chat.png',
    async arrange(t) {
      await t.exec('workbench.action.closeAllEditors');
      await t.exec('workbench.action.closeSidebar');
      await showFile(t);
      const f = await t.open('claude');
      if (!f) return;
      const groups = await t.call('return vscode.window.tabGroups.all.length;');
      if (groups < 2) { await t.exec('workbench.action.moveEditorToRightGroup'); await t.sleep(1500); }
      const ed = await t.editor();
      const chatAt = await t.call(`return vscode.window.tabGroups.all.findIndex((g) => g.tabs.some((x) => x.input instanceof vscode.TabInputCustom || x.input instanceof vscode.TabInputWebview));`);
      const sizes = [ed.width - WALK.width, WALK.width];
      await t.exec('vscode.setEditorLayout', { orientation: 0, groups: chatAt === 0 ? [{ size: sizes[1] }, { size: sizes[0] }] : [{ size: sizes[0] }, { size: sizes[1] }] });
      await t.sleep(1000);
      await t.call(`const ed = vscode.window.visibleTextEditors.find((e) => e.document.uri.fsPath === arg);
        if (!ed) return false;
        const shown = await vscode.window.showTextDocument(ed.document, { viewColumn: ed.viewColumn, preserveFocus: false });
        shown.selection = new vscode.Selection(16, 0, 26, 0);
        shown.revealRange(shown.selection);
        return true;`, path.join(t.demo.folder, ...WALK_FILE));
      await t.sleep(600);
      await t.exec('agentTower.chat.focusInput', 'editor');
      await t.sleep(1200);
      await f.type('#input', 'Is there a safer way to build this table?', { delay: 25 });
      /* The conversation's program starts here, and Claude Code asks once whether to trust the demo folder. */
      const trust = t.page.locator('.monaco-dialog-box .monaco-button', { hasText: 'Trust folder' }).first();
      if (await t.until(async () => (await trust.count()) > 0, 8000, 300)) { await trust.click(); await t.sleep(1500); }
      await t.away();
    },
    async area(t) {
      const g = await groupBox(t, WALK_FILE[WALK_FILE.length - 1], false);
      return g && { x: g.x + Math.max(0, g.width - WALK.width), y: g.y + Math.max(0, g.height - WALK.height), width: Math.min(g.width, WALK.width), height: Math.min(g.height, WALK.height) };
    },
    async restore(t) {
      const f = await t.chat(t.demo.claude[0]);
      if (f) await f.fill('#input', '').catch(() => {});
      await walkBack(t);
    },
  },
  {
    /* The walkthrough's Find your conversations: the Conversations side bar with the demo conversations, the activity bar
       beside it, the side bar widened to the picture's width and the picture as tall as the list, 300 CSS pixels or more. */
    name: 'walkthrough-conversations',
    file: 'images/walkthrough/conversations.png',
    async arrange(t) {
      await t.exec('workbench.action.closeAllEditors');
      await t.list();
      const sb = await t.sidebar();
      if (sb) await t.sideTo(WALK.width - sb.x);
      await t.sleep(1000);
      await t.away();
    },
    async area(t) {
      const sb = await t.sidebar();
      const bottom = await listBottom(await t.list());
      return sb && { x: 0, y: sb.y, width: WALK.width, height: Math.min(WALK.height, Math.max(300, (bottom || 0) - sb.y + 32)) };
    },
    restore: walkBack,
  },
];

/* What OpenCode Agent Plus kept for the pack's conversations, under the names they have here, and the stand-in of the
   extension. */
function prepare(demo) {
  if (demo.opencodeKept && fs.existsSync(demo.opencodeKept)) {
    const to = path.join(demo.home, '.opencode-agent-plus');
    const copy = (from, rel) => {
      for (const e of fs.readdirSync(from, { withFileTypes: true })) {
        const src = path.join(from, e.name);
        const name = demo.fix(e.name);
        if (e.isDirectory()) { copy(src, path.join(rel, name)); continue; }
        const dest = path.join(to, rel, name);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, (demo.opencodeModels || ((text) => text))(demo.opencodeShift(demo.fix(fs.readFileSync(src, 'utf8')))));
      }
    };
    copy(demo.opencodeKept, '');
  }
  const ext = path.join(demo.root, 'old-extension');
  fs.mkdirSync(ext, { recursive: true });
  fs.writeFileSync(path.join(ext, 'package.json'), JSON.stringify({ name: 'opencode-agent-plus', publisher: 'xnervwang', displayName: 'OpenCode Agent Plus',
    version: '1.0.0', engines: { vscode: '^1.90.0' } }, null, 2));
  return { dev: [ext] };
}

module.exports = { shots, prepare, EDITOR };
