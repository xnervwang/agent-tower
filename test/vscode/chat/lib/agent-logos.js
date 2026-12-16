// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agents' logos outside the chat tabs, for test/vscode/chat/run.js on the fake backend, in a window of its own on a
 * home of its own with Agent Tower alone (settings() is what its settings file holds): a Claude Code conversation runs
 * on the stand-in claude program (helper/claude-stand-in.js) and a Codex one on the stand-in app-server
 * (test/fake-codex-app-server.js), each its agent's only channel, beside an OpenCode conversation on the fake backend.
 * In a light and a dark theme: the session list's rows and its New bar's agent menu, the Conversations view's rows,
 * the history list of a chat page, the empty pages of a new Claude Code and a new Codex conversation with the folder's
 * latest conversations under the wordmark, and the editor title bar's buttons while the Agent Tower button opens a tab
 * and while it opens the sidebar. Every one of them draws the agents' official logos packed with Agent Tower
 * (chat/src/host/logo.js logoFiles); the title bar's Codex button draws Codex's logo in one colour and the Agent Tower
 * button Agent Tower's own icon.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CHAT_ROOT = path.join(ROOT, 'chat');
const { logoFiles } = require(path.join(CHAT_ROOT, 'src', 'host', 'logo.js'));
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CODEX_STAND_IN = path.join(ROOT, 'test', 'fake-codex-app-server.js');
/* What the stand-in app-server adds for this step: the folder's threads in its list, and their names. */
const CODEX_LIST = path.join(__dirname, '..', 'helper', 'codex-folder-list.js');
const VIEW = 'agentTower.chat.chat';
const SIDEBAR = '#workbench\\.parts\\.sidebar';
const PANEL = '#workbench\\.parts\\.panel';
const EDITOR = '#workbench\\.parts\\.editor';
/* The tab row of the editor group in front, with that group's title bar buttons at its right end. */
const TAB_ROW = '#workbench\\.parts\\.editor .editor-group-container.active .tabs-and-actions-container';
const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern' };
const AGENTS = ['claude', 'codex', 'opencode'];
const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
const TITLES = { claude: 'Claude Code chat', codex: 'Codex chat', opencode: 'OpenCode chat' };
/* Each conversation's first message; the stand-ins answer any message. */
const ASKS = { claude: 'Look around the project.', codex: 'Say hello.', opencode: 'Say: Ready.' };
/* The sources' ids in the session list: the chat's own source is 'opencode' or, before Agent Tower reads that id,
   'opencode-plus' (chat/src/host/source-id.js). */
const SOURCE = { claude: ['claude-code'], codex: ['codex'], opencode: ['opencode', 'opencode-plus'] };
/* A drawing's path data, by which a picture of it is told. */
const CLAUDE_PATH = /<path d="([^"]+)"/.exec(fs.readFileSync(path.join(CHAT_ROOT, 'images', 'logos', 'claude.svg'), 'utf8'))[1];
const CODEX_PATH = /<path\s+d="([^"]+)"/.exec(fs.readFileSync(path.join(CHAT_ROOT, 'images', 'logos', 'codex.svg'), 'utf8'))[1];

/* The data: URI the session list and the history list draw a packed logo file with (src/session-list-view.js logoUri). */
const uriOf = (file) => `data:image/svg+xml;base64,${Buffer.from(fs.readFileSync(file, 'utf8').replace(/<script\b[\s\S]*?<\/script>/gi, ''), 'utf8').toString('base64')}`;
/* Each agent's logo as those lists draw it, by theme. */
const WANT = Object.fromEntries(AGENTS.map((a) => { const f = logoFiles(CHAT_ROOT, a); return [a, { light: uriOf(f.light), dark: uriOf(f.dark) }]; }));
const agentOf = (source) => AGENTS.find((a) => SOURCE[a].includes(source)) || '';

/* What the window's settings file holds for this step: the stand-ins as the agents' channels, and no Learn Claude Code
   on a Claude Code page's empty page, which would take the place of the latest conversations there. `root` is the
   run's folder, for the stand-ins' logs. */
function settings(root) {
  return {
    'agentTower.chat.claude.channels': [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: path.join(root, 'logos-claude.jsonl') } }],
    'agentTower.chat.codex.channels': [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(root, 'logos-codex.jsonl'), FAKE_CODEX_EXTRA: CODEX_LIST } }],
    'agentTower.chat.hideOnboarding': true,
  };
}

