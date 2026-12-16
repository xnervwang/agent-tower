// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The icons of Claude Code's, Codex's and OpenCode's chat tabs, for test/vscode/chat/run.js on the fake backend, in two
 * windows of their own on one home of their own: the first with Agent Tower alone, where Claude Code's and Codex's tabs
 * carry Agent Tower's marks for them, the next with stand-ins of Claude Code's and Codex's official extensions beside
 * it, where they carry the logo in that extension's folder (chat/src/host/logo.js). In each, one conversation of each
 * agent is open in a tab of one row: Claude Code's working, Codex's with a question in its plan for the user, OpenCode's
 * stopped, so that the row shows a green dot, a red dot and none, in a light and a dark theme. The fake backend's
 * conversations are all OpenCode's, so Claude Code's and Codex's tabs are drawn as theirs (api.test.drawTabAs); which
 * agent a conversation is, the chat's checks cover (chat/test/host/codex-tab-dot.test.js). The stand-ins' logos are
 * drawn here, laid out and badged as the official extensions lay out and badge theirs; with
 * AGENT_TOWER_CHAT_OFFICIAL_LOGOS naming a folder that holds the official extensions' folders (anthropic.claude-code/,
 * openai.chatgpt/), the stand-ins carry those extensions' own logo files instead.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const SCHEME = 'agenttowerchat-session';
const VIEW = 'agentTower.chat.chat';
const TAB_ROW = '#workbench\\.parts\\.editor .tabs-and-actions-container';
const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern' };
const TITLES = { claude: 'Claude Code tab', codex: 'Codex tab', opencode: 'OpenCode tab' };
/* An orange asterisk of four strokes for Claude Code, and a ring for Codex, black or white by theme. */
const ASTERISK = '<path d="M12 2.5V21.5M2.5 12H21.5M5.3 5.3L18.7 18.7M18.7 5.3L5.3 18.7" stroke="#D97757" stroke-width="2.6" stroke-linecap="round" fill="none"/>';
const CLAUDE_PLAIN = `<svg height="1em" style="flex:none;line-height:1" viewBox="0 0 24 24" width="1em" xmlns="http://www.w3.org/2000/svg"><title>Stand-in</title>${ASTERISK}</svg>`;
const CLAUDE_BADGED = '<svg height="1em" style="flex:none;line-height:1" viewBox="0 0 24 24" width="1em" xmlns="http://www.w3.org/2000/svg"><title>Stand-in (Pending)</title>'
  + '<defs><mask id="badge-mask"><rect width="24" height="24" fill="white"/><circle cx="19.5" cy="4.5" r="6.5" fill="black"/></mask></defs>'
  + `<g mask="url(#badge-mask)">${ASTERISK}</g><circle cx="19.5" cy="4.5" r="4.5" fill="#3B82F6"/></svg>`;
const ring = (fill) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" viewBox="0 0 24 24"><path fill-rule="evenodd" fill="${fill}" d="M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 1 0 0-19zM12 7a5 5 0 1 1 0 10a5 5 0 1 1 0-10z"/></svg>`;
const FILES = {
  'anthropic.claude-code': { 'resources/claude-logo.svg': CLAUDE_PLAIN, 'resources/claude-logo-pending.svg': CLAUDE_BADGED },
  'openai.chatgpt': { 'resources/blossom-black.svg': ring('black'), 'resources/blossom-white.svg': ring('white') },
};
const SLOWLY = `Slowly: ${Array.from({ length: 70 }, (_, i) => `word${i + 1}`).join(' ')}`;

/* The stand-ins' version, above any the Marketplace has, so that VS Code finds no update to put in their place. */
const STAND_IN_VERSION = '999.0.0';

