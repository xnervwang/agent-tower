// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's sign-in page and the parts of its page that go with an account, for
 * test/vscode/chat/run.js on the fake backend, each a step of its own. Every one opens a new Claude Code conversation
 * on a channel of agentTower.chat.claude.channels that starts the stand-in claude program (helper/claude-stand-in.js),
 * with the workspace folder marked trusted as Claude Code records it, and puts the channel setting and its tab back as
 * they were.
 *
 *   signIn          (claude-signin) With no sign-in found the page is the sign-in page Claude Code's panel shows over a
 *                   session: the "Claude Code" wordmark, "How do you want to sign in?", Claude.ai subscription, Anthropic
 *                   Console and Bedrock, Foundry, or Vertex, and Cancel. Anthropic Console shows "Signing in…" with
 *                   Back while VS Code's terminal runs `claude auth login --console`, Claude.ai subscription the same
 *                   for `claude auth login`; the terminal closing brings the ways in back, and so does Back. Cancel
 *                   shows the conversation, and a turn the program refuses for want of a sign-in brings the page back
 *                   saying so. The engine takes a channel's program for the claude program itself only by its name,
 *                   and for a wrapper that decides the sign-in otherwise, so the channel's program is a launcher named
 *                   claude: it starts the stand-in, and for `auth` writes its arguments to a log and waits on its
 *                   terminal until the terminal closes. On Windows that launcher would be a .cmd, which this step does
 *                   not write; the step runs on Linux and macOS.
 *   switchAccount   (claude-switch-account) With an API key, which is an Anthropic sign-in, the command menu's Account
 *                   section has Switch account and Sign out under Account and usage; Switch account shows the sign-in
 *                   page with its Cancel, which shows the conversation again, as /login typed in full does.
 *   transcripts     (claude-transcripts) After a turn of the stand-in that writes the session's transcript where
 *                   Claude Code keeps it, the info box's Transcripts row names that folder from the home folder,
 *                   ~/.claude/projects/<folder named after the project>, and a click copies that.
 *   exportSession   (claude-export) The command menu's Export session opens the dialog "Export session" with "Plain
 *                   text, N characters", Copy to clipboard and Save to file; Copy puts the session's text on the
 *                   clipboard and says "Copied to clipboard"; Save to file opens it as an untitled editor named
 *                   <time>-<first message>.txt in the conversation's folder and VS Code's Save As, which the step
 *                   cancels. The editor is looked for among the window's editors, not taken as the active one: closing
 *                   the dialog gives the message box the focus again, as the panel's does, and on macOS that makes the
 *                   chat's editor group the active one while Save As is up. Whatever the checks find, the step reverts
 *                   and closes the editor, so that no later step meets VS Code's prompt to save it.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { helpers, frameWith } = require('./window');
const refused = require('../helper/stand-in-turns/t5-signin-refused');
const reply = require('../helper/stand-in-turns/t5-signin-reply');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';
const CHANNEL = 'Stand-in';
/* The terminal Sign In to an Agent opens for the Claude Code channel (chat/src/host/sign-in.js). */
const TERMINAL = `Claude Code: Sign In (${CHANNEL})`;
/* The variables of a channel with no sign-in: none of the providers, keys or tokens the program would sign in with,
   whatever the window's own environment holds. */
const NO_SIGN_IN = Object.freeze({ CLAUDE_CODE_USE_BEDROCK: '0', CLAUDE_CODE_USE_VERTEX: '0', CLAUDE_CODE_USE_FOUNDRY: '0',
  ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '' });
/* A made-up key: the engine reads that the program signs in with an API key, and the stand-in reads no key. */
const MADE_UP_KEY = 'made-up-key-for-the-window-test';
/* The ways in, in the order Claude Code's panel lists them, with the line under each. */
const WAYS = Object.freeze([
  { label: 'Claude.ai subscription', note: 'Individual, Team, or Enterprise', main: true },
  { label: 'Anthropic Console', note: 'Pay for API usage. Creates an API key in your organization’s Claude Code workspace.', main: false },
  { label: 'Bedrock, Foundry, or Vertex', note: 'Setup guide', main: false },
]);
/* What the page says over the question after a turn refused for want of a sign-in, part by part, and its link. */
const REFUSED_LINES = Object.freeze(['The last request was refused.', 'Select Cancel to see why. If your sign-in expired, sign in again.', 'Troubleshooting']);
const TERMINAL_LINE = 'Complete the sign-in in the terminal.';

/* What the page shows of its sign-in page, and where its keyboard focus is. The heading's title is the official
   wordmark's name, for a screen reader, when the heading is that drawing, and otherwise its text. `wordmark` holds
   that drawing's box and inks, the column's left edge and width, the page's text size, and how far under it the step
   starts; `art` holds the welcome art's box and file, whether it is drawn and loaded, and how it is cut. */
