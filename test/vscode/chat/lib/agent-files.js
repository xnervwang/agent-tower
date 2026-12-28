// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step agent-files of test/vscode/chat/run.js: the Agent Files view (src/agent-files-view.js) in a window of its own
 * (run.js ownWindow), on a home made here with the files of a few agents in it, never the real one:
 *   ~/.claude/skills/at-summarize (Claude Code's, and OpenCode's), ~/.claude/CLAUDE.md, ~/.claude/rules/at-style.md,
 *   ~/.agents/skills/at-shared (Codex's, Antigravity's and OpenCode's), ~/.gemini/skills a link to ~/shelf/skills with
 *   at-linked in it, an Antigravity plugin in ~/.gemini/config/plugins/at-tools with its skill at-deploy-check, Agent
 *   Tower's work plan plugin agent-work-plan for Claude Code registered as Claude Code registers it (installed_plugins.json
 *   and known_marketplaces.json, a directory marketplace at-market in ~/markets, of another name and folder than the
 *   copy Agent Tower stages in ~/.agent-tower/marketplace/claude), and in the window's workspace folder
 *   .claude/skills/at-build, taken away again at the end.
 *
 * AF1. The activity bar has no entry of its own for the view: it is a section of the Agent Tower side bar, below the Work
 *   plan's, closed at first, and opens when the view is focused.
 * AF2. Its view lists the three groups, User, Workspace and Plugins; under Plugins, agent-work-plan has a row described
 *   Claude Code and, with the copy Agent Tower installs in ~/.gemini/config/plugins, one described Antigravity, as
 *   at-tools is; a folder several agents read names them, and the linked one says where it points; a skill's hover gives
 *   its description.
 * AF3. New Skill from the title bar: a pick of the skills folders, the name and the description; the SKILL.md made with
 *   both opens. New Rule on the rules folder makes the rule.
 * AF4. Rename on the new skill renames its folder and the name in its SKILL.md; Delete asks first, Cancel keeps it, Move
 *   to Trash takes it away (into the system's trash, or Agent Tower's where the system has none).
 * AF5. Opening the plugin's skill opens it with the notice that the plugin installed it; Copy Path copies a path; a skill
 *   made on disk since is listed after the title bar's Refresh.
 * AF6. Moved on its own to a new side bar entry (View: Move View), the view's entry in the activity bar is its own book
 *   icon (images/agent-files.svg, the view's icon), titled Agent Files, and the Agent Tower side bar has the Work plan
 *   alone; after a reload it is still there, as VS Code keeps a moved view's place by the view's id. Reset View
 *   Locations puts it back below the Work plan.
 */
const fs = require('fs');
const path = require('path');
const { helpers } = require('./window');

const NAME = 'agent-files';
const VIEW = 'agentTower.agentFiles';
const SIDEBAR = '#workbench\\.parts\\.sidebar';
/* The view's section, found by its header wherever the view is: VS Code labels a section's header "<title> Section". */
const PANE = '.pane:has(> .pane-header[aria-label^="Agent Files"])';
const TOWER = '[id="workbench.view.extension.agentTower"]';
const fm = (name, description) => `---\nname: ${name}\ndescription: ${description}\n---\n\nBody.\n`;
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };

