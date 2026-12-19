// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The block a chat page shows while it opens (chat/src/ui/opening-splash.js), for test/vscode/chat/run.js (step
 * opening-splash) on the fake backend, a Claude Code conversation on the stand-in claude program and a Codex one on the
 * stand-in app-server. While the file named by AGENT_TOWER_CHAT_TEST_HOLD_OPEN exists, the window holds each opening at
 * its first stage (chat/index.js), so that the step can read what a tab shows meanwhile.
 *
 *   OS1  New Claude Code, Codex and OpenCode Conversation: the tab shows the block over the whole page from the start:
 *        its agent's official logo at 40 by 40 px, the agent's name and Opening…, on the editor's background in the
 *        theme's ink, and no spinner; after a few seconds a line under Opening… says what the opening is waiting for.
 *        Once released, the conversation's page shows and the block is gone; the HTML the page was given has the block
 *        first in its body, so that it shows before any of the page's files have loaded.
 *   OS2  A conversation with a title opened from the list: the block names the agent and the title. In a light theme
 *        the block takes the light theme's colours and the agent's light-theme logo.
 *   OS3  A new conversation in the sidebar shows the block on the side bar's background.
 *   OS4  The window reloaded: the restored tab of the Claude Code conversation shows Claude Code's block until its page
 *        is built.
 * Afterwards the step puts agentTower.chat.claude.channels, agentTower.chat.codex.channels and the theme back, closes
 * the tabs it opened, and leaves the secondary side bar as it found it (lib/editor-room.js).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const CHAT_ROOT = path.join(ROOT, 'chat');
const { logoFiles } = require(path.join(CHAT_ROOT, 'src', 'host', 'logo.js'));
const { sideLeftAsFound } = require('./editor-room');
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const CODEX_STAND_IN = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const VIEW = 'agentTower.chat.chat';
const EDITOR = '#workbench\\.parts\\.editor';
const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
const COMMANDS = { claude: 'newClaudeConversation', codex: 'newCodexConversation', opencode: 'newOpenCodeConversation' };
const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern' };
const TITLE = 'Splash check';
/* The first path of each agent's logo files, which identifies the logo the block draws. */
const firstPath = (file) => (/<path\b[^>]*\bd="([^"]+)"/.exec(fs.readFileSync(file, 'utf8')) || [])[1] || '';
const LOGO = Object.fromEntries(Object.keys(NAMES).map((a) => { const f = logoFiles(CHAT_ROOT, a); return [a, { light: firstPath(f.light), dark: firstPath(f.dark) }]; }));

/* In a page: the opening block as it is drawn, or null. */
function readSplash() {
  const s = document.getElementById('atSplash');
  if (!s) return null;
  const shown = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const probe = (v) => { const d = document.createElement('div'); d.style.color = `var(${v})`; document.documentElement.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; };
  const text = (sel) => { const n = s.querySelector(sel); return n && shown(n) && Number(getComputedStyle(n).opacity) > 0 ? n.textContent : ''; };
  const r = s.getBoundingClientRect();
  const logos = [...s.querySelectorAll('svg.at-splash-logo')].filter(shown).map((l) => {
    const b = l.getBoundingClientRect();
    const p = l.querySelector('path');
    return { w: Math.round(b.width), h: Math.round(b.height), d: p ? p.getAttribute('d') : '', theme: l.classList.contains('at-splash-light') ? 'light' : l.classList.contains('at-splash-dark') ? 'dark' : '',
      animation: getComputedStyle(l).animationName };
  });
  const cs = getComputedStyle(s);
  const state = s.querySelector('.at-splash-state');
  return { engine: s.dataset.engine || '', conversation: s.dataset.conversation || document.body.dataset.conversation || '',
    place: document.documentElement.dataset.place || '', chat: !!document.getElementById('input'),
    covers: r.left <= 0 && r.top <= 0 && r.right >= innerWidth && r.bottom >= innerHeight && shown(s), logos,
    name: text('.at-splash-name'), state: text('.at-splash-state'), why: text('.at-splash-why'),
    bg: cs.backgroundColor, ink: cs.color, quiet: state ? getComputedStyle(state).color : '',
    editorBg: probe('--vscode-editor-background'), sideBg: probe('--vscode-sideBar-background'), fg: probe('--vscode-foreground'), desc: probe('--vscode-descriptionForeground'),
    light: document.body.classList.contains('vscode-light'), turning: !!s.querySelector('.codicon-loading, .codicon-sync, [class*="spin"]') };
}