function readSignIn() {
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = document.getElementById('clSignIn');
  const input = document.getElementById('input');
  const others = [...document.body.children].filter((n) => n !== box && n.tagName !== 'SCRIPT');
  const base = { agent: document.body.dataset.agent || '', status: document.body.dataset.status || '', log: t(document.getElementById('log')),
    inert: others.filter((n) => n.inert).length, others: others.length, inInput: !!input && document.activeElement === input };
  if (!box) return { ...base, made: false, shown: false };
  const logo = box.querySelector('.signin-logo');
  const err = box.querySelector('.signin-error');
  const art = logo && logo.querySelector(':scope > div[aria-hidden="true"] > svg[role="img"]');
  const r2 = (n) => Math.round(n * 100) / 100;
  const strong = () => { const e = document.createElement('span'); e.style.color = 'var(--signin-ink-strong)'; box.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
  const wordmark = art && (() => {
    const b = art.getBoundingClientRect(), step = box.querySelector('.signin-page'), head = box.querySelector('.signin-head');
    return { h: r2(b.height), w: r2(b.width), x: r2(b.left), y: r2(b.top), column: head ? r2(head.getBoundingClientRect().left) : null,
      columnW: head ? r2(head.getBoundingClientRect().width) : null, under: step ? r2(step.getBoundingClientRect().top - b.bottom) : null,
      fs: parseFloat(getComputedStyle(box).fontSize), vw: document.documentElement.clientWidth, ink: getComputedStyle(art).color, strong: strong(),
      fills: [...art.querySelectorAll('path')].map((x) => x.getAttribute('fill')) };
  })();
  const frame = box.querySelector('.signin-art'), img = frame && frame.querySelector('img');
  const pic = frame && img && (() => {
    const b = frame.getBoundingClientRect();
    return { shown: getComputedStyle(frame).display !== 'none' && b.height > 0, x: r2(b.left), y: r2(b.top), w: r2(b.width), h: r2(b.height),
      src: img.getAttribute('src') || '', loaded: img.complete && img.naturalWidth === 440 && img.naturalHeight === 189, alt: img.alt, cut: getComputedStyle(img).clipPath,
      light: document.body.classList.contains('vscode-light') || document.body.classList.contains('vscode-high-contrast-light'), vh: innerHeight };
  })();
  return { ...base, made: true, shown: !box.hidden && box.getBoundingClientRect().height > 0, wordmark, art: pic,
    title: art ? art.getAttribute('aria-label') || '' : t(logo), label: logo ? logo.getAttribute('aria-label') || '' : '', onLogo: !!logo && document.activeElement === logo,
    question: t(box.querySelector('.signin-question')), preselected: t(box.querySelector('.signin-preselected')),
    ways: [...box.querySelectorAll('.signin-method')].map((m) => ({ label: t(m.querySelector('.signin-way')), note: t(m.querySelector('.signin-note')), main: m.classList.contains('main') })),
    buttons: [...box.querySelectorAll('.signin-button')].map(t),
    error: err ? [...err.children].map(t).filter(Boolean) : [],
    busy: t(box.querySelector('.signin-busy')), note: t(box.querySelector('.signin-signing-note')) };
}

/* The rows of the command menu as it is drawn: each row's name, under the name of the section it is in. */
function readMenu() {
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const menu = document.getElementById('menu');
  const rows = [];
  let section = '';
  for (const n of menu ? [...menu.children] : []) {
    if (n.classList.contains('panel-section')) section = t(n);
    else if (n.classList.contains('menu-item')) rows.push({ section, name: t(n.querySelector('.menu-name')) });
  }
  return { open: !!menu && !menu.hidden, rows };
}

/* The info box's rows as label and value, and whether it is open. */
function readInfo() {
  const box = document.getElementById('infoBox');
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  return { open: !!box && !box.hidden, rows: box ? [...box.querySelectorAll('.info-row')].map((r) => [t(r.querySelector('.info-label')), t(r.querySelector('.info-value'))]) : [] };
}

/* The Export session dialog as it is drawn, and which of its buttons has the focus. */
function readExport() {
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = document.querySelector('.cl-export-box');
  if (!box) return { open: false };
  const status = box.querySelector('.cl-export-status');
  const size = box.querySelector('.cl-export-size');
  return { open: true, title: t(box.querySelector('.cl-dialog-title')), size: size && !size.hidden ? t(size) : '',
    status: t(status), warn: !!status && status.classList.contains('warn'),
    buttons: [...box.querySelectorAll('.cl-export-actions button')].map((b) => ({ text: t(b), primary: b.classList.contains('primary'), focused: document.activeElement === b })) };
}

/* Claude Code's name for the folder of a project's transcripts: each character that is not a letter or a digit a hyphen. */
const projectName = (folder) => String(folder).replace(/[^a-zA-Z0-9]/g, '-');

/* The launcher named claude that the channel of signIn() starts (see above); `log` gets the arguments of `auth`. */
function launcher(dir, log) {
  const q = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'claude');
  fs.writeFileSync(file, ['#!/bin/sh',
    `if [ "$1" = auth ]; then printf '%s\\n' "$*" >> ${q(log)}; exec cat > /dev/null; fi`,
    `exec ${q(process.execPath)} ${q(STAND_IN)} "$@"`, ''].join('\n'), { mode: 0o755 });
  return file;
}

/* The lines the stand-in and its turns wrote to `log` (CLAUDE_STAND_IN_LOG), and the lines of a launcher's log. */
const jsonLines = (log) => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
const textLines = (log) => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } };

