// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The icons of Claude Code's, Codex's and OpenCode's chat tabs, for test/vscode/chat/run.js on the fake backend, in two
 * windows of their own on one home of their own: the first with Agent Tower alone, the next with stand-ins of Claude
 * Code's and Codex's official extensions beside it, whose folders hold logos of their own, drawn here and unlike the
 * official ones. In both, each tab carries its agent's letter icon, a white C, X or O on a square of the colour of that
 * agent's block in Agent Tower's icon (chat/src/host/logo.js), filled as a tab's conversation is started: the very same
 * icon files in the one window as in the other. Each icon a tab is given is drawn in the window and read pixel by
 * pixel: the square fills the icon whatever the state; once stopped it has no dot; while a turn or only background work
 * runs a green dot in a black ring sits on its top right corner, the letter where it is with no dot, and while it
 * waits for the user a red one. In
 * each window, one conversation of each agent is open in a tab of one row: Claude Code's working, Codex's with a
 * question in its plan for the user, OpenCode's stopped. In a light and a dark theme, the row then shows a green dot, a
 * red dot and none: every agent's tabs carry the same dots. In the first window Claude Code's tab also goes through each of its states in both themes: stopped and
 * read, working, only its background work running, waiting on a question in its plan, and stopped with its reply
 * marked unread, which gives it the stopped icon with the bell of an unread reply on its bottom right corner, a white
 * bell edged in black (chat/src/host/logo.js TAB_UNREAD), and puts nothing after its title.
 * The fake backend's conversations are all OpenCode's, so Claude Code's and Codex's tabs are drawn as theirs
 * (api.test.drawTabAs); which
 * agent a conversation is, the chat's checks cover (chat/test/host/codex-tab-dot.test.js).
 * Last in the first window, an Antigravity conversation on the stand-in agy (lib/agy.js) opens in a fourth tab, whose
 * icon is Antigravity's white A on its magenta square in each state a tab shows there, in both themes: stopped once its
 * message is answered, working while agy holds a turn, waiting while its plan has a question for the user, and, once
 * the supervisors' table makes it the OpenCode conversation's lead, the supervisor's icon, a gold crown on
 * the magenta square. Its tab's background state, in which agy would have to leave work running after
 * a turn, is not shown.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const { tabDrawings, towerBlocks, TAB_BLOCKS, TAB_LOOK, DOTS } = require(path.join(ROOT, 'chat', 'src', 'host', 'logo.js'));
const { COLOUR, TEXT } = require(path.join(ROOT, 'src', 'envelope.js'));
/* The bells earlier builds put after a title with an unread reply, none of which a title may carry now. */
const OLD_BELLS = [COLOUR, TEXT];
const SCHEME = 'agenttowerchat-session';
const VIEW = 'agentTower.chat.chat';
const TAB_ROW = '#workbench\\.parts\\.editor .tabs-and-actions-container';
const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern' };
const TITLES = { claude: 'Claude Code tab', codex: 'Codex tab', opencode: 'OpenCode tab' };
/* The Antigravity conversation's first message, after which agy names it. */
const AGY_TITLE = 'text Antigravity tab';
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
/* A turn that leaves a command running in the background for long enough to take two pictures, then ends it with a turn
   of its own (chat/test/vscode/fake-backend.js). */
const BACKGROUND = 'Use the shell tool to start the command "sleep 45" in the background for 45 seconds, and once it has ended reply on your own with only the word tabsback.';
/* Claude Code's tab icon in each state, with the same marks every agent's tab has. */
const MARKS = {
  stopped: 'filling the icon, with no dot',
  working: 'filling the icon, with a filled green dot in a black ring on its top right corner, the C where it is with no dot',
  background: 'filling the icon, with the same filled green dot in a black ring on its top right corner as while a turn runs',
  waiting: 'filling the icon, with a filled red dot in a black ring on its top right corner, the C where it is with no dot',
};
/* Each agent's colour on its tabs: that of its block in Agent Tower's icon (images/icon.svg). */
const BLOCKS = towerBlocks(path.join(ROOT, 'chat'));
const COLOURS = Object.fromEntries(Object.entries(TAB_BLOCKS).map(([agent, k]) => [agent, k.colour || (BLOCKS ? BLOCKS[k.block].fill : '')]));
/* The figure the words of the pictures describe: the agent's letter icon. */
const LETTER = { claude: 'C', codex: 'X', opencode: 'O', antigravity: 'A' };
const HUE = { claude: 'orange', codex: 'green', opencode: 'blue', antigravity: 'magenta' };
const FIGURE = (agent) => `a rounded square filled ${HUE[agent]} with a bold white capital ${LETTER[agent]}`;

