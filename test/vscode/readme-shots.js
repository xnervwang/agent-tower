// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Usage: xvfb-run -a -s "-screen 0 3200x2000x24" node test/vscode/readme-shots.js --pack <dir> --vsix <Agent Tower .vsix>
 *          [--claude-code <version>] [--out <dir>] [--cache <dir>] [<shot> ...]
 *
 * Takes the handbook's screenshots in a separate VS Code install: the current stable release, with Claude Code's and
 * Codex's extensions from the marketplace (Agent Tower runs the claude and codex programs they bring) and this extension
 * from --vsix, so a change shows before it is published. --claude-code picks the Claude Code build. With shot names it
 * takes only those. Needs @vscode/test-electron and playwright-core where node finds them (NODE_PATH), as run.js does,
 * and a display (xvfb-run on Linux).
 *
 * The pack is a folder holding a demo project and demo conversations (its pack.json says which). Each run copies them
 * into a new HOME and workspace under ROOT and rewrites the records to match, so a picture shows only paths under ROOT.
 * Each Claude Code conversation gets a new session id, since other VS Code windows on the machine read the same process
 * table. The Codex conversation's times are moved so that its last message is two hours old.
 *
 * VS Code and the marketplace extensions are kept in --cache between runs; this extension is installed again on each
 * run. The window runs at twice the pixel density, and each picture leaves out the title bar, which names the window.
 */
const crypto = require('crypto');
const cp = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const win = require('./lib/window');

const { sleep, until } = win;
const REPO = path.join(__dirname, '..', '..');
const ROOT = path.join(os.tmpdir(), 'agent-tower-demo-shots');
const SCALE = 2;
/* A made-up key that ~/.claude.json lists as approved, so Claude Code opens its panel without asking anyone to log in. */
const KEY = 'sk-ant-made-up-for-the-readme-shots-0000';
const SHOTS = ['overview', 'conversations', 'conversations-hover', 'conversations-search', 'conversations-find', 'conversations-menu',
  'work-plan', 'work-plan-dialog', 'plan-bar', 'panel', 'brief', 'status', 'token-mode', 'token-mode-hover'];
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

function options(argv) {
  const args = argv.slice();
  const flag = (name, dflt = '') => { const i = args.indexOf(name); if (i < 0) return dflt; const v = args[i + 1] || ''; args.splice(i, 2); return v; };
  const o = { pack: flag('--pack'), vsix: flag('--vsix'), claude: flag('--claude-code'), out: flag('--out', path.join(REPO, 'images', 'shots')),
    cache: flag('--cache', path.join(os.homedir(), '.cache', 'agent-tower-shots')) };
  for (const k of ['pack', 'vsix', 'out', 'cache']) if (o[k]) o[k] = path.resolve(o[k]);
  return { ...o, only: args.filter((a) => SHOTS.includes(a)) };
}

/*
 * The environment of the demo VS Code. Dropped: what VS Code sets when it runs this script (with ELECTRON_RUN_AS_NODE the
 * demo starts as plain Node, and with VSCODE_IPC_HOOK_CLI an install goes to the VS Code running the script),
 * LD_LIBRARY_PATH, and what steers Claude Code's and Codex's command lines, which would otherwise send the window's
 * conversations to the developer's own provider and folders. HOME and the folders under it go in ROOT.
 */
function cleanEnv(root) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(VSCODE_|ELECTRON_|CLAUDE|ANTHROPIC_|AWS_|OTEL_|XDG_|CODEX_)/.test(k) || k === 'LD_LIBRARY_PATH') delete env[k];
  const home = path.join(root, 'home');
  Object.assign(env, { HOME: home });
  if (process.platform === 'linux') {
    Object.assign(env, { XDG_CONFIG_HOME: path.join(home, '.config'), XDG_CACHE_HOME: path.join(home, '.cache'),
      XDG_DATA_HOME: path.join(home, '.local', 'share'), XDG_RUNTIME_DIR: path.join(root, 'run') });
  }
  return env;
}