/* What the steps share: t { page, call, check, until, sleep, folder }. */
function kit(t) {
  const { page, call, until, check, folder } = t;
  const { setting, exec, viaUi } = helpers(call);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const channelsNow = () => call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const trust = async () => {
    const r = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted, key: t.key };`, folder);
    return check(!!r && r.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', r);
  };
  /* A new Claude Code conversation in a tab of its own: its id and the frame of its page, or null. */
  const open = async () => {
    const known = ((await tabs()) || []).map((x) => x.id);
    await exec('agentTower.chat.newClaudeConversation');
    const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    if (!check(!!id, 'New Claude Code Conversation opens a tab of its own', await tabs())) return null;
    const f = await frameWith(page, '#input', 30000, id);
    const agent = f ? await f.evaluate(() => document.body.dataset.agent || '') : '';
    if (!check(!!f && agent === 'Claude Code', "its chat page is a Claude Code conversation's", { page: !!f, agent })) return { id, f: null };
    return { id, f };
  };
  /* Sends `words` from the message box and waits for the page to say the turn ended with `seen` in the log. */
  const send = async (f, words, seen) => {
    await f.fill('#input', words);
    await f.press('#input', 'Enter');
    return until(async () => { const r = await f.evaluate(readSignIn); return r.status === 'idle' && r.log.includes(seen) ? r : null; }, 60000, 300);
  };
  /* Opens the command menu with "/" in the empty message box and waits for its rows. */
  const openMenu = async (f) => {
    await f.fill('#input', '/');
    return until(async () => { const m = await f.evaluate(readMenu); return m.open && m.rows.length ? m : null; }, 10000);
  };
  const pick = (f, name) => f.locator('#menu .menu-item', { has: f.locator('.menu-name', { hasText: new RegExp(`^${name}$`) }) }).first().click();
  /* Before a picture of page `f`'s sign-in page: the pointer on its heading, then on the empty part of the activity bar,
     with no VS Code tooltip left showing. Left where the last click was, it would light a way in drawn there since; the
     page keeps what it last had under the pointer once the pointer leaves it, so the heading comes first. The tooltip a
     panel tab showed as the terminal's panel opened stays until the window itself hears the pointer move. */
  const still = async (f) => {
    await f.hover('#clSignIn .signin-logo').catch(() => {});
    await page.mouse.move(24, 600).catch(() => {});
    await until(async () => !(await page.locator('.workbench-hover-container').first().isVisible().catch(() => false)) || null, 5000);
  };
  return { setting, exec, viaUi, tabs, closeTab, channelsNow, trust, open, send, openMenu, pick, still };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function signIn(t) {
  const { page, call, check, shot, until, sleep, root } = t;
  if (process.platform === 'win32') {
    console.log('  note  claude-signin runs on Linux and macOS: its channel needs a program named claude, which on Windows would be a .cmd launcher');
    return;
  }
  const k = kit(t);
  const was = await k.channelsNow();
  const log = path.join(root, 'claude-signin-stand-in.jsonl');
  const authLog = path.join(root, 'claude-signin-auth.log');
  const program = launcher(path.join(root, 'claude-signin-bin'), authLog);
  const terminals = () => call(`return vscode.window.terminals.filter((x) => x.name === arg).map((x) => { const o = x.creationOptions || {};
    return { shellPath: o.shellPath || "", shellArgs: Array.isArray(o.shellArgs) ? o.shellArgs : [] }; });`, TERMINAL);
  const closeTerminals = () => call('const ts = vscode.window.terminals.filter((x) => x.name === arg); for (const x of ts) x.dispose(); return ts.length;', TERMINAL).catch(() => 0);
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: CHANNEL, program, args: [], env: { ...NO_SIGN_IN, CLAUDE_STAND_IN_LOG: log } }]);
    if (!await k.trust()) return;

    // CS1. The page with no sign-in found: the sign-in page over the whole conversation.
    const o = await k.open();
    if (!o || !o.f) return;
    id = o.id;
    const f = o.f;
    const read = () => f.evaluate(readSignIn);
    const first = await until(async () => { const r = await read(); return r.shown && r.ways.length ? r : null; }, 30000);
    const s = first || await read();
    check(!!first && s.title === 'Claude Code' && s.label === 'Sign in to Claude Code' && s.question === 'How do you want to sign in?',
      'with no sign-in found, the page is the sign-in page: the "Claude Code" wordmark, named Sign in to Claude Code, and "How do you want to sign in?"', s);
    check(JSON.stringify(s.ways) === JSON.stringify(WAYS) && JSON.stringify(s.buttons) === JSON.stringify(['Cancel']) && !s.error.length,
      'its ways in are Claude.ai subscription (the main one), Anthropic Console and Bedrock, Foundry, or Vertex, each with its line, and Cancel under them; no refusal is said', s);
    check(s.inert > 0 && s.inert === s.others && s.onLogo, 'the rest of the page is out of reach under it, and the wordmark has the focus', s);
    /* The panel's [data-look=new] .logo svg is min(1.5em, 11vw) high, with the width its 172 by 24 drawing gives that
       height, and 14px of space under it. */
    const wm = s.wordmark, high = wm ? Math.min(1.5 * wm.fs, 0.11 * wm.vw) : 0;
    check(!!wm && Math.abs(wm.h - high) <= 0.5 && Math.abs(wm.w - high * 172 / 24) <= 0.5 && Math.abs(wm.under - 14) <= 0.5 && Math.abs(wm.x - wm.column) <= 0.5
      && wm.ink === wm.strong && wm.fills.length === 11 && wm.fills[0] === '#D97757' && wm.fills.slice(1).every((x) => x === 'currentColor'),
      `the heading is Claude Code's official wordmark, ${Math.round(high * 100) / 100} by ${Math.round(high * 172 / 24 * 100) / 100}px at the column's left with 14px under it, with an orange starburst and the name in the strong ink, as in the Claude Code panel`, wm);
    await shot('claude-signin-01-page', { features: ['claude-signin-page'], part: EDITOR,
      expect: 'A Claude Code chat tab whose whole page is a sign-in page, its column centred near the top: the Claude Code panel\'s welcome art (a pixel-art night scene: an orange figure standing on a dotted ground line, grey clouds, a white crescent moon and small stars), under it the heading, Claude Code\'s official wordmark (its orange starburst and "Claude Code" in its own serif lettering), under it "How do you want to sign in?", then three cards: "Claude.ai subscription" with "Individual, Team, or Enterprise" on a filled terracotta-orange card (Claude\'s clay, a shade darker than the orange of Claude Code\'s own buttons) with white words; then, in one box with a thin border, "Anthropic Console" with "Pay for API usage. Creates an API key in your organization’s Claude Code workspace." in grey, and "Bedrock, Foundry, or Vertex" with "Setup guide" and an arrow-out-of-a-box icon at its right end. Under them a small outlined "Cancel" button. No message box, no conversation and no red text on the page.' });

    /* The panel's welcome art over the heading ([data-look=new] .asciiArtContainer) is as wide as the column with a 440
       by 189 shape, sits 8px over the heading, comes from the theme's file and has loaded. On a page at most 600px high
       it is a strip with a 440 by 74 shape, at least 5.2 times the text size high, cut to the figure and the ground; on
       a page at most 400px high it is not shown. The page's own files load at addresses that end in the install stamp
       as a query, so the file is matched by its address without the query. */
    const artOk = (v, tall) => {
      const a = v && v.art, w = v && v.wordmark;
      if (!a || !w || !a.loaded || !a.src.split(/[?#]/)[0].endsWith(a.light ? '/welcome-art-light.svg' : '/welcome-art-dark.svg') || a.alt !== 'Welcome to Claude Code') return false;
      if (tall === 'none') return !a.shown;
      const high = tall ? a.w * 189 / 440 : Math.max(a.w * 74 / 440, Math.min(5.2 * w.fs, 0.168 * w.vw - 5));
      return a.shown && Math.abs(a.w - w.columnW) <= 0.5 && Math.abs(a.x - w.column) <= 0.5 && Math.abs(a.h - high) <= 0.5 && Math.abs(w.y - a.y - a.h - 8) <= 0.5
        && (tall ? a.cut === 'none' : /^polygon\(/.test(a.cut));
    };
    check(artOk(s, true), `over the heading is the Claude Code panel's welcome art, ${s.art ? `${s.art.w} by ${s.art.h}px` : 'none'}, as wide as the column with a 440 by 189 shape, 8px above the heading, from the theme's file`, s.art);
    {
      const stack = (share) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 1, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', share);
      /* Makes the tab's page about `want` px high, setting the top group's share of the editor area again from the
         height each try gave. */
      const tallAs = async (want) => {
        let share = Math.min(0.95, want / 800), g = null;
        for (let tries = 0; tries < 8; tries++) {
          await stack(share);
          g = await frameWith(page, '#input', 10000, id);
          const h = g ? await until(() => g.evaluate(() => window.innerHeight).catch(() => 0), 5000) : 0;
          if (!h) return null;
          if (Math.abs(h - want) <= 6) return g;
          share = Math.min(0.97, Math.max(0.05, share * want / h));
        }
        return null;
      };
      for (const [want, tall] of [[560, false], [380, 'none']]) {
        const g = await tallAs(want);
        if (!check(!!g, `the sign-in page about ${want}px high`)) continue;
        const r = await until(async () => { const x = await g.evaluate(readSignIn).catch(() => null); return artOk(x, tall) ? x : null; }, 5000) || await g.evaluate(readSignIn).catch(() => null);
        check(artOk(r, tall), tall === 'none' ? `on a page ${r && r.art ? r.art.vh : '?'}px high no welcome art, as the Claude Code panel shows none under 400px`
          : `on a page ${r && r.art ? r.art.vh : '?'}px high the welcome art a strip ${r && r.art ? r.art.h : '?'}px high cut to the figure and the ground, as the Claude Code panel's under 600px`, r && r.art);
      }
      await call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{}] }); return true;').catch(() => {});
      await until(async () => { const g = await frameWith(page, '#input', 10000, id); const h = g ? await g.evaluate(() => window.innerHeight).catch(() => 0) : 0; return h > 600 || null; }, 10000);
    }

    // CS2. Anthropic Console: "Signing in…" with Back while the terminal runs the program's Console sign-in.
    const signing = async (label, args, where) => {
      await k.viaUi('agentTower.chat.signIn', () => f.locator('#clSignIn .signin-way', { hasText: label }).first().click());
      const busy = await until(async () => { const r = await read(); return r.shown && r.busy === 'Signing in…' && r.note === TERMINAL_LINE ? r : null; }, 20000);
      check(!!busy && JSON.stringify(busy.buttons) === JSON.stringify(['Back']) && !busy.ways.length,
        `${where}: the page says "Signing in…" and "${TERMINAL_LINE}" with Back, the ways in gone`, busy || await read());
      const opened = await until(async () => { const x = await terminals(); return x && x.length === 1 ? x[0] : null; }, 10000);
      check(!!opened && opened.shellPath === program && JSON.stringify(opened.shellArgs) === JSON.stringify(args),
        `${where}: VS Code's terminal "${TERMINAL}" runs the channel's program with ${args.join(' ')}`, { opened, all: await terminals() });
      const ran = await until(() => textLines(authLog).includes(args.join(' ')) || null, 15000);
      check(!!ran, `${where}: and the program in it is started with those arguments`, textLines(authLog));
      return !!busy;
    };
    if (await signing('Anthropic Console', ['auth', 'login', '--console'], 'Anthropic Console')) {
      await k.still(f);
      await shot('claude-signin-02-signing', { features: ['claude-signin-page'], part: EDITOR,
        expect: 'The same tab, its sign-in page now saying, under the heading, Claude Code\'s official wordmark, a small spinner and "Signing in…" in bold, under it "Complete the sign-in in the terminal." and a small outlined "Back" button; no ways in, no Cancel and no message box.' });
    }
    // CS3. The terminal closing brings the ways in back.
    await closeTerminals();
    const back = await until(async () => { const r = await read(); return r.shown && r.ways.length === 3 && !r.busy ? r : null; }, 15000);
    check(!!back && JSON.stringify(back.buttons) === JSON.stringify(['Cancel']), 'the sign-in\'s terminal closing, with no sign-in found, brings the ways in back', back || await read());

    // CS4. Claude.ai subscription: the same, for the program's default sign-in; Back brings the ways in back.
    if (await signing('Claude.ai subscription', ['auth', 'login'], 'Claude.ai subscription')) {
      await f.locator('#clSignIn .signin-signing .signin-button', { hasText: 'Back' }).first().click();
      const ways = await until(async () => { const r = await read(); return r.shown && r.ways.length === 3 ? r : null; }, 10000);
      check(!!ways && JSON.stringify(ways.buttons) === JSON.stringify(['Cancel']), 'Back brings the ways in back', ways || await read());
    }
    await closeTerminals();
    check(!!await until(async () => ((await terminals()) || []).length === 0 || null, 10000), 'and its terminal closes', await terminals());

    // CS5. Cancel shows the conversation, with the keyboard in its message box.
    await f.locator('#clSignIn .signin-button', { hasText: 'Cancel' }).first().click();
    const gone = await until(async () => { const r = await read(); return !r.shown ? r : null; }, 10000);
    check(!!gone && gone.inert === 0 && gone.inInput, 'Cancel puts the sign-in page away: the conversation is in reach again and the message box has the keyboard', gone || await read());

    // CS6. A turn the program refuses for want of a sign-in brings the page back, saying so.
    const words = '[turn:t5-signin-refused] Hello';
    await f.fill('#input', words);
    await f.press('#input', 'Enter');
    const again = await until(async () => { const r = await read(); return r.shown && r.error.length && r.ways.length ? r : null; }, 30000);
    check(jsonLines(log).some((l) => l.received === words), 'the message goes to the stand-in claude program of the channel', jsonLines(log));
    check(!!again && JSON.stringify(again.error) === JSON.stringify(REFUSED_LINES) && again.question === 'How do you want to sign in?' && JSON.stringify(again.buttons) === JSON.stringify(['Cancel']),
      'a turn refused for want of a sign-in brings the sign-in page back with "The last request was refused." and "Select Cancel to see why. If your sign-in expired, sign in again." over the question, and its Troubleshooting link', again || await read());
    await k.still(f);
    await shot('claude-signin-03-refused', { features: ['claude-signin-page'], part: EDITOR,
      expect: 'The sign-in page again: under the heading, Claude Code\'s official wordmark, a red circled "!" and, beside it, "The last request was refused." on its own line, "Select Cancel to see why. If your sign-in expired, sign in again." under it (wrapping where the column ends) and an underlined "Troubleshooting" link; then "How do you want to sign in?", the three ways in as before, none of them lit as if the pointer were on it, and the outlined "Cancel" button. The tab\'s title is the message sent, "[turn:t5-signin-refused]…".' });
    await f.locator('#clSignIn .signin-button', { hasText: 'Cancel' }).first().click();
    const why = await until(async () => { const r = await read(); return !r.shown && r.log.includes(refused.WORDS) ? r : null; }, 10000);
    check(!!why && why.log.includes(words), `Cancel then shows the conversation, where the turn says why: "${refused.WORDS}"`, why || await read());
    await shot('claude-signin-04-why', { features: ['claude-signin-page'], part: EDITOR,
      expect: `The conversation, no sign-in page over it: the message "${words}" in its bubble and, after it, the turn's error on a line with a red dot: "Not logged in" in red, then " · Please run /login"; the message box at the bottom, empty, with its focus border.` });
  } finally {
    await closeTerminals();
    if (id) await k.closeTab(id);
    await k.setting('agentTower.chat.claude.channels', was).catch(() => {});
    await sleep(500);
  }
}