/* In the window: the icon file at `url` drawn 96px square (four pixels to each of its 24 units) and read at the points
   that tell what it shows, each [r, g, b, a]: a point inside the square left of the large letter, the middle of the
   letter's left stroke, where C and O have one and X has none, and the letter's middle, where X's strokes cross and C
   and O are hollow, all off the dot; the square's right side, under no dot; the middle of the dot, off the letter's
   tips; and a point on its black ring, at the icon's right edge, which the square covers when there is no dot. An A is
   read at its own points: the middle of its left stroke, the middle of its bar and the gap between its legs just under
   the bar. The bell of an unread reply is read in the middle of its body and on its black edge under its rim, off
   every letter, where the square shows when there is no bell. */
async function readIcon(url) {
  const load = (src) => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error(`cannot load ${src.slice(0, 80)}`)); i.src = src; });
  const S = 4, cv = document.createElement('canvas');
  cv.width = cv.height = 24 * S;
  const paint = (img) => { const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height); return x.getImageData(0, 0, cv.width, cv.height).data; };
  let data;
  try { data = paint(await load(url)); } catch (_) {
    /* An image the canvas may not read back: the same file's text, drawn from a data: URL. */
    const text = await (await fetch(url)).text();
    data = paint(await load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`));
  }
  const at = (u, v) => { const i = (Math.floor(v * S) * cv.width + Math.floor(u * S)) * 4; return [data[i], data[i + 1], data[i + 2], data[i + 3]]; };
  return { inside: at(2.5, 12.5), side: at(6.5, 12.5), middle: at(12, 12.5), right: at(21.5, 12), dot: at(18.4, 5.6), rim: at(23.4, 5.6),
    aStroke: at(8.5, 12.5), aBar: at(12, 15.8), aGap: at(12, 18.6), bell: at(18.8, 19.2), bellEdge: at(16, 22.4) };
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const isColour = (px, hex) => !!px && px[3] >= 250 && rgb(hex).every((v, i) => Math.abs(v - px[i]) <= 6);
const isClear = (px) => !!px && px[3] <= 5;
/* What is wrong with an icon read by readIcon for `agent`'s tab in `state` and `theme`, with the bell of an unread reply
   when `unread`: [] when it is right. */
function wrongIn(px, agent, state, theme, unread = false) {
  const out = [];
  if (!px || px.error) return [`not read: ${px ? px.error : 'nothing'}`];
  const look = TAB_LOOK[state];
  const colour = COLOURS[agent];
  const WHITE = '#FFFFFF';
  const dot = look.dot ? DOTS[look.dot] : '';
  const { inside, side, middle } = px;
  if (!look.solid) out.push(`${state} is not a tab's state`);
  if (!isColour(inside, colour)) out.push(`square not filled with ${colour}`);
  const crossed = LETTER[agent] === 'X';
  if (LETTER[agent] === 'A') {
    if (!isColour(px.aStroke, WHITE)) out.push('no white stroke on the left of the A');
    if (!isColour(px.aBar, WHITE)) out.push('no white bar across the A');
    if (!isColour(px.aGap, colour)) out.push('the A\'s legs are not apart under its bar');
  } else {
    if (!isColour(side, crossed ? colour : WHITE)) out.push(crossed ? 'a stroke left of the X' : `no white stroke on the left of the ${LETTER[agent]}`);
    if (!isColour(middle, crossed ? WHITE : colour)) out.push(crossed ? 'the X\'s white strokes do not cross in its middle' : `the ${LETTER[agent]} is not hollow`);
  }
  if (!isColour(px.right, colour)) out.push('the square does not fill the icon');
  if (!dot) {
    if (!isColour(px.dot, colour)) out.push('a mark on the square\'s top right corner');
    if (!isColour(px.rim, colour)) out.push('a mark where the dot\'s ring goes');
  } else {
    if (!isColour(px.rim, '#000000')) out.push('no black ring round the dot');
    if (!isColour(px.dot, dot)) out.push(`dot not ${dot}`);
  }
  if (unread) {
    if (!isColour(px.bell, WHITE)) out.push('no white bell on the bottom right corner');
    if (!isColour(px.bellEdge, '#000000')) out.push('no black edge under the bell');
  } else if (!isColour(px.bellEdge, colour)) out.push('a mark on the square\'s bottom right corner');
  return out;
}
/* The words of a check on that icon. */
const drawnAs = (agent, state) => `a white ${LETTER[agent]} on a square filled ${HUE[agent]} (${COLOURS[agent]}), `
  + (state === 'stopped' ? 'with no dot' : `with a ${state === 'waiting' ? 'red' : 'green'} dot in a black ring on its corner`);

/*
 * The Antigravity tab of window `w` in the first window, as the head of this file says: opened on the stand-in agy, then
 * its icon read and pictured in each state in both themes (`pics`: { stopped, working, waiting, supervisor }, each
 * { dark, light }). The channel and the table are put back; the tab stays for the window to close.
 */
async function antigravityTab({ w, check, until, sleep, tabs, iconOf, lookOf, theme, clear, snapshot, ids, pics }) {
  const agy = require('./agy');
  const { page, call, ext } = w;
  const k = agy.kit({ page, call, until });
  const was = await k.was();
  let tabled = false;
  try {
    await call(agy.LISTEN);
    await k.channel({});
    const o = await k.open();
    if (!check(!!o.f, 'none: New Antigravity Conversation opens a fourth tab', await tabs())) return;
    const id = o.id;
    await k.send(o.f, AGY_TITLE);
    const named = await until(async () => { const x = ((await tabs()) || []).find((y) => y.id === id); const s = await snapshot(id); return x && x.label.startsWith(AGY_TITLE) && s && s.activity === 'stopped' && s.lastReplyAt ? x : null; }, 30000, 300);
    if (!check(!!named, `none: agy answers and names the conversation "${AGY_TITLE}", as its tab says`, await tabs())) return;
    const words = (state) => ({
      stopped: 'filling the icon, with no dot', working: 'filling the icon, with a filled green dot in a black ring on its top right corner, the A where it is with no dot',
      waiting: 'filling the icon, with a filled red dot in a black ring on its top right corner, the A where it is with no dot' }[state]);
    /* The tab's icon in `state` and theme `which`: the file Agent Tower draws for it, and its pixels for a tab's state. */
    const agyIs = async (state, which, pic, why) => {
      await theme(which);
      const want = iconName('antigravity', state, which);
      const got = await until(async () => (fileOf(await iconOf(id)) === want ? want : null), 20000, 200);
      check(!!got, `none, ${which} theme: ${why}, the Antigravity tab has the ${state} icon`, { got: fileOf(await iconOf(id)), want });
      if (!/^steward/.test(state)) {
        const wrong = wrongIn(await lookOf(await iconOf(id)), 'antigravity', state, which);
        check(!wrong.length, `none, ${which} theme: ${why}, the Antigravity tab icon is drawn as ${drawnAs('antigravity', state)}`, wrong);
      } else {
        const body = tabDrawings(path.join(ROOT, 'chat'), 'antigravity')[state][which];
        check(body.includes(COLOURS.antigravity) && /#FFD84A/i.test(body), `none, ${which} theme: ${why}, the drawing is the supervisor's gold crown on Antigravity's magenta`, body.slice(0, 300));
      }
      await clear();
      await page.mouse.move(5, 5);
      await pic({ on: page, part: TAB_ROW, features: ['chat tab icons'], settle: 800,
        expect: /^steward/.test(state)
          ? `A row of four tabs in a ${which} theme, one of them titled "${AGY_TITLE}". Its icon is a magenta rounded square holding a bright gold crown with three points in place of the letter, no A and no frame round the square, with no dot: the supervisor's icon. Not: a white A, a grey circle with a letter, or a crown after the title.`
          : `A row of four tabs in a ${which} theme, one of them titled "${AGY_TITLE}". Its icon is ${FIGURE('antigravity')}, ${words(state)}. The other three tabs keep their own letters, C, X and O. Not: a grey circle with a letter, Antigravity's own logo, or a hollow ring.` });
    };
    for (const which of ['dark', 'light']) await agyIs('stopped', which, pics.stopped[which], 'with its message answered');
    // A turn agy holds until it is stopped.
    await k.send(o.f, 'hold the tab');
    const working = await until(async () => { const s = await snapshot(id); return s && s.activity === 'working' ? s : null; }, 20000, 200);
    if (check(!!working, 'none: the Antigravity conversation runs a turn that agy holds', await snapshot(id))) {
      for (const which of ['dark', 'light']) await agyIs('working', which, pics.working[which], 'while agy holds its turn');
    }
    const f = await k.pageOf(id);
    if (f) await f.click('#stop').catch(() => {});
    const stopped = await until(async () => { const s = await snapshot(id); return s && s.activity === 'stopped' ? s : null; }, 20000, 200);
    check(!!stopped, 'none: Stop ends the turn agy holds', await snapshot(id));
    // A question for the user in its plan, asked after the user's last message, in Antigravity's plans folder
    // (where Show Status says its source keeps them).
    const plan = path.join(await call('return require("os").homedir();'), '.gemini', 'plugins', 'data', 'agent-work-plan-agent-tower', `${id}.json`);
    writeJson(plan, { format: 1, nodes: [{ title: 'Pick a colour', state: 'waiting', waitingOn: 'user', question: 'Which colour should the page take?', asked: new Date(Date.now() + 1000).toISOString() }] });
    for (const which of ['dark', 'light']) await agyIs('waiting', which, pics.waiting[which], 'a question in its plan waiting for the user');
    writeJson(plan, { format: 1, nodes: [{ title: 'Pick a colour', state: 'done' }] });
    // The OpenCode conversation's lead.
    const oc = (await ext('return api.test.source.id;')) || 'opencode';
    const plans = await ext('return api.test.plan().dir;');
    await agy.lead(call, { key: `antigravity:${id}`, title: AGY_TITLE }, [{ key: `${oc}:${ids.opencode}`, name: TITLES.opencode, plan: path.join(plans, `${ids.opencode}.json`) }]);
    tabled = true;
    for (const which of ['dark', 'light']) await agyIs('stewardStopped', which, pics.supervisor[which], 'as the OpenCode conversation\'s lead');
  } finally {
    if (tabled) await agy.unlead(call).catch(() => {});
    await call(agy.UNLISTEN).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
  void sleep;
}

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
   drawing's hash is in the name. With `unread`, the icon with the bell of a reply nobody has read. */
function iconName(agent, state, theme, unread = false) {
  const body = tabDrawings(path.join(ROOT, 'chat'), agent, { unread })[state][theme];
  return `${agent === 'opencode' ? '' : `${agent}-`}tab-${state}-${unread ? 'unread-' : ''}${theme}-${crypto.createHash('sha256').update(body).digest('hex').slice(0, 10)}.svg`;
}

/* The icon file's name in a tab's background-image, or ''. */
const fileOf = (image) => ((/\/([^/"')]+\.svg)/.exec(String(image || '')) || [])[1] || '');
/* Whether an icon file's name is one of Agent Tower's tab icons with the bell (chat/src/host/logo.js), as opposed to a
   plain one or none. */
const isUnread = (name) => /(?:^|-)tab-[A-Za-z]+-unread-(?:light|dark)-[0-9a-f]{10}\.svg$/.test(String(name || ''));
/* The name of the icon file the tab row of `page` draws for the tab labelled exactly `label`, or ''. */
const tabIconFile = (page, label) => page.evaluate((l) => {
  for (const el of document.querySelectorAll('.tabs-container .tab')) {
    const n = el.querySelector('.label-name');
    if (!n || n.textContent !== l) continue;
    const icon = el.querySelector('.monaco-icon-label-iconpath');
    return icon ? icon.style.backgroundImage : '';
  }
  return '';
}, label).then(fileOf).catch(() => '');

/*
 * t: { check, shot, until, sleep, own, dir }: own(name, extra .vsix files) opens a window of its own, each on the same
 * home of their own, and gives { page, call, ext, close }; `dir` a folder for the stand-ins.
 */
async function run(t) {
  const { check, shot, until, sleep, own, dir } = t;
  const ids = {};

  /* One window: `name` its name, `more` the stand-ins installed beside Agent Tower, `fresh` whether its conversations are
     made here (else opened again from the first window's). `words` say what each tab's icon looks like, `also` what
     else the pictures show, and `pics` take the window's three pictures. `states`, for one window only, takes the
     pictures of Claude Code's tab in its other states: { stopped, background, waiting, unread }, each { dark, light }
     except stopped, which is { dark } only. Resolves to the icons in each of the three pictures, by agent. */
  const look = async (name, more, fresh, words, also, pics, states = null) => {
    const seen = [];
    const w = await own(name, more);
    const { page, call, ext } = w;
    try {
      const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
        .map((x) => ({ id: x.input.uri.path.split("/")[1], label: x.label, active: x.isActive }));`);
      /* What the icon file a tab is given shows (readIcon), from its image's URL. */
      const lookOf = async (image) => {
        const url = (/url\("?([^")]+)"?\)/.exec(String(image || '')) || [])[1];
        if (!url) return { error: `no image URL in ${String(image).slice(0, 120)}` };
        return page.evaluate(readIcon, url).catch((e) => ({ error: String(e && e.message || e).slice(0, 200) }));
      };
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
      const icons = async (which, claude, keep = true) => {
        const want = { claude: iconName('claude', claude, which), codex: iconName('codex', 'waiting', which), opencode: iconName('opencode', 'stopped', which) };
        const got = await until(async () => {
          const now = {};
          for (const agent of Object.keys(want)) now[agent] = await iconOf(ids[agent]);
          return Object.keys(want).every((a) => fileOf(now[a]) === want[a]) ? now : null;
        }, 15000);
        const now = got || Object.fromEntries(await Promise.all(Object.keys(want).map(async (a) => [a, await iconOf(ids[a])])));
        check(!!got, `${name}, ${which} theme: Claude Code's tab ${claude}, Codex's waiting on its plan's question, OpenCode's stopped, each in its agent's icon (${Object.values(want).join(', ')})`, now);
        const states = { claude, codex: 'waiting', opencode: 'stopped' };
        for (const agent of Object.keys(want)) {
          const px = await lookOf(now[agent]);
          const wrong = wrongIn(px, agent, states[agent], which);
          check(!wrong.length, `${name}, ${which} theme: ${agent}'s tab icon is drawn as ${drawnAs(agent, states[agent])}, the same in either theme`, { wrong, px });
        }
        if (keep) seen.push(Object.fromEntries(Object.entries(now).map(([a, v]) => [a, fileOf(v)])));
        return now;
      };
      await theme('light');
      await icons('light', 'stopped');
      await clear();
      await pics[0]({ on: page, part: TAB_ROW, features: ['chat tab icons'], settle: 800,
        expect: `A row of three tabs in a light theme, titled "${TITLES.claude}", "${TITLES.codex}" and "${TITLES.opencode}". ${words.claude('stopped')} ${words.codex} ${words.opencode} Each icon is clear on the light tab background.${also} The icons at the right end of the row are the editor's own buttons, not tabs.` });
      if (states) {
        await theme('dark');
        await icons('dark', 'stopped', false);
        await clear();
        await states.stopped.dark({ on: page, part: TAB_ROW, features: ['chat tab icons'], settle: 800,
          expect: `A row of three tabs in a dark theme, titled "${TITLES.claude}", "${TITLES.codex}" and "${TITLES.opencode}". ${words.claude('stopped')} ${words.codex} ${words.opencode} Each icon is clear on the dark tab background. The icons at the right end of the row are the editor's own buttons, not tabs.` });
      }

      /* Claude Code's conversation works on a reply that comes a word at a time. */
      await ext('api.test.send(arg.id, arg.text); return true;', { id: ids.claude, text: SLOWLY });
      const working = await until(async () => { const s = await snapshot(ids.claude); return s && s.activity === 'working' ? s : null; }, 15000);
      check(!!working, `${name}: Claude Code's conversation runs a turn`, await snapshot(ids.claude));
      for (const [n, which] of [[1, 'dark'], [2, 'light']]) {
        await theme(which);
        await icons(which, 'working');
        await clear();
        await pics[n]({ on: page, part: TAB_ROW, features: ['chat tab icons'], settle: 800,
          expect: `A row of three tabs in a ${which} theme, titled "${TITLES.claude}", "${TITLES.codex}" and "${TITLES.opencode}". ${words.claude('working')} ${words.codex} ${words.opencode} Each icon is clear on the ${which} tab background.${also} The icons at the right end of the row are the editor's own buttons, not tabs.` });
      }
      const ended = await until(async () => { const s = await snapshot(ids.claude); return s && s.activity === 'stopped' ? s : null; }, 60000);
      check(!!ended, `${name}: Claude Code's turn ends`, await snapshot(ids.claude));
      if (states && ended) {
        /* Brings Claude Code's tab, the first of the row, to the front, so that the replies of its next turns are read
           as they come and its title has no bell until the reply is marked unread. */
        await call('await vscode.commands.executeCommand("workbench.action.openEditorAtIndex1"); return true;');
        const inFront = await until(async () => (((await tabs()) || []).find((x) => x.id === ids.claude && x.active) || null), 10000, 200);
        check(!!inFront, `${name}: Claude Code's tab, the first of the row, comes to the front`, await tabs());
        const labelOf = async () => (((await tabs()) || []).find((x) => x.id === ids.claude) || {}).label || '';
        /* Checks Claude Code's tab in `state` and theme `which`: its icon must be the file Agent Tower draws for that
           state, the one with the bell when `unread`, and its title must be its own with nothing after it; then `pic`
           takes the row. */
        const claudeIs = async (state, which, pic, { unread = false, why } = {}) => {
          await theme(which);
          const want = iconName('claude', state, which, unread);
          const got = await until(async () => {
            const v = fileOf(await iconOf(ids.claude));
            const l = await labelOf();
            return v === want && l === TITLES.claude ? { icon: v, label: l } : null;
          }, 20000, 200);
          check(!!got, `${name}, ${which} theme: ${why}, Claude Code's tab has the ${state} icon${unread ? ' with the bell' : ''} (${want}) and nothing after its title`,
            { icon: fileOf(await iconOf(ids.claude)), label: await labelOf() });
          const label = await labelOf();
          check(!OLD_BELLS.some((b) => label.includes(b)), `${name}, ${which} theme: ${why}, no bell after Claude Code's tab title`, label);
          const px = await lookOf(await iconOf(ids.claude));
          const wrong = wrongIn(px, 'claude', state, which, unread);
          check(!wrong.length, `${name}, ${which} theme: ${why}, Claude Code's tab icon is drawn as ${drawnAs('claude', state)}${unread ? ', with a white bell edged in black on its bottom right corner' : ''}`, { wrong, px });
          await clear();
          await pic({ on: page, part: TAB_ROW, features: ['chat tab icons'], settle: 800,
            expect: `A row of three tabs in a ${which} theme, the first one in front, titled "${TITLES.claude}" with nothing after the title. Its icon is ${FIGURE('claude')}, ${MARKS[state]}${unread ? `, and a small white bell edged in black on the icon's bottom right corner, the mark of a reply not read, easy to see on the orange square and the ${which} tab bar` : ''}. ${words.codex} ${words.opencode} Not: Claude Code's starburst logo, Codex's knot or OpenCode's frame; a hollow ring or a blue dot; a golden bell or any mark after a title.` });
        };
        /* Only its background command runs once the turn has ended: a green ring. */
        await ext('api.test.send(arg.id, arg.text); return true;', { id: ids.claude, text: BACKGROUND });
        const bg = await until(async () => { const s = await snapshot(ids.claude); return s && s.activity === 'background' ? s : null; }, 20000, 200);
        check(!!bg, `${name}: once its turn has ended, Claude Code's conversation has only its background command running`, await snapshot(ids.claude));
        if (bg) {
          for (const which of ['dark', 'light']) await claudeIs('background', which, states.background[which], { why: 'only its background command running' });
          const back = await until(async () => { const s = await snapshot(ids.claude); return s && s.activity === 'stopped' && Number(s.lastReplyAt) > Number(bg.lastReplyAt) ? s : null; }, 120000, 500);
          check(!!back, `${name}: once its background command has ended, Claude Code's conversation replies on its own and stops`, await snapshot(ids.claude));
        }
        /* A plan question for the user, asked after the user's last message, gives a red dot. */
        const plans = await ext('return api.test.plan().dir;');
        const plan = path.join(plans, `${ids.claude}.json`);
        writeJson(plan, { format: 1, nodes: [{ title: 'Pick a port', state: 'waiting', waitingOn: 'user', question: 'Which port should the server listen on?', asked: new Date(Date.now() + 1000).toISOString() }] });
        for (const which of ['dark', 'light']) await claudeIs('waiting', which, states.waiting[which], { why: 'a question in its plan waiting for the user' });
        writeJson(plan, { format: 1, nodes: [{ title: 'Pick a port', state: 'done' }] });
        /* Stopped, its reply marked unread: the stopped icon with the bell, and nothing after the title. */
        await call('return vscode.commands.executeCommand("agentTower.chat.markUnread", arg);', ids.claude);
        for (const which of ['dark', 'light']) await claudeIs('stopped', which, states.unread[which], { unread: true, why: 'stopped with its reply marked unread' });
      }
      if (states && states.antigravity) await antigravityTab({ w, check, until, sleep, tabs, iconOf, lookOf, theme, clear, snapshot, ids, pics: states.antigravity });
      const kept = await officials();
      check(Object.keys(kept).length === more.length && Object.values(kept).every((v) => v === STAND_IN_VERSION),
        `${name}: ${more.length ? 'the stand-ins are still the ones installed: nothing updated them from the Marketplace' : 'still neither is installed'}`, kept);
    } finally {
      await w.close().catch(() => {});
    }
    return seen;
  };

  const claudeLook = (state) => (state === 'working' ? 'filling the icon, with a filled green dot in a black ring on its top right corner' : 'filling the icon, with no dot');
  const words = {
    claude: (state) => `The first tab's icon is ${FIGURE('claude')}, ${claudeLook(state)}.`,
    codex: `The second's is ${FIGURE('codex')}, filling the icon, with a filled red dot in a black ring on its top right corner, as Codex's conversation waits for the user.`,
    opencode: `The third's is ${FIGURE('opencode')}, filling the icon, with no dot. Each letter can be read at the tab's size, and no dot covers it. No tab shows an agent's own logo: no starburst, no knot of loops, no rectangular frame.`,
  };
  const alone = await look('none', [], true, words, '',
    [(o) => shot('tab-icons-none-01-light', o), (o) => shot('tab-icons-none-02-dark-working', o), (o) => shot('tab-icons-none-03-light-working', o)],
    { stopped: { dark: (o) => shot('tab-icons-claude-01-dark-stopped', o) },
      background: { dark: (o) => shot('tab-icons-claude-02-dark-background', o), light: (o) => shot('tab-icons-claude-03-light-background', o) },
      waiting: { dark: (o) => shot('tab-icons-claude-04-dark-waiting', o), light: (o) => shot('tab-icons-claude-05-light-waiting', o) },
      unread: { dark: (o) => shot('tab-icons-claude-06-dark-unread', o), light: (o) => shot('tab-icons-claude-07-light-unread', o) },
      antigravity: {
        stopped: { dark: (o) => shot('tab-icons-antigravity-01-dark-stopped', o), light: (o) => shot('tab-icons-antigravity-02-light-stopped', o) },
        working: { dark: (o) => shot('tab-icons-antigravity-03-dark-working', o), light: (o) => shot('tab-icons-antigravity-04-light-working', o) },
        waiting: { dark: (o) => shot('tab-icons-antigravity-05-dark-waiting', o), light: (o) => shot('tab-icons-antigravity-06-light-waiting', o) },
        supervisor: { dark: (o) => shot('tab-icons-antigravity-07-dark-supervisor', o), light: (o) => shot('tab-icons-antigravity-08-light-supervisor', o) } } });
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

module.exports = { run, pack, readIcon, wrongIn, iconName, fileOf, isUnread, tabIconFile, FILES, TITLES };