/* t: the step context of run.js ({ check, shot, until, sleep, ownWindow, root, OUT }) */
async function run(t) {
  const { check, shot, until, sleep, ownWindow } = t;
  const prof = ownWindow(NAME, {});
  const home = prof.home;
  const skills = path.join(home, '.claude', 'skills');
  put(path.join(skills, 'at-summarize', 'SKILL.md'), fm('at-summarize', 'Summarizes the day\'s changes'));
  put(path.join(home, '.claude', 'CLAUDE.md'), '# Personal notes\n');
  const rules = path.join(home, '.claude', 'rules');
  put(path.join(rules, 'at-style.md'), '# Style\n');
  put(path.join(home, '.agents', 'skills', 'at-shared', 'SKILL.md'), fm('at-shared', 'Read by three agents'));
  const shelf = path.join(home, 'shelf', 'skills');
  put(path.join(shelf, 'at-linked', 'SKILL.md'), fm('at-linked', 'Kept on the shelf'));
  fs.mkdirSync(path.join(home, '.gemini'), { recursive: true });
  let linked = true;
  try { fs.symlinkSync(shelf, path.join(home, '.gemini', 'skills'), 'junction'); } catch (e) { linked = false; console.log(`  note  ${NAME}: no link could be made (${e.message}); its check is left out`); }
  const plugin = path.join(home, '.gemini', 'config', 'plugins', 'at-tools');
  put(path.join(plugin, 'plugin.json'), JSON.stringify({ name: 'at-tools' }));
  const pluginSkill = put(path.join(plugin, 'skills', 'at-deploy-check', 'SKILL.md'), fm('at-deploy-check', 'Checks a deploy'));
  /* Agent Tower's work plan plugin for Claude Code as Claude Code registers it, which the Claude stand-in does not:
     installed_plugins.json and known_marketplaces.json name a plugin of a directory marketplace, loaded in place. Agent
     Tower stages its own copy in ~/.agent-tower/marketplace/claude as the window starts, so this one's marketplace has a
     name and a folder of its own. */
  const claudeMarket = path.join(home, 'markets', 'at-market');
  put(path.join(claudeMarket, '.claude-plugin', 'marketplace.json'), JSON.stringify({ name: 'at-market', owner: { name: 'at' },
    plugins: [{ name: 'agent-work-plan', source: './agent-work-plan', version: '1.0.0' }] }));
  put(path.join(claudeMarket, 'agent-work-plan', '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'agent-work-plan', version: '1.0.0' }));
  put(path.join(claudeMarket, 'agent-work-plan', 'skills', 'at-keep-plan', 'SKILL.md'), fm('at-keep-plan', 'Keeps the work plan'));
  const claudePlugins = path.join(home, '.claude', 'plugins');
  put(path.join(claudePlugins, 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'agent-work-plan@at-market': [{ scope: 'user',
    installPath: path.join(claudePlugins, 'cache', 'at-market', 'agent-work-plan', '1.0.0'), version: '1.0.0' }] } }));
  put(path.join(claudePlugins, 'known_marketplaces.json'), JSON.stringify({ 'at-market': { source: { source: 'directory', path: claudeMarket }, installLocation: claudeMarket } }));
  /* Agent Tower's own copy for Antigravity, which it installs as the window starts. */
  const agyWorkPlan = path.join(home, '.gemini', 'config', 'plugins', 'agent-work-plan');
  /* The workspace folder is the first window's: what is made in it here is taken away at the end. */
  const wsClaude = path.join(prof.folder, '.claude');
  const hadClaude = fs.existsSync(wsClaude);
  const wsSkill = path.join(wsClaude, 'skills', 'at-build');
  put(path.join(wsSkill, 'SKILL.md'), fm('at-build', 'Builds the project'));

  let w = null;
  try {
    w = await prof.start();
    const { exec, viaUi } = helpers(w.call);
    const page = w.page;
    /* The rows of the view as drawn: label, description and level. */
    const rows = () => page.evaluate(() => {
      const box = [...document.querySelectorAll('.pane')].find((p) => { const h = p.querySelector(':scope > .pane-header'); return h && (h.getAttribute('aria-label') || '').startsWith('Agent Files'); });
      if (!box || !box.offsetParent) return null;
      return [...box.querySelectorAll('.monaco-list-row')].map((r) => ({ title: ((r.querySelector('.label-name') || {}).textContent || '').trim(),
        description: ((r.querySelector('.label-description') || {}).textContent || '').trim(), level: Number(r.getAttribute('aria-level')),
        expanded: r.getAttribute('aria-expanded') })).filter((r) => r.title);
    }).catch(() => null);
    const rowLoc = (title) => page.locator(`${PANE} .monaco-list-row`)
      .filter({ has: page.locator('.label-name', { hasText: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) }).first();
    const rowNamed = async (title, ms = 10000) => until(async () => (await rows() || []).find((r) => r.title === title) || null, ms, 250);
    /* Expands folder row `title` when it is not, clicking it again while it stays closed: a click that lands as the view
       draws itself again, as it does when it is shown, goes to a row that is no longer there. */
    const expand = async (title) => {
      for (let i = 0; i < 3; i++) {
        const r = await rowNamed(title);
        if (!r || r.expanded !== 'false') return;
        await rowLoc(title).click().catch(() => {});
        if (await until(async () => ((await rowNamed(title, 1000)) || {}).expanded === 'true' || null, 3000, 200)) return;
      }
    };
    /* The quick input's words and its box's placeholder, where a pick's placeHolder goes. */
    const quick = () => page.evaluate(() => {
      const q = [...document.querySelectorAll('.quick-input-widget')].find((e) => e.offsetParent);
      const input = q && q.querySelector('input');
      return q ? `${q.innerText} ${(input && input.getAttribute('placeholder')) || ''}` : null;
    }).catch(() => null);
    /* Types `value` into the quick input once it shows `prompt`, and presses Enter. */
    const answer = async (value, prompt) => {
      const open = await until(async () => { const q = await quick(); return q !== null && prompt.test(q) ? q : null; }, 10000, 200);
      if (!open) return false;
      await page.fill('.quick-input-widget input', value);
      await sleep(300);
      await page.keyboard.press('Enter');
      await sleep(300);
      return true;
    };
    const dialog = () => page.evaluate(() => {
      const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent);
      return b ? { text: b.innerText, buttons: [...b.querySelectorAll('.monaco-button')].map((x) => x.textContent.trim()).filter(Boolean) } : null;
    }).catch(() => null);
    const press = (label) => page.locator('.monaco-dialog-box .monaco-button', { hasText: label }).first().click().catch(() => {});
    const toast = (re) => until(() => page.evaluate((src) => {
      const r = new RegExp(src);
      return [...document.querySelectorAll('.notifications-toasts .notification-toast, .notification-list-item')].map((e) => e.innerText).find((x) => r.test(x)) || null;
    }, re.source).catch(() => null), 10000, 250);
    const tabs = () => w.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.input && x.input.uri ? x.input.uri.fsPath : "");').catch(() => []);
    const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

    // AF1. No activity bar entry of its own; a closed section of the Agent Tower side bar, below the Work plan's.
    const icons = () => page.evaluate(() => [...document.querySelectorAll('.activitybar .action-item .action-label')].map((a) => {
      const s = getComputedStyle(a);
      return { label: a.getAttribute('aria-label') || '', mask: s.maskImage || s.webkitMaskImage || '' };
    })).catch(() => null);
    const bar = await until(async () => { const a = await icons(); return a && a.some((x) => /^Agent Tower(?! - )/.test(x.label)) ? a : null; }, 30000, 300);
    check(!!bar && !bar.some((x) => /Agent Files/.test(x.label) || /agent-files\.svg/.test(x.mask)),
      `${NAME}: the activity bar has the Agent Tower entry and none of the Agent Files view's own`, bar);
    const sections = () => page.evaluate((sel) => {
      const box = document.querySelector(sel);
      return box && box.offsetParent ? [...box.querySelectorAll('.pane > .pane-header')].map((h) => ({ label: h.getAttribute('aria-label') || '', expanded: h.getAttribute('aria-expanded') })) : null;
    }, TOWER).catch(() => null);
    await exec('workbench.view.extension.agentTower');
    const closed = await until(async () => { const s = await sections(); return s && s.length === 2 && /^Work plan/.test(s[0].label) && /^Agent Files/.test(s[1].label) ? s : null; }, 15000, 300);
    check(!!closed && closed[1].expanded === 'false', `${NAME}: the Agent Tower side bar has the Work plan's section and below it the Agent Files view's, closed at first`, closed || await sections());
    await page.mouse.move(2, 300).catch(() => {});
    await shot('agent-files-01-in-agent-tower', { on: page, part: SIDEBAR, features: ['agent-files'],
      expect: 'The side bar titled AGENT TOWER with two sections: WORK PLAN, open (its rows or a line saying there is no work plan for the conversation in front), and below it AGENT FILES, closed, with its arrow pointing right and nothing under its header.' });

    // AF2. The three groups, the folders and a hover.
    /* A section opened for the first time gets VS Code's smallest height, too short for the tree to draw every row,
       until the user drags its edge; with the Work plan's section closed, the Agent Files section has the side bar's
       height. */
    await page.locator(`${TOWER} .pane:has(> .pane-header[aria-label^="Work plan"]) > .pane-header[aria-expanded="true"]`).first().click({ timeout: 5000 }).catch(() => {});
    await sleep(300);
    await exec('agentTower.agentFiles.focus');
    const groups = await until(async () => { const r = await rows(); return r && ['User', 'Workspace', 'Plugins'].every((g) => r.some((x) => x.title === g && x.level === 1)) ? r : null; }, 20000, 300);
    check(!!groups, `${NAME}: the view lists three groups, User, Workspace and Plugins`, groups || await rows());
    check(((await sections()) || [])[1] && (await sections())[1].expanded === 'true', `${NAME}: focusing the view opens its section`, await sections());
    /* The plugin rows, level 2 under Plugins as the folders are under User: title and description. agent-work-plan has a
       row for each agent it is installed for. */
    const pluginsOf = (r) => (r || []).filter((x) => x.level === 2 && (x.title === 'agent-work-plan' || x.title === 'at-tools')).map((x) => `${x.title} (${x.description})`).sort();
    const pluginsWanted = () => ['agent-work-plan (Claude Code)', 'at-tools (Antigravity)', ...(fs.existsSync(agyWorkPlan) ? ['agent-work-plan (Antigravity)'] : [])].sort();
    const plugins = await until(async () => { const got = pluginsOf(await rows()); return JSON.stringify(got) === JSON.stringify(pluginsWanted()) ? got : null; }, 20000, 300);
    check(!!plugins, `${NAME}: under Plugins each plugin is described by its agent: agent-work-plan as Claude Code registered it says Claude Code, those in ~/.gemini/config/plugins say Antigravity, one row each`,
      { got: pluginsOf(await rows()), wanted: pluginsWanted() });
    if (!fs.existsSync(agyWorkPlan)) console.log(`  note  ${NAME}: Agent Tower did not install its Antigravity copy here; agent-work-plan has the Claude Code row only`);
    const at =(...p) => path.join('~', ...p);
    const shared = await rowNamed(at('.agents', 'skills'));
    check(!!shared && ['Codex', 'Antigravity', 'OpenCode'].every((a) => shared.description.includes(a)), `${NAME}: ~/.agents/skills is described by the three agents that read it`, shared);
    const claudeSkills = await rowNamed(at('.claude', 'skills'));
    check(!!claudeSkills && claudeSkills.description.includes('Claude Code') && claudeSkills.description.includes('OpenCode'), `${NAME}: ~/.claude/skills by Claude Code and OpenCode`, claudeSkills);
    if (linked) {
      const link = await rowNamed(at('.gemini', 'skills'));
      check(!!link && link.description.includes(`→ ${at('shelf', 'skills')}`), `${NAME}: a folder that is a link says where it points`, link);
    }
    await expand(at('.claude', 'skills'));
    await expand(at('.agents', 'skills'));
    await expand(at('.claude', 'rules'));
    await expand(path.join('.claude', 'skills'));
    await expand('at-tools');
    await sleep(300);
    /* The plugin's skills folder: the row after at-tools. Agent Tower's own work plan plugin may be listed too. */
    const plugRows = await rows() || [];
    const toolsAt = plugRows.findIndex((r) => r.title === 'at-tools');
    const skillsRow = toolsAt >= 0 && plugRows[toolsAt + 1] && plugRows[toolsAt + 1].title === 'skills' ? toolsAt + 1 : -1;
    if (skillsRow >= 0) { await page.locator(`${PANE} .monaco-list-row`).nth(skillsRow).click().catch(() => {}); await sleep(300); }
    const listed = await rows();
    check(!!listed && ['at-summarize', 'at-shared', 'at-style.md', 'at-deploy-check', 'at-build'].every((n) => listed.some((r) => r.title === n)),
      `${NAME}: the skills, the rule, the workspace's skill and the plugin's skill are listed under their folders`, listed);
    await rowLoc('at-summarize').hover().catch(() => {});
    const hover = await until(() => page.evaluate(() => { const h = [...document.querySelectorAll('.monaco-hover, .workbench-hover')].find((e) => e.offsetParent && e.innerText.trim()); return h ? h.innerText : null; }).catch(() => null), 8000, 250);
    check(!!hover && hover.includes('Summarizes the day\'s changes'), `${NAME}: a skill's hover gives the description in its front matter`, hover);
    await page.mouse.move(2, 300).catch(() => {});
    await shot('agent-files-02-sidebar', { on: page, part: SIDEBAR, features: ['agent-files'],
      expect: 'The side bar titled AGENT TOWER, with the closed WORK PLAN section header at the top and the open AGENT FILES section below it, whose header may show buttons for a new folder, a new file and refresh at its right. In AGENT FILES, three groups: User (described ~), Workspace and Plugins. Under User, folders named by their paths from ~, such as ~/.claude/skills described "Claude Code, OpenCode", ~/.agents/skills described with Codex, Antigravity and OpenCode, and ~/.gemini/skills described "Antigravity → ~/shelf/skills"; some folders are open, showing skills with a book icon (at-summarize, at-shared) and a rule file at-style.md. Under Plugins, agent-work-plan described "Claude Code", agent-work-plan described "Antigravity" (Agent Tower\'s own copy for each agent), and at-tools (Antigravity) open with its skill at-deploy-check. No error.' });

    // AF3. New Skill from the title bar, New Rule on the rules folder.
    const making = exec('agentTower.agentFiles.newSkill');
    const picked = await answer(at('.claude', 'skills'), /The skills folder of the new skill/);
    const named = picked && await answer('at-notes', /The skill's name/);
    const described = named && await answer('Keeps the notes of a meeting', /What the skill does/);
    const madeSkill = await making.catch((e) => String(e));
    const made = path.join(skills, 'at-notes', 'SKILL.md');
    const text = fs.existsSync(made) ? fs.readFileSync(made, 'utf8') : '';
    check(madeSkill === 'made' && /^name: at-notes$/m.test(text) && /^description: Keeps the notes of a meeting$/m.test(text),
      `${NAME}: New Skill picks the folder, asks the name and the description, and makes a SKILL.md with both`, { madeSkill, picked, named, described, text });
    check(!!await until(async () => (await tabs()).some((f) => f && same(f, made)) || null, 10000, 300), `${NAME}: and opens it`, await tabs());
    check(!!await rowNamed('at-notes'), `${NAME}: and lists it at once`, await rows());
    const ruling = exec('agentTower.agentFiles.newRule', { path: rules });
    await answer('at-review', /The rule's file name/);
    const ruled = await ruling.catch((e) => String(e));
    check(ruled === 'made' && fs.existsSync(path.join(rules, 'at-review.md')), `${NAME}: New Rule on the rules folder makes the rule there`, ruled);

    // AF4. Rename and Delete.
    const renaming = exec('agentTower.agentFiles.rename', { path: path.dirname(made) });
    await answer('at-minutes', /The skill's new name/);
    const renamed = await renaming.catch((e) => String(e));
    const moved = path.join(skills, 'at-minutes', 'SKILL.md');
    check(renamed === 'renamed' && !fs.existsSync(path.dirname(made)) && fs.existsSync(moved) && /^name: at-minutes$/m.test(fs.readFileSync(moved, 'utf8')),
      `${NAME}: Rename on the skill renames its folder and the name in its SKILL.md`, renamed);
    let deleting = exec('agentTower.agentFiles.delete', { path: path.dirname(moved) });
    const asked = await until(dialog, 10000, 200);
    check(!!asked && asked.text.includes('Delete the skill at-minutes?') && asked.buttons.includes('Move to Trash') && asked.buttons.includes('Cancel'),
      `${NAME}: Delete asks first, with Move to Trash and Cancel`, asked);
    if (asked) {
      await shot('agent-files-03-delete', { on: page, features: ['agent-files'],
        expect: 'A modal dialog: "Delete the skill at-minutes?", under it the path of its folder ending "and everything in it goes to the trash.", with the buttons Move to Trash and Cancel.' });
    }
    await press('Cancel');
    const cancelled = await deleting.catch((e) => String(e));
    check(cancelled === 'cancelled' && fs.existsSync(moved), `${NAME}: Cancel keeps it`, cancelled);
    deleting = exec('agentTower.agentFiles.delete', { path: path.dirname(moved) });
    await until(dialog, 10000, 200);
    await press('Move to Trash');
    const deleted = await deleting.catch((e) => String(e));
    check((deleted === 'trashed' || deleted === 'ownTrash') && !fs.existsSync(path.dirname(moved)), `${NAME}: Move to Trash takes it away into a trash`, deleted);
    console.log(`  note  ${NAME}: the skill went to ${deleted === 'trashed' ? 'the system\'s trash' : deleted === 'ownTrash' ? 'Agent Tower\'s trash, the system having none here' : deleted}`);

    // AF5. The plugin's skill, Copy Path, Refresh.
    await viaUi('agentTower.agentFiles.open', () => rowLoc('at-deploy-check').click());
    const note = await toast(/installed by the plugin at-tools: a plugin update overwrites it\./);
    check(!!note && !!await until(async () => (await tabs()).some((f) => f && same(f, pluginSkill)) || null, 10000, 300),
      `${NAME}: opening the plugin's skill opens it and says the plugin installed it and an update overwrites it`, note);
    if (note) await shot('agent-files-04-plugin-note', { on: page, features: ['agent-files'],
      expect: 'The SKILL.md of at-deploy-check open in an editor tab, and a notice at the bottom right that starts with a time in brackets and says "at-deploy-check was installed by the plugin at-tools: a plugin update overwrites it."' });
    const copied = await exec('agentTower.agentFiles.copyPath', { path: path.join(skills, 'at-summarize') }).catch((e) => String(e));
    const clip = await w.call('return vscode.env.clipboard.readText();').catch(() => '');
    check(copied === 'copied' && same(clip, path.join(skills, 'at-summarize', 'SKILL.md')), `${NAME}: Copy Path copies the path of what the row opens`, { copied, clip });
    put(path.join(skills, 'at-later', 'SKILL.md'), fm('at-later', 'Made on disk'));
    await sleep(500);
    const before = await rowNamed('at-later', 1000);
    /* The view's title bar buttons are on its section's header, shown while the pointer is over the section. */
    await page.locator(`${PANE} > .pane-header`).first().hover({ timeout: 3000 }).catch(() => {});
    await viaUi('agentTower.agentFiles.refresh', () => page.locator(`${PANE} > .pane-header .action-label[aria-label="Refresh"]`).first().click({ timeout: 5000 }).catch(() => exec('agentTower.agentFiles.refresh')));
    check(!before && !!await rowNamed('at-later'), `${NAME}: a skill made on disk since is listed after Refresh, not before`, await rows());

    // AF6. Moved on its own, it has its book icon; its place is kept across a reload; Reset View Locations puts it back.
    await exec('agentTower.agentFiles.focus');
    await sleep(300);
    const moving = exec('workbench.action.moveFocusedView', VIEW).catch((e) => String(e));
    const movedTo = await answer('New Side Bar Entry', /Select a Destination for the View/);
    await moving;
    const ownEntry = async () => ((await icons()) || []).find((x) => /agent-files\.svg/.test(x.mask)) || null;
    const movedEntry = await until(ownEntry, 10000, 300);
    check(movedTo && !!movedEntry && /^Agent Files/.test(movedEntry.label), `${NAME}: moved on its own to a new side bar entry, the view's entry is its own book icon, images/agent-files.svg, titled Agent Files`, { movedTo, movedEntry, bar: await icons() });
    await exec('workbench.view.extension.agentTower');
    const planAlone = await until(async () => { const s = await sections(); return s && s.length === 1 && /^Work plan/.test(s[0].label) ? s : null; }, 10000, 300);
    check(!!planAlone, `${NAME}: and the Agent Tower side bar has the Work plan alone`, await sections());
    if (movedEntry) {
      await page.hover(`.activitybar .action-item .action-label[aria-label^="${movedEntry.label.replace(/"/g, '\\"')}"]`, { timeout: 3000 }).catch(() => {});
      await shot('agent-files-06-moved', { on: page, part: '#workbench\\.parts\\.activitybar', features: ['agent-files'],
        expect: 'The activity bar on the left. Below the Agent Tower - Conversations icon (a box over two boxes) and the Agent Tower list icon is the book icon: two books standing and a third leaning on them, drawn as large as the icons above it. The pointer is on it, and a label beside it may say Agent Files.' });
    }
    check(!!await w.reload(), `${NAME}: the window reloads`);
    const kept = await until(ownEntry, 30000, 300);
    await exec('workbench.view.extension.agentTower');
    const keptAlone = await until(async () => { const s = await sections(); return s && s.length === 1 && /^Work plan/.test(s[0].label) ? s : null; }, 15000, 300);
    check(!!kept && !!keptAlone, `${NAME}: after the reload the view is still in its own entry, kept by its id, and not back in the Agent Tower side bar`, { kept, sections: await sections() });
    await exec('workbench.action.resetViewLocations');
    const back = await until(async () => { const s = await sections(); return s && s.length === 2 && /^Agent Files/.test(s[1].label) && !await ownEntry() ? s : null; }, 15000, 300);
    check(!!back, `${NAME}: Reset View Locations puts it back below the Work plan, and its own entry goes`, { sections: await sections(), bar: await icons() });
  } finally {
    if (w) await w.close().catch(() => {});
    prof.logs();
    fs.rmSync(wsSkill, { recursive: true, force: true });
    if (!hadClaude) fs.rmSync(wsClaude, { recursive: true, force: true });
  }
}

module.exports = { run };