/* The name Claude Code gives a project's folder under ~/.claude/projects. */
const folderName = (p) => p.replace(/[^a-zA-Z0-9]/g, '-');

/* The copy's session id, derived from the original's so that it is the same on every run. */
function demoId(id) {
  const h = crypto.createHash('sha1').update(`readme-shots:${id}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const ISO = /\b(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(\.\d+)?(Z|[+-]\d\d:\d\d)/g;
/* Every ISO time in `text` moved by `delta` ms, each written as it was: with or without milliseconds, Z or +00:00. */
function shiftTimes(text, delta) {
  return text.replace(ISO, (all, base, ms, zone) => {
    const t = Date.parse(all);
    if (!Number.isFinite(t)) return all;
    const s = new Date(t + delta).toISOString();
    return (ms ? s.slice(0, 19) + s.slice(19, 19 + ms.length) : s.slice(0, 19)) + (zone === 'Z' ? 'Z' : '+00:00');
  });
}
const newest = (text) => Math.max(0, ...[...text.matchAll(ISO)].map((m) => Date.parse(m[0])).filter(Number.isFinite));

function seed(pack, manifest, home, folder) {
  const skip = /(^|\/)(\.git|__pycache__)(\/|$)/;
  fs.cpSync(path.join(pack, 'project'), folder, { recursive: true, filter: (src) => !skip.test(path.relative(pack, src)) });
  const ids = manifest.claude.map((id) => [id, demoId(id)]);
  const pairs = [[manifest.sourceProject, folder], [folderName(manifest.sourceProject), folderName(folder)], ...ids, [manifest.sourceHome, home]];
  if (manifest.linkedHome) pairs.push([manifest.linkedHome, home]);
  /* Codex lists the AGENTS.md of every folder above the project, so the original home's parent appears too. */
  pairs.push([`${path.dirname(manifest.sourceHome)}/`, `${path.dirname(home)}/`]);
  const fix = (text) => pairs.reduce((t, [a, b]) => t.split(a).join(b), text);
  const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true,
    customApiKeyResponses: { approved: [KEY.slice(-20)], rejected: [] }, projects: { [folder]: { hasTrustDialogAccepted: true } } }, null, 2));
  for (const [id, as] of ids) {
    const src = path.join(pack, 'claude', id);
    write(path.join(home, '.claude', 'projects', folderName(folder), `${as}.jsonl`), fix(fs.readFileSync(path.join(src, 'transcript.jsonl'), 'utf8')));
    if (fs.existsSync(path.join(src, 'plan.json'))) {
      write(path.join(claudePlans(home), `${as}.json`), fix(fs.readFileSync(path.join(src, 'plan.json'), 'utf8')));
    }
    if (fs.existsSync(path.join(src, 'scratch'))) fs.cpSync(path.join(src, 'scratch'), path.join(home, '.claude', 'scratch', folderName(folder), as), { recursive: true });
  }
  for (const c of manifest.codex || []) {
    const src = path.join(pack, 'codex', c.id);
    const text = fix(fs.readFileSync(path.join(src, 'rollout.jsonl'), 'utf8'));
    const delta = Date.now() - 2 * 3600e3 - newest(text);
    /* The rollout's folder and name carry the date it started, which moves with it. */
    const start = new Date(Date.parse(c.rollout.match(/rollout-(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d)/).slice(1).join(':') + 'Z') + delta).toISOString();
    const [d, t] = [start.slice(0, 10), start.slice(11, 19).replace(/:/g, '-')];
    const rel = path.join('sessions', ...d.split('-'), `rollout-${d}T${t}-${c.id}.jsonl`);
    const file = path.join(home, '.codex', rel);
    write(file, shiftTimes(text, delta));
    /* The conversations list dates a Codex conversation by its file. */
    const last = new Date(newest(text) + delta);
    fs.utimesSync(file, last, last);
    if (fs.existsSync(path.join(src, 'plan.json'))) {
      write(path.join(home, '.codex', 'plugins', 'data', 'agent-work-plan-agent-tower', `${c.id}.json`), shiftTimes(fix(fs.readFileSync(path.join(src, 'plan.json'), 'utf8')), delta));
    }
  }
  return { sid: ids[0][1], question: newestQuestion(path.join(pack, 'claude', ids[0][0], 'plan.json')) };
}

/* The number of the plan row whose question for the user was asked last, or '' when the plan has none. */
function newestQuestion(file) {
  if (!fs.existsSync(file)) return '';
  let best = { at: '', number: '' };
  const walk = (nodes, prefix) => (nodes || []).forEach((n, i) => {
    const number = prefix ? `${prefix}.${i + 1}` : `${i + 1}`;
    if (n.state === 'waiting' && n.waitingOn === 'user' && n.question && String(n.asked || '') > best.at) best = { at: String(n.asked || ''), number };
    walk(n.children, number);
  });
  walk(JSON.parse(fs.readFileSync(file, 'utf8')).nodes, '');
  return best.number;
}


/* The folder of Claude Code's plans in the .claude folder of `home`: the work plan plugin's data folder, named NAME in
   shared/plugin/hooks/claude_data.py. */
function claudePlans(home) {
  const rule = fs.readFileSync(path.join(REPO, 'shared', 'plugin', 'hooks', 'claude_data.py'), 'utf8');
  const dir = path.join(home, '.claude', 'plugins', 'data', rule.match(/^NAME = "([^"]+)"$/m)[1]);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
function writeSettings(user, model, programs) {
  fs.mkdirSync(path.join(user, 'User'), { recursive: true });
  fs.writeFileSync(path.join(user, 'User', 'settings.json'), JSON.stringify({
    'telemetry.telemetryLevel': 'off', 'extensions.autoUpdate': false, 'extensions.autoCheckUpdates': false, 'update.mode': 'none',
    'workbench.startupEditor': 'none', 'workbench.tips.enabled': false, 'security.workspace.trust.enabled': false, 'window.restoreWindows': 'none',
    'workbench.colorTheme': 'Default Dark Modern', 'chat.disableAIFeatures': true, 'git.enabled': false,
    'window.newWindowDimensions': 'maximized', 'window.dialogStyle': 'custom', 'workbench.secondarySideBar.defaultVisibility': 'hidden',
    'claudeCode.disableLoginPrompt': true, 'claudeCode.hideOnboarding': true,
    'agentTower.chat.claude.channels': [{ name: 'Claude Code', program: programs.claude, env: { ANTHROPIC_BASE_URL: model,
      ANTHROPIC_API_KEY: KEY, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1' } }],
    'agentTower.chat.codex.channels': [{ name: 'Codex', program: programs.codex }],
    /* Conversations run in the window's own extension host and stop with it; a background host would outlive the run. */
    'agentTower.chat.runInBackground': false,
    'agentTower.webviewRequestLimit': 'leave', 'agentTower.tokenMode': 'all',
  }, null, 2));
}

/* A model endpoint that answers nothing: no picture sends a message, and Claude Code must not reach a real provider. */
function deadModel() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{}'); });
    server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) }));
  });
}

/*
 * The claude and codex programs inside Claude Code's and Codex's extensions in `exts`. Agent Tower looks for Claude
 * Code's extension only in the extension folders under the home folder, not in --extensions-dir, and would otherwise run
 * whatever claude and codex come first on PATH. An empty program is the one on PATH.
 */
function bundledPrograms(exts) {
  const exe = (name) => (process.platform === 'win32' ? `${name}.exe` : name);
  const dirs = fs.readdirSync(exts);
  const newest = (prefix) => dirs.filter((d) => d.startsWith(prefix)).sort().pop();
  const claudeDir = newest('anthropic.claude-code-');
  const codexBin = newest('openai.chatgpt-') ? path.join(exts, newest('openai.chatgpt-'), 'bin') : '';
  const codex = codexBin && fs.existsSync(codexBin)
    ? fs.readdirSync(codexBin).map((d) => path.join(codexBin, d, exe('codex'))).find((f) => fs.existsSync(f)) : '';
  return { claude: claudeDir ? path.join(exts, claudeDir, 'resources', 'native-binary', exe('claude')) : '', codex: codex || '' };
}

/* Drags the side bar's sash until the side bar is `to` px wide. */
async function sideTo(page, to) {
  const sb = await page.evaluate(() => { const e = document.getElementById('workbench.parts.sidebar'); if (!e || !e.offsetWidth) return null; const b = e.getBoundingClientRect(); return { x: b.left, width: b.width }; });
  if (!sb || Math.abs(sb.width - to) < 4) return;
  const sash = await page.evaluate((edge) => {
    const b = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect()).find((r) => r.height > 200 && Math.abs(r.left + r.width / 2 - edge) < 6);
    return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null;
  }, sb.x + sb.width);
  if (!sash) return;
  await page.mouse.move(sash.x, sash.y);
  await sleep(200);
  await page.mouse.down();
  await page.mouse.move(sash.x + (to - sb.width), sash.y, { steps: 10 });
  await page.mouse.up();
  await sleep(500);
}

async function main() {
  const opt = options(process.argv.slice(2));
  if (!fs.existsSync(path.join(opt.pack || '', 'pack.json')) || !fs.existsSync(opt.vsix || '')) {
    throw new Error('usage: readme-shots.js --pack <dir with pack.json> --vsix <Agent Tower .vsix> [--claude-code <version>] [--out <dir>] [--cache <dir>] [<shot> ...]');
  }
  const want = (name) => !opt.only.length || opt.only.includes(name);
  const manifest = JSON.parse(fs.readFileSync(path.join(opt.pack, 'pack.json'), 'utf8'));
  const te = require('@vscode/test-electron');
  const playwright = require('playwright-core');
  fs.rmSync(ROOT, { recursive: true, force: true });
  const p = { exts: path.join(opt.cache, 'exts'), user: path.join(ROOT, 'user'), folder: path.join(ROOT, 'ws', manifest.project),
    control: path.join(ROOT, 'ctl'), home: path.join(ROOT, 'home') };
  for (const d of [p.exts, p.user, path.dirname(p.folder), p.control, p.home, path.join(ROOT, 'run'), opt.out]) fs.mkdirSync(d, { recursive: true });
  const env = cleanEnv(ROOT);
  for (const k of ['XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME']) fs.mkdirSync(env[k], { recursive: true });

  const exe = await te.downloadAndUnzipVSCode({ version: 'stable', cachePath: path.join(opt.cache, 'vscode') });
  const tool = te.resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true })[0];
  const profile = [`--extensions-dir=${p.exts}`, `--user-data-dir=${p.user}`];
  const code = (argv) => {
    const r = cp.spawnSync(tool, [...argv, ...profile], { env, encoding: 'utf8', maxBuffer: 64 << 20 });
    return { status: r.status, out: `${r.stdout || ''}${r.stderr || ''}`.trim() };
  };
  const have = code(['--list-extensions', '--show-versions']).out.split('\n');
  const wanted = [opt.claude ? `anthropic.claude-code@${opt.claude}` : 'anthropic.claude-code', 'openai.chatgpt'];
  for (const ext of wanted) {
    if (have.some((l) => (ext.includes('@') ? l === ext : l.startsWith(`${ext}@`)))) continue;
    const r = code(['--install-extension', ext, '--force']);
    if (r.status !== 0) throw new Error(`installing ${ext}: ${r.out}`);
  }
  const r = code(['--install-extension', opt.vsix, '--force']);
  if (r.status !== 0) throw new Error(`installing ${opt.vsix}: ${r.out}`);
  log('installed', code(['--list-extensions', '--show-versions']).out.replace(/\n/g, ', '));

  const { sid, question } = seed(opt.pack, manifest, p.home, p.folder);
  const ask = { sourceId: 'claude-code', sessionId: sid, ...(question ? { row: question } : {}) };
  const model = await deadModel();
  writeSettings(p.user, model.url, bundledPrograms(p.exts));
  let w = null;
  let trustTick = null;
  try {
    w = await win.open({ exe, profile: p, env, playwright, log: path.join(ROOT, 'vscode-window.log'), args: [`--force-device-scale-factor=${SCALE}`] });
    const { page, call } = w;
    /* Agent Tower installs its work plan plugin into the run's own Codex folder and may then ask, in a modal dialog that
       holds every click, to trust the plugin's hooks; this clicks Trust them. */
    trustTick = setInterval(() => {
      page.evaluate(() => {
        const box = [...document.querySelectorAll('.monaco-dialog-box')].find((b) => b.textContent.includes('Trust the work plan hooks in Codex?'));
        const go = box && [...box.querySelectorAll('.monaco-button')].find((x) => x.textContent.trim() === 'Trust them');
        if (go) go.click();
      }).catch(() => {});
    }, 500);
    await w.hostUp();
    await sleep(5000);
    const exec = (command, ...a) => call(`await vscode.commands.executeCommand(${JSON.stringify(command)}, ...arg); return true;`, a);
    const frameWhere = (test, ms) => until(async () => {
      for (const f of page.frames()) { try { if (await f.evaluate(test)) return f; } catch (_) { /* not ready, or gone */ } }
      return null;
    }, ms, 500);
    const part = (id) => page.evaluate((id) => { const e = document.getElementById(id); if (!e || !e.offsetWidth) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, width: b.width, height: b.height }; }, id);
    const body = async () => {
      const t = await part('workbench.parts.titlebar');
      const top = t ? t.y + t.height : 0;
      return { x: 0, y: top, width: await page.evaluate(() => innerWidth), height: (await page.evaluate(() => innerHeight)) - top };
    };
    const away = async () => { await page.mouse.move(2, 600); await sleep(400); };
    const quiet = () => exec('notifications.clearAll').catch(() => {});
    const snap = async (name, clip) => {
      if (!clip) { log(`${name}: nothing to take`); return; }
      const c = { x: Math.max(0, Math.round(clip.x)), y: Math.max(0, Math.round(clip.y)), width: Math.round(clip.width), height: Math.round(clip.height) };
      await page.screenshot({ path: path.join(opt.out, `${name}.png`), animations: 'disabled', clip: c });
      log('shot', name, `${c.width * SCALE}x${c.height * SCALE}`);
    };
    const around = (box, pad = 8) => box && { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad };
    const union = (a, b) => (!a ? b : !b ? a : { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.max(a.x + a.width, b.x + b.width) - Math.min(a.x, b.x),
      height: Math.max(a.y + a.height, b.y + b.height) - Math.min(a.y, b.y) });
    /* The side bar down to the last thing drawn in it, so that a short list leaves no empty half below. */
    const sidebarDown = async (bottom) => {
      const sb = await part('workbench.parts.sidebar');
      return sb && bottom ? { ...sb, height: Math.min(sb.height, Math.max(200, bottom - sb.y + 24)) } : sb;
    };
    const listBottom = async (frame) => {
      const el = await frame.frameElement().catch(() => null);
      const fb = el && await el.boundingBox().catch(() => null);
      if (!fb) return null;
      const b = await frame.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.sl-row, .sl-head, .sl-hover, .sl-ctx, .sl-ctx-item')]
        .filter((e) => e.offsetWidth && !e.closest('.sl-hidden')).map((e) => e.getBoundingClientRect().bottom)));
      return fb.y + b;
    };
    const treeBottom = () => page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('#workbench\\.parts\\.sidebar .monaco-list-row')]
      .filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect().bottom)));
    /* Drags the panel's top edge until the panel is `to` px tall. */
    const panelTo = async (to) => {
      const pb = await part('workbench.parts.panel');
      if (!pb || Math.abs(pb.height - to) < 4) return;
      const sash = await page.evaluate((edge) => {
        const b = [...document.querySelectorAll('.monaco-sash.horizontal')].map((e) => e.getBoundingClientRect()).find((r) => r.width > 200 && Math.abs(r.top + r.height / 2 - edge) < 6);
        return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null;
      }, pb.y);
      if (!sash) return;
      await page.mouse.move(sash.x, sash.y);
      await sleep(200);
      await page.mouse.down();
      await page.mouse.move(sash.x, sash.y - (to - pb.height), { steps: 10 });
      await page.mouse.up();
      await sleep(600);
    };

    await exec('workbench.action.closeAuxiliaryBar').catch(() => {});
    await exec('workbench.action.closePanel').catch(() => {});
    await exec('agentTower.chat.openConversation', { id: sid, fromList: true });
    const conv = await frameWhere(() => !!document.querySelector('[data-agent-tower-plan-bar]'), 90000);
    if (!conv) log('the demo conversation showed no plan bar in 90 s');
    await exec('workbench.view.extension.agentTowerSessions');
    await sleep(1500);
    await sideTo(page, 460);
    const sl = await frameWhere(() => !!document.querySelector('.sl-root .sl-new') && document.querySelectorAll('.sl-row').length >= 2, 60000);
    if (!sl) log('the Conversations sidebar listed fewer than two conversations in 60 s');
    await sleep(2000);
    await quiet();
    await away();

    if (want('overview')) {
      await exec('agentTower.answerQuestionOf', ask);
      await sleep(2500);
      await exec('workbench.view.extension.agentTowerSessions');
      await sleep(1000);
      await quiet();
      await away();
      await snap('overview', await body());
      await exec('workbench.action.closePanel').catch(() => {});
    }
    if (want('conversations') && sl) {
      await exec('workbench.view.extension.agentTowerSessions');
      await sleep(1000);
      await away();
      await snap('conversations', await sidebarDown(await listBottom(sl)));
    }
    if (want('conversations-hover') && sl) {
      await sl.locator('.sl-row').first().hover();
      await sleep(1500);
      await snap('conversations-hover', await sidebarDown(await listBottom(sl)));
      await away();
    }
    if (want('conversations-search') && sl) {
      await exec('agentTower.searchSessions');
      await sleep(600);
      await page.keyboard.type('budget', { delay: 60 });
      await sleep(1200);
      await snap('conversations-search', await sidebarDown(await listBottom(sl)));
      await exec('agentTower.searchSessions');
      await sleep(500);
      await away();
    }
    if (want('conversations-find')) {
      await exec('agentTower.findConversation');
      await sleep(1200);
      await page.keyboard.type('budget', { delay: 60 });
      await sleep(1200);
      const pick = await part('quick-input-widget') || await page.evaluate(() => { const e = document.querySelector('.quick-input-widget'); if (!e || !e.offsetWidth) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, width: b.width, height: b.height }; });
      await snap('conversations-find', around(pick, 6));
      await page.keyboard.press('Escape');
      await sleep(400);
    }
    if (want('conversations-menu') && sl) {
      await sl.locator('.sl-row').first().click({ button: 'right' });
      await sleep(600);
      const color = sl.locator('.sl-ctx:not(.sl-ctx-sub) .sl-ctx-item').filter({ hasText: 'Title Color' }).first();
      if (await color.count()) { await color.hover(); await sleep(800); }
      await snap('conversations-menu', await sidebarDown(await listBottom(sl)));
      /* Escape closes only the innermost menu. */
      for (let i = 0; i < 4 && await sl.evaluate(() => !!document.querySelector('.sl-ctx')); i++) await page.keyboard.press('Escape');
      await away();
    }
    if (want('work-plan')) {
      await exec('agentTower.chat.openConversation', { id: sid, fromList: true });
      await sleep(1500);
      await exec('workbench.view.extension.agentTower');
      await sleep(2000);
      await away();
      await snap('work-plan', await sidebarDown(await treeBottom()));
    }
    if (want('work-plan-dialog')) {
      /* A row that is not a question opens its dialog; a parked one has a description to show. */
      const row = page.locator('[id="workbench.view.extension.agentTower"] .monaco-list-row').filter({ has: page.locator('.label-name', { hasText: /Document export/ }) }).first();
      if (await row.count()) {
        await row.click();
        await sleep(1200);
        const box = await page.evaluate(() => { const e = document.querySelector('.monaco-dialog-box'); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, width: b.width, height: b.height }; });
        await snap('work-plan-dialog', around(box, 8));
        await page.keyboard.press('Escape');
        await sleep(400);
      } else log('work-plan-dialog: the parked row is not in view');
      await away();
    }
    if (want('plan-bar') && conv) {
      await exec('agentTower.chat.openConversation', { id: sid, fromList: true });
      await sleep(1500);
      const bar = await conv.locator('[data-agent-tower-plan-bar]').first().boundingBox().catch(() => null);
      const cap = await conv.locator('[data-agent-tower-plan-bar] .apb-q').first().boundingBox().catch(() => null);
      const ed = await part('workbench.parts.editor');
      if (bar && ed) {
        /* The list opens only once the pointer moves onto a part of the bar. */
        if (cap) { await page.mouse.move(cap.x - 30, cap.y + cap.height / 2); await page.mouse.move(cap.x + cap.width / 2, cap.y + cap.height / 2, { steps: 8 }); await sleep(1500); }
        const top = bar.y - 300;
        await snap('plan-bar', { x: ed.x, y: top, width: ed.width, height: ed.y + ed.height - top });
      } else log('plan-bar: no plan bar in the conversation');
      await away();
    }
    /* The panel maximized, so the Answer view has room; the pictures take its top part. */
    const panelShot = () => part('workbench.parts.panel');
    if (want('panel')) {
      await exec('agentTower.answerQuestionOf', ask);
      await sleep(1500);
      await panelTo(470);
      await quiet();
      await away();
      await snap('panel', await panelShot());
    }
    if (want('brief')) {
      await exec('agentTower.conversations.focus');
      await panelTo(470);
      await sleep(600);
      const row = page.locator('[id="workbench.parts.panel"] .monaco-list-row').filter({ has: page.locator('.label-name') }).first();
      if (await row.count()) { await row.click(); await sleep(2000); }
      await away();
      await snap('brief', await panelShot());
    }
    if (want('status')) {
      const item = page.locator('.statusbar-item[id="xnervwang.agent-tower.agentTower.conversations"]').first();
      if (await item.count()) {
        await item.hover();
        const hover = await until(() => page.evaluate(() => { const e = [...document.querySelectorAll('.monaco-hover')].find((x) => x.offsetParent); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, width: b.width, height: b.height }; }), 5000, 200);
        await snap('status', around(union(hover, await item.boundingBox()), 10));
      } else log('status: no Conversations entry in the status bar');
      await away();
    }
    if (want('token-mode-hover')) {
      const item = page.locator('.statusbar-item[id="xnervwang.agent-tower.agentTower.tokenMode"]').first();
      if (await item.count()) {
        await item.hover();
        const hover = await until(() => page.evaluate(() => { const e = [...document.querySelectorAll('.monaco-hover')].find((x) => x.offsetParent); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, width: b.width, height: b.height }; }), 5000, 200);
        await snap('token-mode-hover', around(union(hover, await item.boundingBox()), 10));
      } else log('token-mode-hover: no token mode entry in the status bar');
      await away();
    }
    if (want('token-mode')) {
      /* The command waits for the choice, so it is started without waiting for it. */
      await call('setTimeout(() => vscode.commands.executeCommand("agentTower.chooseTokenMode"), 0); return true;');
      await sleep(1500);
      const pick = await page.evaluate(() => { const e = document.querySelector('.quick-input-widget'); if (!e || !e.offsetWidth) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, width: b.width, height: b.height }; });
      await snap('token-mode', around(pick, 6));
      await page.keyboard.press('Escape');
      await sleep(400);
    }
  } finally {
    if (trustTick) clearInterval(trustTick);
    if (w) await w.close();
    await model.close();
  }
}

main().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
