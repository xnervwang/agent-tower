// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The icons of Claude Code's, Codex's and OpenCode's chat tabs, for test/vscode/chat/run.js on the fake backend, in two
 * windows of their own on one home of their own: the first with Agent Tower alone, the next with stand-ins of Claude
 * Code's and Codex's official extensions beside it, whose folders hold logos of their own, drawn here and unlike the
 * official ones. In both, the tabs carry the agents' official logos packed with Agent Tower (chat/src/host/logo.js), the
 * very same icon files in the one window as in the other. In each, one conversation of each
 * agent is open in a tab of one row: Claude Code's working, Codex's with a question in its plan for the user, OpenCode's
 * stopped. The row then shows Claude Code's orange running ring, a red dot and no mark, in a light and a dark theme.
 * The fake backend's conversations are all OpenCode's, so Claude Code's and Codex's tabs are drawn as theirs
 * (api.test.drawTabAs); which
 * agent a conversation is, the chat's checks cover (chat/test/host/codex-tab-dot.test.js).
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const { tabDrawings } = require(path.join(ROOT, 'chat', 'src', 'host', 'logo.js'));
const SCHEME = 'agenttowerchat-session';
const VIEW = 'agentTower.chat.chat';
const TAB_ROW = '#workbench\\.parts\\.editor .tabs-and-actions-container';
const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern' };
const TITLES = { claude: 'Claude Code tab', codex: 'Codex tab', opencode: 'OpenCode tab' };
/* The stand-ins' logos, in the official extensions' places and unlike the official logos: a magenta square for Claude
   Code, and a blue ring for Codex. */
const SQUARE = '<rect x="3" y="3" width="18" height="18" fill="#D946EF"/>';
const CLAUDE_PLAIN = `<svg height="1em" style="flex:none;line-height:1" viewBox="0 0 24 24" width="1em" xmlns="http://www.w3.org/2000/svg"><title>Stand-in</title>${SQUARE}</svg>`;
const CLAUDE_BADGED = '<svg height="1em" style="flex:none;line-height:1" viewBox="0 0 24 24" width="1em" xmlns="http://www.w3.org/2000/svg"><title>Stand-in (Pending)</title>'
  + '<defs><mask id="badge-mask"><rect width="24" height="24" fill="white"/><circle cx="19.5" cy="4.5" r="6.5" fill="black"/></mask></defs>'
  + `<g mask="url(#badge-mask)">${SQUARE}</g><circle cx="19.5" cy="4.5" r="4.5" fill="#3B82F6"/></svg>`;
const RING = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" viewBox="0 0 24 24"><path fill-rule="evenodd" fill="#2563EB" d="M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 1 0 0-19zM12 7a5 5 0 1 1 0 10a5 5 0 1 1 0-10z"/></svg>';
const FILES = {
  'anthropic.claude-code': { 'resources/claude-logo.svg': CLAUDE_PLAIN, 'resources/claude-logo-pending.svg': CLAUDE_BADGED },
  'openai.chatgpt': { 'resources/blossom-black.svg': RING, 'resources/blossom-white.svg': RING },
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

/* Writes `value` as JSON to `file` under another name first and moves it into place. */
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value));
  fs.renameSync(`${file}.tmp`, file);
}

/* The name of the file Agent Tower draws the tab icon of `agent`'s conversation in, in `state` and `theme`: its
   drawing's hash is in the name. */
function iconName(agent, state, theme) {
  const body = tabDrawings(path.join(ROOT, 'chat'), agent)[state][theme];
  return `${agent === 'opencode' ? '' : `${agent}-`}tab-${state}-${theme}-${crypto.createHash('sha256').update(body).digest('hex').slice(0, 10)}.svg`;
}

