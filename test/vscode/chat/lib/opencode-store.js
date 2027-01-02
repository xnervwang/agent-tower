// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode page's /permissions, /mcp, /skills and /instructions (chat/src/host/opencode-store.js), for
 * test/vscode/chat/run.js, on the fake backend, whose saved data is the fake-saved.json the step writes in the chat
 * pages' folder (chat/test/vscode/fake-backend.js savedData). Typed "/" the command menu lists MCP servers (Configured
 * servers), Instructions (AGENTS.md files) and Permissions under Customize, as a Claude Code page lists its own there,
 * and /skills among the slash commands. /permissions opens a quick pick titled with the project, a rule's Remove asks
 * first in a modal that names the project and says OpenCode asks again, and once confirmed the rule is gone from the
 * list and from the saved data, and the line over the message box that says so is not in the warning colour. /mcp,
 * titled with the folder, lists Add server… and each configured server with what it runs and the file it is set in,
 * no state. /skills lists the skills under Project and Built in. /instructions in a folder with a CLAUDE.md and no
 * AGENTS.md lists that CLAUDE.md, saying OpenCode reads it there, and the global AGENTS.md as none yet, which opens as
 * a new file; Enter opens
 * the CLAUDE.md, and no AGENTS.md is made. Every editor closed right after, the CLAUDE.md is not shown again once the
 * time the store keeps the focus on it is over (REFOCUS_MS), so no file goes with the next step's messages. The step
 * puts back the engine setting and removes the files it wrote.
 */
const fs = require('fs');
const path = require('path');
const { readMenu, sectionOf } = require('./t1-menu');
const { samePath } = require('./file-path-match');
const { REFOCUS_MS, SETTLE_MS } = require('../../../../chat/src/host/opencode-store');

const QUICK = '.quick-input-widget';
/* The quick pick on show: its title and its rows' words. */
function readQuick() {
  const box = [...document.querySelectorAll('.quick-input-widget')].find((e) => e.offsetParent);
  if (!box) return null;
  const text = (n) => (n ? n.innerText.replace(/\s+/g, ' ').trim() : '');
  return { title: text(box.querySelector('.quick-input-title')), placeholder: (box.querySelector('.quick-input-box input') || {}).placeholder || '',
    rows: [...box.querySelectorAll('.quick-input-list .monaco-list-row')].filter((r) => r.offsetParent).map(text) };
}