/* t: { page, call, ext, check, shot, until, sleep, reload, folder, root, hold } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const globalOf = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key).catch(() => undefined);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).catch(() => []);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  /* Runs `command` without waiting for it: opening a tab waits for its conversation, which is held. */
  const fire = (command, arg) => call('vscode.commands.executeCommand(arg.command, ...(arg.arg === undefined ? [] : [arg.arg])).then(() => {}, () => {}); return true;', { command, arg });
  const hold = (on) => { if (on) fs.writeFileSync(t.hold, 'held'); else fs.rmSync(t.hold, { force: true }); };
  /* Finds the frame whose page shows the opening block and is not yet a chat page, in `place` ('tab' or 'sidebar') and
     for conversation `id` when given. The tab gets a new frame whenever its page is set, so the frame is looked up
     again on every read. */
  const splashFrame = (place, ms = 30000, id = '') => until(async () => {
    for (const f of page.frames()) {
      try { const s = await f.evaluate(readSplash); if (s && !s.chat && s.place === place && (!id || s.conversation === id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  }, ms);
  /* Waits until the opening block of conversation `id` passes `test(block)`, reading it from the tab's current
     frame. */
  const splashWhen = (place, id, test, ms) => until(async () => {
    const f = await splashFrame(place, 1000, id);
    const s = f ? await f.evaluate(readSplash).catch(() => null) : null;
    return s && test(s) ? s : null;
  }, ms);
  const chatPage = (id, ms = 60000) => until(async () => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x && getComputedStyle(document.body).visibility === 'visible', id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  }, ms);
  const theme = async (which) => {
    await setting('workbench.colorTheme', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, which === 'light' ? 'vs' : 'vs-dark'), 10000);
    await sleep(600);
  };
  /* Checks the block `s` of an `agent` conversation titled `title`, drawn on the background of `place` in the `which`
     theme. */
  const checkBlock = (label, s, agent, { title = '', place = 'tab', which = 'dark' } = {}) => {
    if (!check(!!s, `${label}: the tab shows the opening block`)) return;
    check(s.engine === agent && s.covers, `${label}: the block is ${NAMES[agent]}'s, over the whole page`, { engine: s.engine, covers: s.covers });
    const want = LOGO[agent][which === 'light' ? 'light' : 'dark'];
    /* An agent with a logo file per theme shows the file for the current theme; Claude Code has one file for both. */
    const themed = agent === 'claude' ? '' : which;
    check(s.logos.length === 1 && s.logos[0].w === 40 && s.logos[0].h === 40 && s.logos[0].d === want && s.logos[0].theme === themed,
      `${label}: one logo shows at 40px, ${NAMES[agent]}'s official logo for the ${which} theme`, s.logos.map((l) => ({ w: l.w, h: l.h, same: l.d === want, theme: l.theme })));
    check(s.name === (title ? `${NAMES[agent]} · ${title}` : NAMES[agent]) && s.state === 'Opening…', `${label}: it says "${title ? `${NAMES[agent]} · ${title}` : NAMES[agent]}" over "Opening…"`, { name: s.name, state: s.state });
    check(s.bg === (place === 'sidebar' ? s.sideBg : s.editorBg) && s.ink === s.fg && s.quiet === s.desc && s.light === (which === 'light'),
      `${label}: on the ${place === 'sidebar' ? "side bar's" : "editor's"} background in the ${which} theme, the name in the theme's text colour and Opening… in its dimmer description colour`,
      { bg: s.bg, editor: s.editorBg, side: s.sideBg, ink: s.ink, fg: s.fg, quiet: s.quiet, desc: s.desc, light: s.light });
    check(!s.turning && s.logos.every((l) => l.animation === 'at-splash-breathe'), `${label}: nothing turns; the logo only breathes`, s.logos.map((l) => l.animation));
  };
  /* Releases the held opening of `id`: its page shows without the block, and the HTML it was given has the block
     first. */
  const letGo = async (label, id, agent) => {
    hold(false);
    const f = await chatPage(id);
    if (!check(!!f, `${label}: let go, the conversation's page shows`)) return null;
    const left = await until(() => f.evaluate(() => (document.getElementById('atSplash') ? null : true)).catch(() => null), 15000);
    check(!!left, `${label}: once the page has drawn the conversation, the block is gone`);
    const html = String(await ext('return api.test.pageHtml(arg);', id).catch(() => '') || '');
    check(new RegExp(`<body [^>]*>\\n<div id="atSplash" role="status" aria-live="polite" data-engine="${agent}">`).test(html) && html.includes('Opening…'),
      `${label}: the block comes first in the body of the page's HTML, so it shows before the page's files have loaded`, html.slice(html.indexOf('<body'), html.indexOf('<body') + 300));
    return f;
  };

  const was = {};
  for (const k of ['agentTower.chat.claude.channels', 'agentTower.chat.codex.channels', 'workbench.colorTheme']) was[k] = await globalOf(k);
  const made = [];
  try {
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: path.join(t.root, 'opening-splash-claude.jsonl') } }]);
    await setting('agentTower.chat.codex.channels', [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(t.root, 'opening-splash-codex.jsonl') } }]);
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted };`, t.folder);
    check(!!trust && trust.trusted, 'opening-splash: the workspace folder is trusted for Claude Code', trust);
    await theme('dark');
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});

    // OS1. A new conversation of each agent, held as it opens.
    const ids = {};
    for (const agent of ['claude', 'codex', 'opencode']) {
      const label = `opening-splash, new ${NAMES[agent]} conversation`;
      hold(true);
      const known = ((await tabs()) || []).map((x) => x.id);
      const fired = Date.now();
      await fire(`agentTower.chat.${COMMANDS[agent]}`);
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `${label}: the command opens a tab`, await tabs())) { hold(false); continue; }
      ids[agent] = id;
      made.push(id);
      const first = await splashWhen('tab', id, () => true, 30000);
      checkBlock(label, first, agent);
      /* Read within a few seconds of the command, before the line is due. */
      if (first && Date.now() - fired < 2500) check(first.why === '', `${label}: at first no line under it`, first.why);
      const late = first ? await splashWhen('tab', id, (s) => /^(Waiting for .+|Taking longer than usual)$/.test(s.why), 10000) : null;
      check(!!late, `${label}: after a few seconds a line under Opening… says what the opening is waiting for`, late && late.why);
      if (late) {
        const o = { part: EDITOR, features: ['opening block'], settle: 300,
          expect: `A chat tab in a dark theme whose page is the opening block alone, on the editor's dark background: in the middle ${{ claude: "Claude Code's orange starburst logo", codex: "Codex's logo, a knot of interlaced loops, in white", opencode: "OpenCode's logo, an upright rectangular frame, near white" }[agent]}, 40px, a little faded or not as it breathes; under it "${NAMES[agent]}", then "Opening…" in a quieter grey, then "${late.why}" in the same grey, slightly smaller. No spinner, no other part of the page.` };
        if (agent === 'claude') await shot('os1-claude-opening', o);
        else if (agent === 'codex') await shot('os1-codex-opening', o);
        else await shot('os1-opencode-opening', o);
      }
      await letGo(label, id, agent);
    }

    // OS2. A conversation with a title, from the list, in a light theme.
    if (ids.opencode) {
      const label = 'opening-splash, a conversation with a title opened from the list';
      await ext('return api.test.rename(arg.id, arg.title);', { id: ids.opencode, title: TITLE }).catch(() => false);
      await sleep(500);
      await closeTab(ids.opencode);
      await until(async () => (((await tabs()) || []).some((x) => x.id === ids.opencode) ? null : true), 10000);
      hold(true);
      await theme('light');
      await fire('agentTower.chat.openConversation', { id: ids.opencode, fromList: true });
      const s = await splashWhen('tab', ids.opencode, () => true, 30000);
      checkBlock(label, s, 'opencode', { title: TITLE, which: 'light' });
      if (s) await shot('os2-opencode-light', { part: EDITOR, features: ['opening block'], settle: 300,
        expect: `A chat tab in a light theme whose page is the opening block alone, on the editor's white background: in the middle OpenCode's logo, an upright rectangular frame in near black; under it "OpenCode · ${TITLE}" in the theme's dark text, then "Opening…" in a lighter grey. Nothing else on the page.` });
      await letGo(label, ids.opencode, 'opencode');
      await theme('dark');
    }

    // OS3. A new conversation in the sidebar.
    {
      const label = 'opening-splash, a new conversation in the sidebar';
      hold(true);
      const before = await ext('return api.test.sidebar();').catch(() => null);
      await fire('agentTower.chat.newConversationInSidebar');
      const s = await splashWhen('sidebar', '', () => true, 30000);
      checkBlock(label, s, 'opencode', { place: 'sidebar' });
      const side = await ext('return api.test.sidebar();').catch(() => null);
      const part = side && side.viewId === 'agentTower.chat.sidebarSecondary' ? '#workbench\\.parts\\.auxiliarybar' : '#workbench\\.parts\\.sidebar';
      if (s) await shot('os3-sidebar-opening', { part, features: ['opening block'], settle: 300,
        expect: "The chat view in the side bar, in a dark theme, showing the opening block alone on the side bar's background: OpenCode's logo, an upright frame near white, then \"OpenCode\" and \"Opening…\" under it." });
      const id = await until(async () => { const x = await ext('return api.test.sidebar();').catch(() => null); return x && x.current && x.current !== (before && before.current) ? x.current : null; }, 30000);
      if (id) await letGo(label, id, 'opencode');
      else hold(false);
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    }

    // OS4. The window reloaded, the Claude Code conversation's tab in front.
    if (ids.claude && t.reload) {
      const label = 'opening-splash, a tab restored after a reload';
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "${VIEW}", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, ids.claude).catch(() => {});
      await sleep(2500);
      hold(true);
      await t.reload();
      await until(() => ext('return !!(api && api.test);').catch(() => false), 60000);
      /* Brings the restored tab of the Claude Code conversation to the front, in case another tab is in front. */
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) vscode.commands.executeCommand("vscode.openWith", x.input.uri, "${VIEW}", { viewColumn: x.group.viewColumn, preview: false }).then(() => {}, () => {}); return !!x;`, ids.claude).catch(() => {});
      const s = await splashWhen('tab', ids.claude, () => true, 60000);
      check(!!s && s.engine === 'claude' && s.covers && s.state === 'Opening…' && s.name.startsWith('Claude Code'),
        `${label}: the restored tab shows Claude Code's opening block until its page is built`, s && { engine: s.engine, name: s.name, state: s.state, covers: s.covers });
      await letGo(label, ids.claude, 'claude');
    }
  } finally {
    hold(false);
    for (const id of made) await closeTab(id);
    for (const [k, v] of Object.entries(was)) await setting(k, v).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), readSplash };