/* A .vsix of stand-in `id` with no code, holding `files` ({ path under extension/: text }), packed into `dir`. */
function pack(dir, id, files) {
  const [publisher, name] = id.split('.');
  const stage = path.join(dir, id);
  const all = { 'package.json': JSON.stringify({ name, publisher, version: STAND_IN_VERSION, displayName: `Stand-in of ${id}`, description: 'A stand-in of a window test.',
    engines: { vscode: '^1.80.0' } }, null, 2), 'README.md': '# Stand-in\n', 'LICENSE.txt': 'For a window test only.\n', ...files };
  for (const [rel, text] of Object.entries(all)) {
    const to = path.join(stage, 'extension', ...rel.split('/'));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, text);
  }
  require(path.join(ROOT, 'shared', 'build', 'make-manifest.js')).write(stage);
  const file = path.join(dir, `${id}-${STAND_IN_VERSION}.vsix`);
  const r = cp.spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-c', [
    'import os, sys, zipfile',
    'stage, dst = sys.argv[1:3]',
    'with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as z:',
    '    for top, dirs, names in os.walk(stage):',
    '        for n in names:',
    '            p = os.path.join(top, n)',
    '            z.write(p, os.path.relpath(p, stage).replace(os.sep, "/"))',
  ].join('\n'), stage, file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`packing the stand-in ${id} failed: ${(r.stderr || '').slice(0, 300)}`);
  return file;
}

/* The stand-ins' files: drawn here, or the official extensions' own from `from`. */
function filesOf(id, from) {
  if (!from) return FILES[id];
  return Object.fromEntries(Object.keys(FILES[id]).map((rel) => [rel, fs.readFileSync(path.join(from, id, ...rel.split('/')), 'utf8')]));
}

/* Writes `value` as JSON to `file` under another name first and moves it into place. */
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value));
  fs.renameSync(`${file}.tmp`, file);
}

/*
 * t: { check, shot, until, sleep, own, dir, official }: own(name, extra .vsix files) opens a window of its own, each on
 * the same home of their own, and gives { page, call, ext, close }; `dir` a folder for the stand-ins; `official` the
 * folder of AGENT_TOWER_CHAT_OFFICIAL_LOGOS, or ''.
 */