/* A channel that starts the stand-in with Node and signs in with an API key. */
const keyed = (log) => [{ name: CHANNEL, program: process.execPath, args: [STAND_IN], env: { ...NO_SIGN_IN, ANTHROPIC_API_KEY: MADE_UP_KEY, CLAUDE_STAND_IN_LOG: log } }];

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function switchAccount(t) {
  const { page, check, shot, until, sleep, root } = t;
  const k = kit(t);
  const was = await k.channelsNow();
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', keyed(path.join(root, 'claude-switch-stand-in.jsonl')));
    if (!await k.trust()) return;
    const o = await k.open();
    if (!o || !o.f) return;
    id = o.id;
    const f = o.f;
    const read = () => f.evaluate(readSignIn);
    const ready = await until(async () => { const r = await read(); return r.status ? r : null; }, 30000);
    check(!!ready && !ready.shown, 'with an API key the page shows the conversation, not the sign-in page', ready || await read());

    // CA1. The Account section has Switch account and Sign out under Account and usage.
    const menu = await until(async () => { const m = await k.openMenu(f); return m && m.rows.some((r) => r.name === 'Switch account') ? m : null; }, 20000);
    const names = menu ? menu.rows.map((r) => r.name) : [];
    const at = names.indexOf('Account and usage');
    check(at >= 0 && names[at + 1] === 'Switch account' && names[at + 2] === 'Sign out' && menu.rows[at + 1].section === menu.rows[at].section,
      'the command menu\'s Account section has Switch account and Sign out after Account and usage', menu || await f.evaluate(readMenu));

    // CA2. Switch account shows the sign-in page with its Cancel.
    await k.pick(f, 'Switch account');
    const shown = await until(async () => { const r = await read(); return r.shown && r.ways.length ? r : null; }, 10000);
    check(!!shown && shown.title === 'Claude Code' && shown.question === 'How do you want to sign in?' && JSON.stringify(shown.ways) === JSON.stringify(WAYS)
      && JSON.stringify(shown.buttons) === JSON.stringify(['Cancel']) && !shown.error.length,
    'Switch account shows the sign-in page over the conversation, its ways in and Cancel', shown || await read());
    await k.still(f);
    await shot('claude-switch-01-page', { features: ['claude-switch-account'], part: EDITOR,
      expect: 'A Claude Code chat tab covered by its sign-in page: the Claude Code panel\'s welcome art (a pixel-art night scene: an orange figure standing on a dotted ground line, grey clouds, a white crescent moon and small stars), under it the heading, Claude Code\'s official wordmark (its orange starburst and "Claude Code" in its own serif lettering), "How do you want to sign in?", the filled card "Claude.ai subscription" with "Individual, Team, or Enterprise", the bordered box with "Anthropic Console" and "Bedrock, Foundry, or Vertex" (an arrow-out-of-a-box icon at its right end), and the outlined "Cancel" button under them. No red text, no command menu and no message box.' });

    // CA3. Cancel shows the conversation again.
    await f.locator('#clSignIn .signin-button', { hasText: 'Cancel' }).first().click();
    const gone = await until(async () => { const r = await read(); return !r.shown ? r : null; }, 10000);
    check(!!gone && gone.inert === 0 && gone.inInput, 'Cancel shows the conversation again, the message box with the keyboard', gone || await read());

    // CA4. /login typed in full does the same; Esc on the ways in is Cancel.
    await f.fill('#input', '/login');
    await f.press('#input', 'Enter');
    const typed = await until(async () => { const r = await read(); return r.shown && r.ways.length ? r : null; }, 10000);
    check(!!typed && JSON.stringify(typed.buttons) === JSON.stringify(['Cancel']), '/login typed in full shows the same page', typed || await read());
    if (typed) {
      await page.keyboard.press('Escape');
      const off = await until(async () => { const r = await read(); return !r.shown ? r : null; }, 10000);
      check(!!off && off.inInput, 'Esc on its ways in is Cancel', off || await read());
    }
  } finally {
    if (id) await k.closeTab(id);
    await k.setting('agentTower.chat.claude.channels', was).catch(() => {});
    await sleep(500);
  }
}