/* The icon file's name in a tab's background-image, or ''. */
const fileOf = (image) => ((/\/([^/"')]+\.svg)/.exec(String(image || '')) || [])[1] || '');

/*
 * t: { check, shot, until, sleep, own, dir }: own(name, extra .vsix files) opens a window of its own, each on the same
 * home of their own, and gives { page, call, ext, close }; `dir` a folder for the stand-ins.
 */
async function run(t) {
  const { check, shot, until, sleep, own, dir } = t;
  const ids = {};

  /* One window: `name` its name, `more` the stand-ins installed beside Agent Tower, `fresh` whether its conversations are
     made here (else opened again from the first window's). `words` say what each tab's icon looks like, `also` what
     else the pictures show, and `pics` take the window's three pictures. Gives each picture's icons by agent. */
  const look = async (name, more, fresh, words, also, pics) => {
    const seen = [];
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

      /* Each tab's icon once the theme is `which`: Claude Code's `claude` (stopped or working), Codex's waiting, OpenCode's
         stopped, each in the file Agent Tower draws that icon in. */
      const icons = async (which, claude) => {
        const want = { claude: iconName('claude', claude, which), codex: iconName('codex', 'waiting', which), opencode: iconName('opencode', 'stopped', which) };
        const got = await until(async () => {
          const now = {};
          for (const agent of Object.keys(want)) now[agent] = await iconOf(ids[agent]);
          return Object.keys(want).every((a) => fileOf(now[a]) === want[a]) ? now : null;
        }, 15000);
        const now = got || Object.fromEntries(await Promise.all(Object.keys(want).map(async (a) => [a, await iconOf(ids[a])])));
        check(!!got, `${name}, ${which} theme: Claude Code's tab ${claude}, Codex's waiting on its plan's question, OpenCode's stopped, each in its agent's icon (${Object.values(want).join(', ')})`, now);
        seen.push(Object.fromEntries(Object.entries(now).map(([a, v]) => [a, fileOf(v)])));
        return now;
      };
      await theme('light');
      await icons('light', 'stopped');
      await clear();
      await pics[0]({ on: page, part: TAB_ROW, features: ['chat tab icons'], settle: 800,
        expect: `A row of three tabs in a light theme, titled "${TITLES.claude}", "${TITLES.codex}" and "${TITLES.opencode}". ${words.claude('stopped')} ${words.codex} ${words.opencode} Each icon is clear on the light tab background.${also} The icons at the right end of the row are the editor's own buttons, not tabs.` });

      /* Claude Code's conversation works on a reply that comes a word at a time. */
      await ext('api.test.send(arg.id, arg.text); return true;', { id: ids.claude, text: SLOWLY });
      const working = await until(async () => { const s = await snapshot(ids.claude); return s && s.activity === 'working' ? s : null; }, 15000);
      check(!!working, `${name}: Claude Code's conversation runs a turn`, await snapshot(ids.claude));
      for (const [n, which] of [[1, 'dark'], [2, 'light']]) {
        await theme(which);
        await icons(which, 'working');
        await clear();
        await pics[n]({ on: page, part: TAB_ROW, features: ['chat tab icons'], settle: 800,
          expect: `A row of three tabs in a ${which} theme, titled "${TITLES.claude}", "${TITLES.codex}" and "${TITLES.opencode}". ${words.claude('working')} ${words.codex} ${words.opencode} Each icon and dot is clear on the ${which} tab background.${also} The icons at the right end of the row are the editor's own buttons, not tabs.` });
      }
      const ended = await until(async () => { const s = await snapshot(ids.claude); return s && s.activity === 'stopped' ? s : null; }, 60000);
      check(!!ended, `${name}: Claude Code's turn ends`, await snapshot(ids.claude));
      const kept = await officials();
      check(Object.keys(kept).length === more.length && Object.values(kept).every((v) => v === STAND_IN_VERSION),
        `${name}: ${more.length ? 'the stand-ins are still the ones installed: nothing updated them from the Marketplace' : 'still neither is installed'}`, kept);
    } finally {
      await w.close().catch(() => {});
    }
    return seen;
  };

  const dot = (state) => (state === 'working' ? 'a thin orange ring at its top right, as the Claude Code panel badges a running conversation' : 'no dot');
  const words = {
    claude: (state) => `The first tab's icon is Claude Code's logo, an orange starburst of rays, the same in both themes, with ${dot(state)}${state === 'working' ? ', the logo cut away round it' : ''}.`,
    codex: "The second's is Codex's logo, a knot of six interlaced loops, black in the light theme and white in the dark one, with a red dot at its top right and the logo cut away round it.",
    opencode: "The third's is OpenCode's logo, an upright rectangular frame with the lower two thirds of its inside filled faintly, near black in the light theme and near white in the dark one, with no dot.",
  };
  const alone = await look('none', [], true, words, '',
    [(o) => shot('tab-icons-none-01-light', o), (o) => shot('tab-icons-none-02-dark-working', o), (o) => shot('tab-icons-none-03-light-working', o)]);
  if (!ids.claude || !ids.codex || !ids.opencode) return;

  fs.mkdirSync(dir, { recursive: true });
  const standIns = Object.keys(FILES).map((id) => pack(dir, id, FILES[id]));
  const beside = await look('official', standIns, false, words,
    ' Stand-ins of Claude Code\'s and Codex\'s official extensions are installed in this window, with logos of their own in their folders, a magenta square and a blue ring; neither of those is in the row.',
    [(o) => shot('tab-icons-official-01-light', o), (o) => shot('tab-icons-official-02-dark-working', o), (o) => shot('tab-icons-official-03-light-working', o)]);
  check(alone.length === 3 && JSON.stringify(beside) === JSON.stringify(alone),
    "each tab's icon is the same file with the official extensions' stand-ins installed as without them", { alone, beside });
  void sleep;
}

module.exports = { run, pack, FILES, TITLES };