/* What a chat page shows of its empty view: its agent, the wordmark's mark, and the rows under it with their marks. */
function readEmpty() {
  const mark = document.querySelector('#welcome .wordmark-mark');
  const shown = (e) => !!e && getComputedStyle(e).display !== 'none';
  const drawn = (svg) => (svg ? [...svg.querySelectorAll(':scope > svg')].filter(shown).map((s) => s.innerHTML) : []);
  return { agent: document.body.dataset.agent || '', light: document.body.classList.contains('vscode-light'),
    mark: mark ? mark.innerHTML : '', markShown: drawn(mark),
    rows: [...document.querySelectorAll('#recent .recent-row')].map((r) => { const m = r.querySelector('.recent-mark');
      return { agent: m ? m.getAttribute('data-agent') : '', title: (r.querySelector('.recent-title') || {}).textContent || '', drawn: drawn(m) }; }) };
}

/*
 * t: { check, shot, until, sleep, window, folder }: `window` is this step's own window ({ page, call, ext, close }), on
 * `folder`.
 */
async function run(t) {
  const { check, shot, until, sleep, window: w, folder } = t;
  const { page, call, ext } = w;
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], label: x.label, active: x.isActive }));`);
  const theme = async (which) => {
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
    await until(() => page.evaluate((l) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(l ? 'vs' : 'vs-dark'); }, which === 'light'), 10000);
    await sleep(600);
  };
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const snapshot = (id) => ext('return api.test.snapshot(arg);', id).catch(() => null);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  /* The frame, of whichever webview, for which `test(arg)` holds. */
  const frameWith = (test, arg, ms = 30000) => until(async () => {
    for (const f of page.frames()) { try { if (await f.evaluate(test, arg)) return f; } catch (_) { /* not ready */ } }
    return null;
  }, ms);
  /* The chat page of conversation `id`. */
  const pageOf = (id) => frameWith((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id);
  const ids = {};
  const made = [];
  try {
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted };`, folder);
    check(!!trust && trust.trusted, 'logos: the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const officials = await call('return ["anthropic.claude-code", "openai.chatgpt"].filter((id) => !!vscode.extensions.getExtension(id));');
    check(Array.isArray(officials) && !officials.length, 'logos: neither Claude Code\'s nor Codex\'s official extension is installed in this window', officials);
    await clear();

    // AL1. A conversation of each agent, each with its first message answered, renamed after its agent.
    for (const [agent, command] of [['opencode', 'newOpenCodeConversation'], ['claude', 'newClaudeConversation'], ['codex', 'newCodexConversation']]) {
      const known = ((await tabs()) || []).map((x) => x.id);
      await call(`return vscode.commands.executeCommand("agentTower.chat.${command}");`);
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `logos: New ${NAMES[agent]} Conversation opens a tab of its own`, await tabs())) return;
      ids[agent] = id;
      made.push(id);
      const f = await pageOf(id);
      const said = f ? await f.evaluate(() => document.body.dataset.agent || '') : '';
      check(said === NAMES[agent], `logos: its chat page is a ${NAMES[agent]} conversation's`, said);
      /* The message typed in the page's box and sent with Enter, as the user sends it. A new Codex conversation takes
         the id of the thread Codex starts for it with its first message, so the tab in front is read again. */
      if (f) { await f.fill('#input', ASKS[agent]); await f.press('#input', 'Enter'); }
      const answered = await until(async () => {
        const x = ((await tabs()) || []).find((y) => y.active);
        const s = x ? await snapshot(x.id) : null;
        return s && s.activity === 'stopped' && Number(s.lastReplyAt) > 0 ? { id: x.id, s } : null;
      }, 60000, 500);
      check(!!answered, `logos: the ${NAMES[agent]} conversation's first message is answered`, { tabs: await tabs(), snapshot: await snapshot(id) });
      if (answered && answered.id !== id) { ids[agent] = answered.id; made.push(answered.id); }
      await ext('return api.test.rename(arg.id, arg.title);', { id: ids[agent], title: TITLES[agent] }).catch(() => false);
    }
    await clear();

    // AL2. The session list: each agent's row starts with its packed logo, and so does each agent of the New bar's menu.
    await call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;');
    const sl = await frameWith(() => !!document.querySelector('.sl-root .sl-new'));
    if (!check(!!sl, 'logos: the session list shows')) return;
    const readRows = () => sl.evaluate(() => [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].map((r) => {
      let key = [];
      try { key = JSON.parse(r.dataset.key || '[]'); } catch (_) { /* none */ }
      const img = r.querySelector('img.sl-logo-img');
      return { source: key[0] || '', id: key[1] || '', title: (r.querySelector('.sl-title') || {}).textContent || '', src: img ? img.getAttribute('src') || '' : '' };
    }));
    const away = async () => { await page.mouse.move(5, 5); await sleep(300); };
    for (const which of ['light', 'dark']) {
      await theme(which);
      await until(() => sl.evaluate((l) => document.body.classList.contains(l ? 'vscode-light' : 'vscode-dark'), which === 'light'), 15000);
      const rows = await until(async () => {
        const r = await readRows().catch(() => null);
        return r && AGENTS.every((a) => r.some((x) => x.id === ids[a] && x.src === WANT[a][which])) ? r : null;
      }, 30000);
      const seen = rows || await readRows().catch(() => []);
      check(!!rows, `logos, ${which} theme: the session list's row of each agent's conversation starts with that agent's official logo packed with Agent Tower`,
        seen.map((x) => ({ agent: agentOf(x.source), title: x.title, logo: AGENTS.find((a) => WANT[a][which] === x.src) || (x.src ? 'another image' : 'none') })));
      const titles = AGENTS.map((a) => (seen.find((x) => x.id === ids[a]) || {}).title || TITLES[a]);
      await away();
      await clear();
      if (which === 'light') {
        await shot('agent-logos-01-list-light', { on: page, part: SIDEBAR, features: ['agent logos'],
          expect: `Agent Tower's session list in the side bar, in a light theme, with the conversations "${titles.join('", "')}" among its rows, each a Claude Code, Codex and OpenCode conversation in that order of the titles. The Claude Code row starts with Claude Code's logo, an orange starburst of rays; the Codex row with Codex's logo, a knot of six interlaced loops, in black; the OpenCode row with OpenCode's logo, an upright rectangular frame with the lower two thirds of its inside filled faintly, near black. No row of the three starts with a rounded box holding ">_", with curly braces round a dot, or with a letter in a circle. The New bar at the top starts with the logo of the agent a new conversation starts with.` });
      } else {
        await shot('agent-logos-02-list-dark', { on: page, part: SIDEBAR, features: ['agent logos'],
          expect: `The same session list in a dark theme: the Claude Code row "${titles[0]}" still starts with the orange starburst, the Codex row "${titles[1]}" with the knot of interlaced loops now in white, and the OpenCode row "${titles[2]}" with the upright frame, now near white. Each logo is clear on the dark background, and none is a rounded box with ">_" or curly braces round a dot.` });
      }
      await sl.locator('.sl-new-agent').click();
      const menu = await until(() => sl.evaluate(() => {
        const b = document.querySelector('.sl-ctx:not(.sl-ctx-sub)');
        return b ? [...b.querySelectorAll('.sl-ctx-item')].map((x) => { const img = x.querySelector('img.sl-logo-img'); return { label: x.textContent.trim(), src: img ? img.getAttribute('src') || '' : '' }; }) : null;
      }), 5000);
      const byAgent = (a) => (menu || []).find((x) => x.label.startsWith(NAMES[a]) || (a === 'opencode' && /OpenCode|Agent Tower/.test(x.label)));
      check(!!menu && AGENTS.every((a) => { const x = byAgent(a); return x && x.src === WANT[a][which]; }),
        `logos, ${which} theme: the New bar's agent menu lists Claude Code, Codex and OpenCode each with its packed official logo`,
        (menu || []).map((x) => ({ label: x.label, logo: AGENTS.find((a) => WANT[a][which] === x.src) || (x.src ? 'another image' : 'none') })));
      if (which === 'light') {
        await shot('agent-logos-03-new-menu-light', { on: page, part: SIDEBAR, features: ['agent logos'],
          expect: 'The session list in a light theme with the New bar\'s agent menu open under its agent button: one item for each agent, Claude Code with the orange starburst, Codex with the knot of interlaced loops in black and OpenCode (it may be named after Agent Tower) with the upright frame, near black, each logo before its name, all three the same size.' });
      } else {
        await shot('agent-logos-04-new-menu-dark', { on: page, part: SIDEBAR, features: ['agent logos'],
          expect: 'The same menu in a dark theme: Claude Code\'s orange starburst, Codex\'s knot now in white and OpenCode\'s frame near white, each clear on the dark menu.' });
      }
      for (let i = 0; i < 3 && await sl.evaluate(() => !!document.querySelector('.sl-ctx')); i++) await page.keyboard.press('Escape');
      await away();
    }

    // AL3. The Conversations view: each conversation's row has its agent's packed logo, as the view draws it with the
    // dot of its activity (none once stopped).
    await call('await vscode.commands.executeCommand("agentTower.conversations.focus"); return true;').catch(() => {});
    const treeIcons = () => page.evaluate(() => [...document.querySelectorAll('#workbench\\.parts\\.panel .monaco-list-row')].map((r) => {
      const i = r.querySelector('.custom-view-tree-node-item-icon');
      return { label: ((r.querySelector('.label-name') || {}).textContent || '').trim(), image: i ? getComputedStyle(i).backgroundImage : '' };
    }));
    /* The file a tree icon's background-image names, read: its drawing. */
    const drawingOf = (image) => {
      const m = /url\("?vscode-file:\/\/vscode-app([^")]+)"?\)/.exec(image || '') || /url\("?file:\/\/([^")]+)"?\)/.exec(image || '');
      if (!m) return '';
      try { return fs.readFileSync(decodeURIComponent(m[1].split('?')[0]), 'utf8'); } catch (_) { return ''; }
    };
    for (const which of ['light', 'dark']) {
      await theme(which);
      const icons = await until(async () => {
        const r = await treeIcons().catch(() => null);
        if (!r) return null;
        const drawn = r.map((x) => drawingOf(x.image));
        return drawn.some((d) => d.includes(CLAUDE_PATH)) && drawn.some((d) => d.includes(`d="${CODEX_PATH}"`) && d.includes(which === 'light' ? 'fill="black"' : 'fill="white"')) ? r : null;
      }, 20000);
      check(!!icons, `logos, ${which} theme: the Conversations view's rows draw Claude Code's and Codex's packed logos${which === 'light' ? ', Codex\'s in black' : ', Codex\'s in white'}`,
        (icons || await treeIcons().catch(() => [])).map((x) => ({ label: x.label, image: String(x.image).slice(-80) })));
      await away();
      await clear();
      if (which === 'light') {
        await shot('agent-logos-05-conversations-light', { on: page, part: PANEL, features: ['agent logos'],
          expect: `Agent Tower's Conversations view in the panel at the bottom, in a light theme: among its rows the conversations "${TITLES.claude}", "${TITLES.codex}" and "${TITLES.opencode}" (the titles may be cut short or be the first messages), each row starting with its agent's logo: Claude Code's orange starburst, Codex's knot of interlaced loops in black, OpenCode's upright frame near black. None has an activity dot, as all three have stopped. No row starts with a rounded box holding ">_" or with curly braces round a dot.` });
      } else {
        await shot('agent-logos-06-conversations-dark', { on: page, part: PANEL, features: ['agent logos'],
          expect: 'The same Conversations view in a dark theme: the orange starburst, Codex\'s knot now in white and OpenCode\'s frame near white, each clear on the dark panel, with no activity dot.' });
      }
    }
    await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});

    // AL4. The history list, in the chat sidebar's page as Session History opens it: each row starts with its agent's
    // packed logo.
    const side = await ext('return api.test.sidebar();').catch(() => null);
    const sidePart = side && side.viewId === 'agentTower.chat.sidebarSecondary' ? '#workbench\\.parts\\.auxiliarybar' : SIDEBAR;
    const listOpen = () => { const b = document.querySelector('.hl-root'); return !!b && !b.hidden; };
    const readHistory = (f) => f.evaluate(() => {
      const box = document.querySelector('.hl-root');
      if (!box || box.hidden) return null;
      return [...box.querySelectorAll('.sl-row')].map((r) => { const img = r.querySelector('img.sl-logo-img');
        return { title: (r.querySelector('.sl-title') || {}).textContent || '', src: img ? img.getAttribute('src') || '' : '' }; });
    });
    for (const which of ['light', 'dark']) {
      await theme(which);
      await call('return vscode.commands.executeCommand("agentTower.chat.showHistory");').catch(() => {});
      const hf = await frameWith(listOpen, undefined, 15000);
      const hist = hf ? await until(async () => {
        const r = await readHistory(hf).catch(() => null);
        return r && AGENTS.every((a) => r.some((x) => x.src === WANT[a][which])) ? r : null;
      }, 20000) : null;
      check(!!hist, `logos, ${which} theme: the history list draws each agent's conversation with its packed logo`,
        (hist || (hf ? await readHistory(hf).catch(() => null) : null) || []).map((x) => ({ title: x.title, logo: AGENTS.find((a) => WANT[a][which] === x.src) || (x.src ? 'another image' : 'none') })));
      await page.mouse.move(5, 5);
      await clear();
      if (which === 'light') {
        await shot('agent-logos-07-history-light', { on: page, part: sidePart, features: ['agent logos'],
          expect: 'The chat sidebar in a light theme with its history list open at its top: a search field reading "Search conversations", a line counting what runs, and rows for the conversations of the folder, one of Claude Code, one of Codex and one of OpenCode among them (titled after their agents or with their first messages). The Claude Code row starts with the orange starburst, the Codex row with the knot of interlaced loops in black, the OpenCode row with the upright frame, near black. No row starts with ">_" in a rounded box or with curly braces round a dot.' });
      } else {
        await shot('agent-logos-08-history-dark', { on: page, part: sidePart, features: ['agent logos'],
          expect: 'The same history list in a dark theme: the orange starburst, Codex\'s knot now in white and OpenCode\'s frame near white, each clear on the dark list.' });
      }
      await call('return vscode.commands.executeCommand("agentTower.chat.hideHistory");').catch(() => {});
      if (hf) await until(async () => !(await hf.evaluate(listOpen).catch(() => false)) || null, 5000);
    }
    await call('await vscode.commands.executeCommand("workbench.action.closeSidebar"); await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});

    // AL5. A new Claude Code and a new Codex conversation's empty pages: the wordmark's mark is the agent's packed logo,
    // and each of the latest conversations under it starts with its agent's.
    const wantMark = { claude: CLAUDE_PATH, codex: `d="${CODEX_PATH}"`, opencode: 'M180 60H60V240H180V60ZM240 300H0V0H240V300Z' };
    const AGENT_OF = { 'Claude Code': 'claude', Codex: 'codex', OpenCode: 'opencode' };
    for (const [agent, command] of [['claude', 'newClaudeConversation'], ['codex', 'newCodexConversation']]) {
      const known = ((await tabs()) || []).map((x) => x.id);
      await call(`return vscode.commands.executeCommand("agentTower.chat.${command}");`);
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `logos: another New ${NAMES[agent]} Conversation opens an empty page`)) continue;
      made.push(id);
      const f = await pageOf(id);
      if (!check(!!f, `logos: the new ${NAMES[agent]} conversation's page is drawn`)) continue;
      for (const which of ['light', 'dark']) {
        await theme(which);
        const empty = await until(async () => {
          const e = await f.evaluate(readEmpty).catch(() => null);
          const fill = which === 'light' ? 'fill="black"' : 'fill="white"';
          const ok = (a, drawn) => drawn.length === 1 && drawn[0].includes(wantMark[a]) && (a !== 'codex' || drawn[0].includes(fill));
          return e && e.light === (which === 'light') && ok(agent, e.markShown) && e.rows.length >= 3
            && e.rows.every((r) => ok(AGENT_OF[r.agent], r.drawn)) && new Set(e.rows.map((r) => r.agent)).size >= 3 ? e : null;
        }, 20000);
        const seen = empty || await f.evaluate(readEmpty).catch(() => null);
        check(!!empty, `logos, ${which} theme: a new ${NAMES[agent]} conversation's wordmark is its packed logo, and each of the latest conversations under it starts with its agent's, ${which === 'light' ? 'Codex\'s in black' : 'Codex\'s in white'}`,
          seen && { agent: seen.agent, mark: seen.markShown.map((d) => d.slice(0, 60)), rows: seen.rows.map((r) => ({ agent: r.agent, title: r.title, drawn: r.drawn.map((d) => d.slice(0, 60)) })) });
        const rows = seen ? seen.rows.map((r) => `"${r.title}" (${r.agent})`).join(', ') : '';
        const logo = agent === 'claude' ? 'the orange starburst of Claude Code\'s logo' : `the knot of six interlaced loops of Codex's logo, in ${which === 'light' ? 'black' : 'white'}`;
        await page.mouse.move(5, 5);
        await clear();
        const expect = `A new ${NAMES[agent]} conversation's chat tab in a ${which} theme, empty: in the middle the wordmark, ${logo} followed by "${NAMES[agent]}" in large serif letters; under it the folder's latest conversations, ${rows}, each row starting with its agent's logo (Claude Code's orange starburst, Codex's knot in ${which === 'light' ? 'black' : 'white'}, OpenCode's upright frame ${which === 'light' ? 'near black' : 'near white'}) and ending with how long ago. Nowhere a rounded box holding ">_" or curly braces round a dot. The message box is at the bottom.`;
        if (agent === 'claude' && which === 'light') await shot('agent-logos-09-claude-empty-light', { on: page, part: EDITOR, features: ['agent logos'], expect });
        else if (agent === 'claude') await shot('agent-logos-10-claude-empty-dark', { on: page, part: EDITOR, features: ['agent logos'], expect });
        else if (which === 'light') await shot('agent-logos-11-codex-empty-light', { on: page, part: EDITOR, features: ['agent logos'], expect });
        else await shot('agent-logos-12-codex-empty-dark', { on: page, part: EDITOR, features: ['agent logos'], expect });
      }
      await closeTab(id);
    }

    // AL6. The editor title bar of a text file: the Agent Tower button with Agent Tower's own icon and the Codex button
    // with Codex's logo in one colour, while the Agent Tower button opens a tab and while it opens the sidebar.
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await call('const d = await vscode.workspace.openTextDocument({ content: "A text file whose title bar has the buttons.\\n" }); await vscode.window.showTextDocument(d, { preview: false }); return true;');
    const iconOf = (label) => page.evaluate((l) => {
      const a = document.querySelector(`.editor-group-container.active .editor-actions .action-label[aria-label^="${l}"]`);
      return a ? getComputedStyle(a).backgroundImage || '' : null;
    }, label);
    const bars = [
      ['tab', 'Agent Tower: Open', 'New Codex Conversation in a Tab', 'editor-title'],
      ['sidebar', 'Open the Chat Sidebar', 'Open Codex Sidebar', 'editor-title'],
    ];
    for (const [where, ours, codex] of bars) {
      await setting('agentTower.chat.tabBarButton', where === 'tab' ? undefined : where);
      for (const which of ['light', 'dark']) {
        await theme(which);
        const icons = await until(async () => {
          const o = await iconOf(ours).catch(() => null), c = await iconOf(codex).catch(() => null);
          return o && c && o.includes(`editor-title-${which}.svg`) && c.includes(`editor-title-codex-${which}.svg`) ? { ours: o, codex: c } : null;
        }, 20000);
        check(!!icons, `logos, ${which} theme, the Agent Tower button opening ${where === 'tab' ? 'a tab' : 'the sidebar'}: ${ours} draws Agent Tower's icon and ${codex} Codex's logo, the files of the ${which} theme`,
          icons || { ours: await iconOf(ours).catch(() => null), codex: await iconOf(codex).catch(() => null) });
        await page.mouse.move(5, 5);
        await clear();
        const expect = `The tab row of a text file in a ${which} theme. At its right end, among the editor's own buttons (split editor, "..."), are two buttons this extension adds: "${ours}", drawn as Agent Tower's icon, three small circles one above another on the left joined by short lines, each with a long line to its right, like a list; and "${codex}", drawn as Codex's logo, a knot of six interlaced loops, filled in one colour. Both are ${which === 'light' ? 'dark grey' : 'light grey'} like the buttons beside them, about their size, and neither is an upright rectangular frame or curly braces round a dot.${where === 'tab' ? '' : ' They look as they do while the Agent Tower button opens a tab: the commands are others, their icons the same. Which command a button runs shows only in its hover, which is not open here; the step finds each button by that name.'}`;
        if (where === 'tab' && which === 'light') await shot('agent-logos-13-title-tab-light', { on: page, part: TAB_ROW, features: ['agent logos'], expect });
        else if (where === 'tab') await shot('agent-logos-14-title-tab-dark', { on: page, part: TAB_ROW, features: ['agent logos'], expect });
        else if (which === 'light') await shot('agent-logos-15-title-sidebar-light', { on: page, part: TAB_ROW, features: ['agent logos'], expect });
        else await shot('agent-logos-16-title-sidebar-dark', { on: page, part: TAB_ROW, features: ['agent logos'], expect });
      }
    }
    await setting('agentTower.chat.tabBarButton', undefined).catch(() => {});
  } finally {
    for (const id of made) await closeTab(id);
    await w.close().catch(() => {});
  }
}

module.exports = { run, settings, WANT };