/* A conversation on the keyed channel that has played one turn of t5-signin-reply: { id, f, words, transcript }, or
   null. `log` is the stand-in's log. */
async function withTurn(t, k, log, words) {
  const { check, until } = t;
  await k.setting('agentTower.chat.claude.channels', keyed(log));
  if (!await k.trust()) return null;
  const o = await k.open();
  if (!o || !o.f) return o;
  const sent = `${reply.TAG} ${words}`;
  const ended = await k.send(o.f, sent, reply.REPLY);
  const transcript = await until(() => { const l = jsonLines(log).find((x) => x.transcript); return l ? l.transcript : null; }, 5000);
  check(!!ended && jsonLines(log).some((l) => l.received === sent) && !!transcript && fs.existsSync(transcript),
    'the message plays the stand-in\'s turn, which writes the session\'s transcript where Claude Code keeps it and replies', { ended: !!ended, log: jsonLines(log) });
  return ended ? { ...o, words: sent, transcript } : { ...o, f: null };
}

/* Takes away a transcript a turn wrote, and its folder once empty, so that the session lists of later steps do not
   show the conversation. */
function dropTranscript(file) {
  if (!file) return;
  try { fs.rmSync(file, { force: true }); fs.rmdirSync(path.dirname(file)); } catch (_) { /* in use, or the folder holds more */ }
}