async function run(t) {
  const { check, shot, until, sleep, own, dir, official } = t;
  const ids = {};
  const drawnBy = official ? "the official extensions' own logos" : 'logos drawn by the test';

  /* One window: `name` its name, `more` the stand-ins installed beside Agent Tower, `fresh` whether its conversations are
     made here (else opened again from the first window's). `want(agent, state, theme)` is the pattern of a tab's icon
     file, `words` what each tab's icon looks like, and `pics` take the window's three pictures. */
  const look = async (name, more, fresh, want, words, pics) => {
    const w = await own(name, more);
    const { page, call, ext } = w;
    try {
      const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
        .map((x) => ({ id: x.input.uri.path.split("/")[1], label: x.label, active: x.isActive }));`);
      /* The image the tab row draws for the tab of conversation `id`. */
      const iconOf = async (id) => {
        const tab = ((await tabs()) || []).find((x) => x.id === id);
        if (!tab) return 'no such tab';
        return page.evaluate((label) => {
          for (const el of document.querySelectorAll('.tabs-container .tab')) {
            const n = el.querySelector('.label-name');
            if (!n || !n.textContent.startsWith(label)) continue;
            const icon = el.querySelector('.monaco-icon-label-iconpath');
            return icon ? icon.style.backgroundImage : 'no icon element';
          }
          return `no tab labelled ${label}`;
        }, tab.label);
      };
      const theme = (which) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
      const snapshot = (id) => ext('return api.test.snapshot(arg);', id).catch(() => null);
      /* The installed copies of Claude Code and Codex: their versions, by id. */
      const officials = () => call('return Object.fromEntries(["anthropic.claude-code", "openai.chatgpt"].map((id) => [id, (vscode.extensions.getExtension(id) || { packageJSON: {} }).packageJSON.version || ""]).filter(([, v]) => v));');
      /* No notification over the window in the pictures, such as the first start's question about the token mode. */
      const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
      const drawAs = () => Promise.all(['claude', 'codex'].map((e) => ext('return api.test.drawTabAs(arg.id, arg.engine);', { id: ids[e], engine: e })));
      await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});

      if (fresh) {
        /* A conversation of each agent, each with one message answered while its tab is in front, so none is unread. */
        for (const agent of ['claude', 'codex', 'opencode']) {
          const known = ((await tabs()) || []).map((x) => x.id);
          await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
          ids[agent] = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
          check(!!ids[agent], `${name}: a new conversation for ${agent} opens in a tab of its own`);
          if (!ids[agent]) return;
          await ext('await api.test.send(arg, "Say: Ready."); return true;', ids[agent]);
          const answered = await until(async () => { const s = await snapshot(ids[agent]); return s && s.activity === 'stopped' && Number(s.lastUserAt) > 0 && s.lastReplyAt ? s : null; }, 30000);
          check(!!answered, `${name}: its message is answered`, await snapshot(ids[agent]));
          await ext('return api.test.rename(arg.id, arg.title);', { id: ids[agent], title: TITLES[agent] });
        }
        /* Codex's conversation has a question for the user in its plan, asked after the user's last message. */
        const plans = await ext('return api.test.plan().dir;');
        const asked = new Date(Date.now() + 1000).toISOString();
        writeJson(path.join(plans, `${ids.codex}.json`), { format: 1, nodes: [{ title: 'Pick a name', state: 'waiting', waitingOn: 'user', question: 'Which name should the export command take?', asked }] });
      } else {
        for (const agent of ['claude', 'codex', 'opencode']) {
          await call(`await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.from({ scheme: "${SCHEME}", path: "/" + arg.id + "/" + arg.title }), "${VIEW}", { preview: false }); return true;`,
            { id: ids[agent], title: TITLES[agent] });
          const open = await until(async () => (((await tabs()) || []).find((x) => x.id === ids[agent] && x.label.startsWith(TITLES[agent])) || null), 30000);
          check(!!open, `${name}: the ${agent} conversation opens in a tab`, await tabs());
        }
      }
      const installed = await call('return ["anthropic.claude-code", "openai.chatgpt"].filter((id) => !!vscode.extensions.getExtension(id));');
      check(installed.length === more.length, `${name}: ${more.length ? 'Claude Code and Codex are installed' : 'neither Claude Code nor Codex is installed'}`, installed);
      await drawAs();

      /* Each tab's icon once the theme is `which`: Claude Code's `claude` (stopped or working), Codex's waiting, OpenCode's stopped. */
      const icons = async (which, claude) => {
        const re = { claude: want('claude', claude, which), codex: want('codex', 'waiting', which), opencode: want('opencode', 'stopped', which) };
        const got = await until(async () => {
          const now = {};
          for (const agent of Object.keys(re)) now[agent] = await iconOf(ids[agent]);
          return Object.keys(re).every((a) => re[a].test(now[a])) ? now : null;
        }, 15000);
        const now = got || Object.fromEntries(await Promise.all(Object.keys(re).map(async (a) => [a, await iconOf(ids[a])])));
        check(!!got, `${name}, ${which} theme: Claude Code's tab ${claude}, Codex's waiting on its plan's question, OpenCode's stopped, each in its agent's icon (${Object.values(re).map(String).join(', ')})`, now);
        return now;
      };
      await theme('light');
      await icons('light', 'stopped');
      await clear();
      await pics[0]({ on: page, part: TAB_ROW, features: ['chat tab icons'], settle: 800,
        expect: `A row of three tabs in a light theme, titled "${TITLES.claude}", "${TITLES.codex}" and "${TITLES.opencode}". ${words.claude('stopped')} ${words.codex} ${words.opencode} Each icon is clear on the light tab background. The icons at the right end of the row are the editor's own buttons, not tabs.` });

      /* Claude Code's conversation works on a reply that comes a word at a time. */
      await ext('api.test.send(arg.id, arg.text); return true;', { id: ids.claude, text: SLOWLY });
      const working = await until(async () => { const s = await snapshot(ids.claude); return s && s.activity === 'working' ? s : null; }, 15000);
      check(!!working, `${name}: Claude Code's conversation runs a turn`, await snapshot(ids.claude));
      for (const [n, which] of [[1, 'dark'], [2, 'light']]) {
        await theme(which);
        await icons(which, 'working');
        await clear();
        await pics[n]({ on: page, part: TAB_ROW, features: ['chat tab icons'], settle: 800,
          expect: `A row of three tabs in a ${which} theme, titled "${TITLES.claude}", "${TITLES.codex}" and "${TITLES.opencode}". ${words.claude('working')} ${words.codex} ${words.opencode} Each icon and dot is clear on the ${which} tab background. The icons at the right end of the row are the editor's own buttons, not tabs.` });
      }
      const ended = await until(async () => { const s = await snapshot(ids.claude); return s && s.activity === 'stopped' ? s : null; }, 60000);
      check(!!ended, `${name}: Claude Code's turn ends`, await snapshot(ids.claude));
      const kept = await officials();
      check(Object.keys(kept).length === more.length && Object.values(kept).every((v) => v === STAND_IN_VERSION),
        `${name}: ${more.length ? 'the stand-ins are still the ones installed: nothing updated them from the Marketplace' : 'still neither is installed'}`, kept);
    } finally {
      await w.close().catch(() => {});
    }
  };

  const marks = (agent, state, theme) => new RegExp(`/${agent === 'opencode' ? '' : `${agent}-`}tab-${state}-${theme}-[0-9a-f]{10}\\.svg`);
  const dot = (state) => (state === 'working' ? 'a green dot at its top right' : 'no dot');
  await look('none', [], true, marks, {
    claude: (state) => `The first tab's icon is Agent Tower's mark for Claude Code, a rounded rectangle with a prompt ">_" inside, in the theme's icon grey, with ${dot(state)}.`,
    codex: "The second's is Agent Tower's mark for Codex, a pair of curly braces round a dot, in the theme's icon grey, with a red dot at its top right.",
    opencode: "The third's is the OpenCode mark, an upright rectangular frame fainter in its lower half inside, in the theme's icon grey, with no dot.",
  }, [(o) => shot('tab-icons-none-01-light', o), (o) => shot('tab-icons-none-02-dark-working', o), (o) => shot('tab-icons-none-03-light-working', o)]);
  if (!ids.claude || !ids.codex || !ids.opencode) return;

  fs.mkdirSync(dir, { recursive: true });
  const standIns = Object.keys(FILES).map((id) => pack(dir, id, filesOf(id, official)));
  const officialLogo = (agent, state, theme) => (agent === 'opencode' ? marks(agent, state, theme)
    : new RegExp(`/${agent}-official-tab-${state}-[0-9a-f]{10}\\.svg`));
  await look('official', standIns, false, officialLogo, official ? {
    claude: (state) => `The first tab's icon is Claude Code's own logo, an orange starburst of rays, the same in both themes, with ${dot(state)}${state === 'working' ? ', the logo cut away round it' : ''}.`,
    codex: "The second's is Codex's own logo, a knot of six interlaced loops, black in the light theme and white in the dark one, with a red dot at its top right and the logo cut away round it.",
    opencode: "The third's is the OpenCode mark, an upright rectangular frame fainter in its lower half inside, in the theme's icon grey, with no dot.",
  } : {
    claude: (state) => `The first tab's icon is the stand-in of Claude Code's logo (${drawnBy}): an orange asterisk of four strokes, the same in both themes, with ${dot(state)}${state === 'working' ? ', the asterisk cut away round it' : ''}.`,
    codex: `The second's is the stand-in of Codex's logo (${drawnBy}): a thick ring, black in the light theme and white in the dark one, with a red dot at its top right and the ring cut away round it.`,
    opencode: "The third's is the OpenCode mark, an upright rectangular frame fainter in its lower half inside, in the theme's icon grey, with no dot.",
  }, [(o) => shot('tab-icons-official-01-light', o), (o) => shot('tab-icons-official-02-dark-working', o), (o) => shot('tab-icons-official-03-light-working', o)]);
  void sleep;
}

module.exports = { run, pack, FILES, TITLES };