/* t: { page, call, check, shot, until, sleep, frameWith, real, home, folder } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, real, home, folder } = t;
  if (real) return;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.engine").globalValue;').catch(() => undefined);
  const savedFile = path.join(home, 'fake-saved.json');
  const claude = path.join(folder, 'CLAUDE.md');
  const agents = path.join(folder, 'AGENTS.md');
  const hadClaude = fs.existsSync(claude);
  const hadAgents = fs.existsSync(agents);
  const skillFile = path.join(folder, '.opencode', 'skills', 'release', 'SKILL.md');
  fs.writeFileSync(savedFile, JSON.stringify({
    project: { id: 'fake-project', directory: folder },
    rules: [{ id: 'psv_one', action: 'shell', resource: 'echo *', created: 0 }, { id: 'psv_two', action: 'webfetch', resource: 'https://opencode.ai/*', created: 0 }],
    servers: [{ name: 'docs', type: 'remote', url: 'https://docs.example/mcp', disabled: false, file: path.join(folder, 'opencode.json') }],
    skills: [{ id: 'release', name: 'release', description: 'Prepare a release', path: skillFile, scope: 'project' },
      { id: 'opencode', name: 'OpenCode', description: '', path: 'skill://opencode/SKILL.md', scope: 'builtin' }],
  }));
  if (!hadClaude) fs.writeFileSync(claude, '# Project notes\n');
  const quick = (want, ms = 15000) => until(async () => { const q = await page.evaluate(readQuick).catch(() => null); return q && want(q) ? q : null; }, ms, 100);
  const escape = async () => { await page.keyboard.press('Escape'); await until(async () => !(await page.evaluate(readQuick).catch(() => null)), 5000, 100); };
  const typeCommand = async (f, words) => { await f.fill('#input', words); await sleep(300); await f.press('#input', 'Enter'); };
  try {
    await setting('agentTower.chat.engine', 'opencode');
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const f = await frameWith(page, '#input', 30000);
    if (!check(!!f, 'a new OpenCode conversation opens')) return;
    const agent = await until(() => f.evaluate(() => document.body.dataset.agent || '').catch(() => ''), 15000, 100);
    check(agent === 'OpenCode', 'the page is an OpenCode page', { agent });

    // The menu: Customize holds the three.
    await f.fill('#input', '/');
    const menu = await until(async () => { const m = await f.evaluate(readMenu).catch(() => null); return m && m.open && sectionOf(m, 'Customize').length ? m : null; }, 10000, 100);
    const custom = sectionOf(menu, 'Customize').map((r) => [r.name, r.note]);
    check(['MCP servers|Configured servers', 'Instructions|AGENTS.md files', 'Permissions|'].every((x) => custom.some((r) => r.join('|') === x)),
      'Customize lists MCP servers (Configured servers), Instructions (AGENTS.md files) and Permissions, as a Claude Code page lists its own', { custom });
    await shot('oc-store-1-menu', { features: ['OpenCode saved data'], expect: 'The command menu of an OpenCode page over its message box: under Customize the rows MCP servers ("Configured servers" at its right), Instructions ("AGENTS.md files") and Permissions, in the Claude Code panel\'s order.' });
    /* The slash commands come after the panel's sections, under the fold of a menu of every row. */
    await f.fill('#input', '/skills');
    const typed = await until(async () => { const m = await f.evaluate(readMenu).catch(() => null); return m && m.open && m.sections.length ? m : null; }, 10000, 100);
    const rows = typed ? typed.sections.flatMap((x) => x.rows.map((r) => ({ section: x.title, name: r.name }))) : [];
    check(rows.some((r) => /^slash commands$/i.test(r.section) && /^\/?skills$/.test(r.name)), '/skills is a slash command', { rows });
    await f.fill('#input', '');

    // /permissions
    await typeCommand(f, '/permissions');
    const perms = await quick((q) => /Permission rules saved for/.test(q.title) && q.rows.length === 2);
    check(!!perms && [folder, folder.replace(require('os').homedir(), '~')].some((x) => perms.title.endsWith(x)) && perms.rows.some((r) => r.startsWith('shell: echo *')) && perms.rows.some((r) => r.startsWith('webfetch: https://opencode.ai/*')),
      '/permissions lists the rules saved with Allow in this project, under the project\'s folder', perms);
    await shot('oc-store-2-permissions', { features: ['OpenCode saved data'], expect: 'A quick pick at the top of the window titled "Permission rules saved for the project at …" with the rows "shell: echo *" and "webfetch: https://opencode.ai/*", each "allowed", and a trash button on the row under the pointer.' });
    const row = page.locator(`${QUICK} .quick-input-list .monaco-list-row`, { hasText: 'shell: echo *' }).first();
    await row.hover().catch(() => {});
    await page.locator(`${QUICK} .quick-input-list .monaco-list-row .codicon-trash`).first().click({ timeout: 5000 }).catch(() => {});
    const ask = await until(() => page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; }).catch(() => ''), 10000, 100);
    check(/Remove the rule "shell: echo \*"/.test(ask) && /the project at/.test(ask) && /asks before doing it again/.test(ask), 'Remove asks first, naming the project and saying OpenCode asks again', { ask });
    await shot('oc-store-3-remove-ask', { features: ['OpenCode saved data'], expect: 'VS Code\'s modal "Remove the rule "shell: echo *"?" saying it allows this in the project at the workspace folder and that OpenCode then asks again, with Remove and Cancel.' });
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: /^Remove$/ }).first().click({ timeout: 5000 }).catch(() => {});
    const after = await quick((q) => /Permission rules saved for/.test(q.title) && q.rows.length === 1);
    const left = (() => { try { return JSON.parse(fs.readFileSync(savedFile, 'utf8')).rules.map((r) => r.id); } catch (_) { return null; } })();
    check(!!after && after.rows[0].startsWith('webfetch:') && JSON.stringify(left) === '["psv_two"]', 'once confirmed the rule is removed and the list read again', { after, left });
    /* The line over the message box that says the rule was removed tells of something done: it is not in the warning
       colour of a line that says something could not be done. */
    const noted = await until(() => f.evaluate(() => {
      const n = document.getElementById('note');
      if (!n || n.hidden || !/Removed the permission rule/.test(n.textContent || '')) return null;
      const probe = document.createElement('span');
      probe.style.color = 'var(--vscode-editorWarning-foreground)';
      document.body.append(probe);
      const warning = getComputedStyle(probe).color;
      probe.remove();
      return { color: getComputedStyle(n).color, warning };
    }).catch(() => null), 10000, 100);
    check(!!noted && noted.color !== noted.warning, 'the line saying the rule was removed is not in the warning colour', noted);
    await escape();

    // /mcp
    await typeCommand(f, '/mcp');
    const mcp = await quick((q) => /^MCP servers for /.test(q.title) && q.rows.length >= 2);
    check(!!mcp && /Add server/.test(mcp.rows[0]) && mcp.rows.some((r) => r.includes('docs') && r.includes('https://docs.example/mcp') && r.includes('opencode.json'))
      && mcp.rows.every((r) => !/connected|needs auth|failed/i.test(r)), '/mcp lists Add server… and each configured server with where it connects and its file, no state', mcp);
    check(!!mcp && [folder, folder.replace(require('os').homedir(), '~')].some((x) => mcp.title.endsWith(x)), '/mcp is titled with the conversation\'s folder, as /skills and /instructions are', mcp && { title: mcp.title });
    await shot('oc-store-4-mcp', { features: ['OpenCode saved data'], expect: 'A quick pick "MCP servers for …" (the folder): a first row "Add server…" with a plus, then under Configured the row "docs", "remote", with its URL and the opencode.json it is set in; no connected or failed marks.' });
    await escape();

    // /skills
    await typeCommand(f, '/skills');
    /* A heading is drawn at the right of the row it is over, not as a row of its own. */
    const sk = await quick((q) => /^Skills for/.test(q.title) && q.rows.length >= 2);
    check(!!sk && sk.rows.some((r) => r.startsWith('release') && r.includes('Prepare a release') && r.includes('Project')) && sk.rows.some((r) => /^OpenCode/.test(r) && r.includes('Built in')),
      '/skills lists the skills by where they come from', sk);
    await shot('oc-store-5-skills', { features: ['OpenCode saved data'], expect: 'A quick pick "Skills for …" with a Project heading over "release" (Prepare a release, its SKILL.md path under it) and a Built in heading over "OpenCode".' });
    await escape();

    // /instructions
    await typeCommand(f, '/instructions');
    const ins = await quick((q) => /^Instructions for/.test(q.title) && q.rows.length >= 2);
    check(!!ins && ins.rows.some((r) => r.startsWith('CLAUDE.md') && /reads it here, as this folder has no AGENTS\.md/.test(r)) && ins.rows.some((r) => r.startsWith('AGENTS.md') && /none yet/.test(r) && /opens as a new file/.test(r)),
      '/instructions lists the folder\'s CLAUDE.md, which OpenCode reads there, and the global AGENTS.md as none yet, which opens as a new file', ins);
    await shot('oc-store-6-instructions', { features: ['OpenCode saved data'], expect: 'A quick pick "Instructions for …": under Project "CLAUDE.md", saying OpenCode reads it here as the folder has no AGENTS.md, and under Global "AGENTS.md", for every folder, none yet, so it opens as a new file.' });
    await page.keyboard.press('Enter');
    const tabNow = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input && t.input.uri ? t.input.uri.fsPath : "";').catch(() => '');
    /* The tab's path is VS Code's, whose drive letter on Windows is in lower case ("c:\..."), while the folder's is
       Node's ("C:\..."): the two are the same file when samePath says so. */
    const tab = (await until(async () => { const t = await tabNow(); return samePath(t, claude) ? t : null; }, 10000, 100)) || await tabNow();
    check(samePath(tab, claude) && !fs.existsSync(agents), 'Enter opens that CLAUDE.md, and no AGENTS.md is made', { tab, agents: fs.existsSync(agents) });
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await sleep(REFOCUS_MS + SETTLE_MS + 1000);
    const tabsLeft = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => (x.input && x.input.uri ? x.input.uri.fsPath : x.label));').catch(() => null);
    check(Array.isArray(tabsLeft) && !tabsLeft.some((x) => samePath(x, claude)), 'every editor closed right after, that CLAUDE.md is not shown again', { tabsLeft });
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await setting('agentTower.chat.engine', was).catch(() => {});
    try { fs.rmSync(savedFile, { force: true }); } catch (_) { /* gone */ }
    if (!hadClaude) { try { fs.rmSync(claude, { force: true }); } catch (_) { /* gone */ } }
    if (!hadAgents) { try { fs.rmSync(agents, { force: true }); } catch (_) { /* not made */ } }
  }
}

module.exports = { run, readQuick };