/* t: { page, call, check, shot, until, sleep, folder, root, home } */
async function transcripts(t) {
  const { call, check, shot, until, sleep, folder, root, home } = t;
  const k = kit(t);
  const was = await k.channelsNow();
  let o = null;
  try {
    o = await withTurn(t, k, path.join(root, 'claude-transcripts-stand-in.jsonl'), 'Where is the lantern?');
    if (!o || !o.f) return;
    const f = o.f;

    // CT1. The info box names the transcripts' folder from the home folder.
    await f.click('#infoBtn');
    const info = await until(async () => { const r = await f.evaluate(readInfo); return r.open && r.rows.length ? r : null; }, 10000);
    const row = info ? info.rows.find((r) => r[0] === 'Transcripts') : null;
    let real = folder;
    try { real = fs.realpathSync(folder); } catch (_) { /* as given */ }
    /* The folder as VS Code gives it to the engine, which starts the program in it: on Windows its drive letter is in
       lower case, and the program names its folder of transcripts after it so (d--a-…, where the step's own path gives
       D--a-…). */
    const given = await call('return vscode.Uri.file(arg).fsPath;', folder).catch(() => folder);
    const names = [...new Set([projectName(given), projectName(folder), projectName(real)])];
    const want = (name) => ['~', '.claude', 'projects', name].join(path.sep);
    const kept = path.basename(path.dirname(o.transcript));
    /* The folder as the projects folder lists it, which the box shows. A file system that matches names whatever the
       case of their letters puts the transcript into a folder an earlier step made from the step's own path (C--a-…,
       where the program's path gives c--a-…), and that folder keeps its name; with no folder of exactly that name the
       transcript can only be in one whose name differs in case. */
    let listed = [];
    try { listed = fs.readdirSync(path.join(home, '.claude', 'projects')); } catch (_) { /* none */ }
    const onDisk = listed.find((n) => n === kept) || listed.find((n) => n.toLowerCase() === kept.toLowerCase()) || kept;
    check(!!row && row[1] === want(onDisk) && path.dirname(o.transcript) === path.join(home, '.claude', 'projects', kept) && names.includes(kept),
    `the info box's Transcripts row names the folder of the session's transcript from the home folder: ${want(onDisk)}`, { info, transcript: o.transcript, home, onDisk });
    await shot('claude-transcripts-01-info', { features: ['claude-info-transcripts'], part: EDITOR,
      expect: `A Claude Code chat tab with the message "${o.words}" and the reply "${reply.REPLY}". Above the message box, opened from its "ℹ" button, a box of rows, each a grey label and its value; one of them is Transcripts with the value "${want(onDisk)}" (it may wrap onto a second line in the box), starting with "~" and not with the home folder's full path, while Project above it is the folder's full path.` });

    // CT2. A click on it copies what it shows.
    await call('await vscode.env.clipboard.writeText(""); return true;');
    if (row) await f.locator('#infoBox .info-row', { has: f.locator('.info-label', { hasText: /^Transcripts$/ }) }).locator('.info-value').first().click();
    const copied = await until(async () => { const c = await call('return vscode.env.clipboard.readText();'); return c ? c : null; }, 5000);
    check(!!row && copied === row[1], 'a click on the value copies it as it is shown', { copied, shown: row && row[1] });
  } finally {
    if (o && o.id) await k.closeTab(o.id);
    await k.setting('agentTower.chat.claude.channels', was).catch(() => {});
    await sleep(500);
    if (o) dropTranscript(o.transcript);
  }
}

/* The name Save to file gives the export of claude-export's turn, " (2)" and on added when an untitled document or a
   file has it already. */
const EXPORT_DOC = /^\d{4}-\d{2}-\d{2}-\d{6}-turnt5-signin-reply-where-is-the-lantern( \(\d+\))?\.txt$/;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function exportSession(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channelsNow();
  let o = null;
  let simple = false;
  /* Reverts and closes each untitled editor of this step's export, shown first so that it is the active editor whichever
     group was. */
  const dropExports = () => call(`const re = new RegExp(arg);
    const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.scheme === "untitled" && re.test(require("path").basename(x.input.uri.path)));
    for (const x of tabs) {
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(x.input.uri), { viewColumn: x.group.viewColumn, preview: false });
      await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
    }
    return tabs.length;`, EXPORT_DOC.source).catch(() => 0);
  try {
    o = await withTurn(t, k, path.join(root, 'claude-export-stand-in.jsonl'), 'Where is the lantern?');
    if (!o || !o.f) return;
    const f = o.f;
    const mark = process.platform === 'darwin' ? '⏺' : '●';
    const text = `\n❯ ${o.words}\n\n${mark} ${reply.REPLY}`;

    // CE1. Export session opens its dialog.
    const menu = await k.openMenu(f);
    check(!!menu && menu.rows.some((r) => r.name === 'Export session'), 'the command menu has Export session', menu);
    await k.pick(f, 'Export session');
    const d = await until(async () => { const r = await f.evaluate(readExport); return r.open ? r : null; }, 10000);
    check(!!d && d.title === 'Export session' && d.size === `Plain text, ${text.length} characters`
      && JSON.stringify((d.buttons || []).map((b) => [b.text, b.primary])) === JSON.stringify([['Copy to clipboard', true], ['Save to file', false]]) && d.buttons[0].focused,
    'Export session opens the dialog "Export session" with "Plain text, N characters", N the length of the session\'s text, Copy to clipboard (the main button, with the focus) and Save to file', d || await f.evaluate(readExport));
    await shot('claude-export-01-dialog', { features: ['claude-export-session'], part: EDITOR,
      expect: `A Claude Code chat tab, dimmed, with a dialog over it, centred across the page and also from top to bottom, as on Claude Code's panel, not near the top: the title "Export session" and a × at its right, the line "Plain text, ${text.length} characters", and two buttons, "Copy to clipboard" filled in the button colour with a focus ring, and "Save to file" outlined beside it.` });

    // CE2. Copy to clipboard copies the session's text.
    await call('await vscode.env.clipboard.writeText(""); return true;');
    await f.locator('.cl-export-actions button', { hasText: 'Copy to clipboard' }).first().click();
    const copied = await until(async () => { const r = await f.evaluate(readExport); return r.open && r.status === 'Copied to clipboard' ? r : null; }, 10000);
    const clip = await call('return vscode.env.clipboard.readText();');
    check(!!copied && !copied.warn && clip === text, `Copy to clipboard says "Copied to clipboard", and the clipboard holds the session as text: your message after ❯, the reply after ${mark}`,
      { dialog: copied || await f.evaluate(readExport), clip, want: text });
    await shot('claude-export-02-copied', { features: ['claude-export-session'], part: EDITOR,
      expect: 'The same dialog "Export session", still centred from top to bottom, its line now a check mark and "Copied to clipboard" in place of the count of characters; the two buttons Copy to clipboard and Save to file under it.' });

    // CE3. Save to file opens the text in an untitled editor named after the time and the first message, and Save As.
    await k.setting('files.simpleDialog.enable', true);
    simple = true;
    await f.locator('.cl-export-actions button', { hasText: 'Save to file' }).first().click();
    const closed = await until(async () => { const r = await f.evaluate(readExport); return r.open ? null : r; }, 10000);
    const doc = await until(() => call(`const re = new RegExp(arg);
      const e = vscode.window.visibleTextEditors.find((v) => v.document.uri.scheme === "untitled" && re.test(require("path").basename(v.document.uri.path)));
      return e ? { name: require("path").basename(e.document.uri.path), dir: require("path").dirname(e.document.uri.fsPath), text: e.document.getText() } : null;`, EXPORT_DOC.source), 10000);
    const saveAs = page.locator('.quick-input-widget input.input').first();
    const asked = await saveAs.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false);
    const offered = asked ? await saveAs.inputValue() : '';
    /* Windows names a folder whatever the case of its letters, and VS Code gives a document's folder with the drive
       letter in lower case. */
    const key = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
    const same = (a, b) => { try { return key(fs.realpathSync(a)) === key(fs.realpathSync(b)); } catch (_) { return key(path.resolve(a)) === key(path.resolve(b)); } };
    /* The untitled editor ends its lines as VS Code's files.eol says, by default as the system does: \r\n on Windows. */
    const inEditor = text.split('\n').join(os.EOL);
    check(!!closed && !!doc && /^\d{4}-\d{2}-\d{2}-\d{6}-turnt5-signin-reply-where-is-the-lantern\.txt$/.test(doc.name) && same(doc.dir, folder) && doc.text === inEditor,
      'Save to file closes the dialog and opens the text in an untitled editor in the conversation\'s folder, named <date>-<time>-<first message>.txt', { doc, folder });
    check(asked && !!doc && offered.endsWith(doc.name), "and VS Code's Save As, which offers that name", { offered, doc: doc && doc.name });
    await shot('claude-export-03-save-as', { features: ['claude-export-session'],
      expect: `VS Code's window: at the top its Save As box, a field holding the conversation's folder and a file name like "2026-12-16-101530-turnt5-signin-reply-where-is-the-lantern.txt" (the date and time those of the step), the file name selected, and under it the folder's files. Beside the chat tab, in an editor group of its own at the right, an editor tab of that name, its text the session: "❯ ${o.words}", an empty line and "${mark} ${reply.REPLY}", partly behind the Save As box.` });
    if (asked) await page.keyboard.press('Escape');
    if (doc) await dropExports();
    const untitled = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.scheme === "untitled").map((x) => x.label);');
    check(!!await until(async () => ((await untitled()) || []).length === 0 || null, 10000) && !(doc && fs.existsSync(path.join(folder, doc.name))),
      'Esc cancels Save As, and the untitled editor closes with nothing saved in the folder', await untitled());
  } finally {
    if (simple) await dropExports();
    if (simple) await k.setting('files.simpleDialog.enable', undefined).catch(() => {});
    if (o && o.id) await k.closeTab(o.id);
    await k.setting('agentTower.chat.claude.channels', was).catch(() => {});
    await sleep(500);
    if (o) dropTranscript(o.transcript);
  }
}

module.exports = { signIn, switchAccount, transcripts, exportSession, readSignIn, readMenu, readInfo, readExport, launcher, projectName, kit, jsonLines, textLines,
  WAYS, REFUSED_LINES, NO_SIGN_IN, CHANNEL, TERMINAL, TERMINAL_LINE, STAND_IN, EDITOR };
