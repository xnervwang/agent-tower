// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's own panel and Agent Tower's Claude Code page, side by side, for test/vscode/chat/run.js: each page
 * state is set up on both pages in the same window, width and theme, and pictured on each; the two
 * pictures are joined into one, Claude Code's panel on the left and Agent Tower's page on the right.
 *
 * Both pages run the stand-in claude program (helper/claude-stand-in.js): Claude Code's panel through its process
 * wrapper (claudeCode.claudeProcessWrapper names a script that starts the stand-in for a session and the bundled
 * program, its first argument, for anything else), Agent Tower's page through a channel of
 * agentTower.chat.claude.channels. So a live state is the same
 * turn on both (helper/stand-in-turns/cc-compare.js), and a conversation with history is the same transcript, written
 * again so that each page opens a copy of its own (lib/cc-compare-data.js towerId(), officialSideId()).
 *
 * The steps, each taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since run.js then installs Claude Code's
 * extension (OFFICIAL) from the marketplace beside Agent Tower:
 *   cc-compare             every state, in Dark Modern, in an editor tab about 700px wide, to check each state can be
 *                          made
 *   cc-compare-side        every state but those of MARKED in each of the four themes, in the secondary side bar about
 *                          300px wide
 *   cc-compare-side-marks  the states of MARKED the same way
 *   cc-compare-mid         the states of cc-compare-side the same way in an editor tab about 700px wide
 *   cc-compare-mid-marks   the states of MARKED the same way
 *   cc-compare-wide        the states of cc-compare-side the same way in an editor tab as wide as the editor area (the
 *                          side bars closed): 1200px or more
 *   cc-compare-wide-marks  the states of MARKED the same way
 * Each place's states are cut into two steps by MARKED, the states also pictured at their marks, whose pictures take as
 * long as all the others', so that a spread run (test/vscode/lib/full-plan.js) takes the two side by side.
 * AGENT_TOWER_CHAT_CC_COMPARE, `states=<a,b>;themes=<a,b>;places=<a,b>` with any of the three left out, narrows or
 * changes what each of them takes (the keys of STATES, THEMES and PLACES). The cc-probe steps (lib/cc-probe.js,
 * lib/cc-probe-steps.js) run on the same preparation and open their states through `internals`.
 *
 * They run on a conversation corpus (test/vscode/lib/corpus.js): the one given to run.js, or else one made with the
 * test corpus's generator, its defaults and a few long conversations (makeCorpus(): test/corpus/generate.js, seed 1).
 *
 * The states (STATES): empty (a new conversation); history, midturn, compacted and subagent (of the corpus's plain,
 * mid-turn, compacted and subagent shapes, the one in the window's folder written last; without a corpus the made-up
 * conversation of every entry); entries (that made-up conversation); tools (a made-up conversation where each tool's
 * call succeeds, fails and is refused); long (the corpus's newest long-shaped conversation in the folder, or a made-up
 * one of 120 turns; pictured at its end and scrolled to the message the user typed in its middle); running, calls,
 * approval, question, plan, retrying and error (live turns); queued (QUEUED sent during the running state's turn and
 * left waiting); and steer (QUEUED sent during a turn and taken up into it as it goes on).
 * A subagent state is pictured once its subagent's row has been clicked open.
 *
 * The made-up conversations of every entry and of every tool are pictured too scrolled to each entry and each tool,
 * the long one scrolled to its middle (marksOf()). Each page is scrolled by its log's own scroll position
 * (lib/cc-scroll.js): before each theme's picture of where a state opens, both pages are put back where it opens (the
 * end of the log; a subagent's row once it is clicked open), the first entry of that conversation is pictured at the
 * log's start, and every other place with its words in the middle of the log, no box around them scrolled inside; where
 * each page was when its picture was taken, read just before and just after, goes into index.json, and a picture taken
 * elsewhere fails the step's check.
 *
 * A new conversation's page lists the latest conversations of the folder: before the window starts, the made-up ones of
 * cc-compare-data.js RECENT are written as the folder's latest, a minute apart (Claude Code's side bar lists what it
 * read as it started), so that both pages list the same ones; the empty state is opened at the start of a minute of
 * their age, so that both pages give each the same age. What each page lists, and the age it gives each, goes into
 * index.json, and two lists that differ, or differ from RECENT, fail the step's check. A notice VS Code shows over the
 * window (Claude Code's archiving of old conversations as it starts) is cleared before each picture.
 *
 * Pictures go to <out>/cc-compare/<place>/<state>/: official-<theme>[-<mark>].png and tower-<theme>[-<mark>].png, cut
 * to the editor group when the page is in a tab, or to the secondary side bar when it is in the side bar, each with a
 * .txt of what the page shows as text, and <theme>[-<mark>].png, the two joined. <out>/cc-compare/index.json lists
 * every picture, the ones that could not be made, the widths measured and how long each state took to make on each
 * page.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const pixels = require('../../lib/pixels');
const shotPlace = require('./shot-place');
const cx = require('./cx-compare');
const data = require('./cc-compare-data');
const { until, sleep, CHAT, NEW_IN_SIDEBAR } = require('./window');
const { LIVE } = require('../helper/stand-in-turns/cc-compare');
const { widthTo } = require('./editor-room');
const scroll = require('./cc-scroll');
const officialPackage = require('./official-package');
const probeSteps = require('./cc-probe-steps');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const WRAPPER_SOURCE = path.join(__dirname, '..', 'helper', 'claude-wrapper.cs');
/* The stand-in's profile on both pages: it reports what becomes of each message (queued, started, completed), as the
   program does, so that a message sent while a turn runs waits as queued until the turn takes it up. */
const PROFILE = 'claude-midturn';
/* Claude Code's extension the comparisons run against; AGENT_TOWER_CHAT_CLAUDE_OFFICIAL names another (id@version, or
   a .vsix), and without it a package of it beside the repository is taken (lib/official-package.js pick()). */
const OFFICIAL = 'anthropic.claude-code';
const official = () => officialPackage.pick(OFFICIAL, 'AGENT_TOWER_CHAT_CLAUDE_OFFICIAL');
const OFFICIAL_ID = 'anthropic.claude-code';

const THEMES = Object.freeze({
  dark: { label: 'Dark Modern', id: 'Default Dark Modern', kind: 'dark' },
  light: { label: 'Light Modern', id: 'Default Light Modern', kind: 'light' },
  hc: { label: 'High Contrast', id: 'Default High Contrast', kind: 'hc' },
  hcl: { label: 'High Contrast Light', id: 'Default High Contrast Light', kind: 'hcl' },
});
/* Where a page is drawn: the secondary side bar, or an editor tab `width` wide (0: the whole editor area). */
const PLACES = Object.freeze({
  side: { label: 'side bar, about 300px', where: 'sidebar', width: 300 },
  mid: { label: 'editor tab, about 700px', where: 'tab', width: 700 },
  wide: { label: 'editor tab, 1200px or more', where: 'tab', width: 0 },
});
const STATE_NAMES = ['empty', 'history', 'entries', 'tools', 'midturn', 'running', 'calls', 'queued', 'steer', 'approval', 'question', 'plan', 'long', 'compacted', 'subagent', 'retrying', 'error'];
/* The heading of the latest conversations on a new conversation's page, and how long to wait for it. */
const RECENT = 'Recent sessions';
const RECENT_MS = 30000;
/* How long after a step's start the made-up latest conversations are written again, so that the three of them fit,
   RECENT_LEAST apart, between it and two seconds before now. */
const RECENT_ROOM_MS = 15000;
const QUEUED = 'Also update the changelog once the build is done.';
/* The states pictured at their marks besides where they open (marksOf()), and the others. */
const MARKED = Object.freeze(['entries', 'tools', 'long']);
const UNMARKED = Object.freeze(STATE_NAMES.filter((s) => !MARKED.includes(s)));
const STEPS = Object.freeze({
  'cc-compare': { states: STATE_NAMES, themes: ['dark'], places: ['mid'] },
  'cc-compare-side': { states: UNMARKED, themes: Object.keys(THEMES), places: ['side'] },
  'cc-compare-side-marks': { states: MARKED, themes: Object.keys(THEMES), places: ['side'] },
  'cc-compare-mid': { states: UNMARKED, themes: Object.keys(THEMES), places: ['mid'] },
  'cc-compare-mid-marks': { states: MARKED, themes: Object.keys(THEMES), places: ['mid'] },
  'cc-compare-wide': { states: UNMARKED, themes: Object.keys(THEMES), places: ['wide'] },
  'cc-compare-wide-marks': { states: MARKED, themes: Object.keys(THEMES), places: ['wide'] },
});
const wanted = (picked) => !!picked && (Object.keys(STEPS).some((s) => picked.has(s)) || Object.keys(probeSteps.STEPS).some((s) => picked.has(s))
  || picked.has('claude-esc-official') || picked.has('typing-lag-official'));
/* The longest a page may take to show a state. */
const OPEN_MS = 90000;
const GAP = 8;
const SIDE = '#workbench\\.parts\\.auxiliarybar';
const EDITOR = '#workbench\\.parts\\.editor';
const LONG_RECORDS = 2000;
/* The share of the test corpus's long shape in a corpus the steps make: about 6 of 12000 conversations. */
const LONG_MIX = 'claude:long=0.0005';

/* What AGENT_TOWER_CHAT_CC_COMPARE asks of step `name`. */
function plan(name, env = process.env) {
  const p = { ...STEPS[name] };
  for (const part of String(env.AGENT_TOWER_CHAT_CC_COMPARE || '').split(';')) {
    const m = /^\s*(states|themes|places)\s*=\s*(.*)$/.exec(part);
    if (m) p[m[1]] = m[2].split(',').map((s) => s.trim()).filter(Boolean);
  }
  const bad = [...p.states.filter((s) => !STATE_NAMES.includes(s)), ...p.themes.filter((s) => !THEMES[s]), ...p.places.filter((s) => !PLACES[s])];
  if (bad.length) throw new Error(`AGENT_TOWER_CHAT_CC_COMPARE names unknown states, themes or places: ${bad.join(', ')}`);
  return p;
}

/* The test corpus's home folder for a run given none, made under `root` by test/corpus/generate.js with seed 1, its
   default counts and shares, and a few conversations of its long shape (none by default) for the long state; resolves
   to its folder. */
function makeCorpus(root) {
  const out = path.join(root, 'corpus-made');
  const gen = path.join(__dirname, '..', '..', '..', 'corpus', 'generate.js');
  const t0 = Date.now();
  const r = cp.spawnSync(process.execPath, [gen, '--out', out, '--seed', '1', '--mix', LONG_MIX], { encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0) throw new Error(`the test corpus could not be made (${r.status}): ${`${r.stderr || ''}${r.stdout || ''}`.trim().slice(-800)}`);
  console.log(`  note  cc-compare: made the test corpus with ${path.relative(path.join(__dirname, '..', '..', '..', '..'), gen)} --seed 1 --mix ${LONG_MIX} in ${Math.round((Date.now() - t0) / 1000)} s: ${out}`);
  return out;
}

/* The C# compiler of the .NET Framework 4, which Windows carries: '' where there is none. */
function csc(env = process.env) {
  const win = env.SystemRoot || env.windir || 'C:\\Windows';
  return ['Framework64', 'Framework'].map((d) => path.join(win, 'Microsoft.NET', d, 'v4.0.30319', 'csc.exe')).find((f) => fs.existsSync(f)) || '';
}

/*
 * Claude Code's process wrapper in `dir`, through which its panel starts `session` (by default the stand-in, run by
 * this Node) with `env` for a session and the bundled program, its first argument, for anything else; each call adds a
 * line to `calls`. Claude Code's extension starts the wrapper with no shell: elsewhere a shell script, on Windows
 * helper/claude-wrapper.cs compiled with `compile` (csc()) into claude-wrapper.exe beside the claude-wrapper.conf it
 * reads, since Node cannot start a .cmd that way. Resolves to { wrapper, error }, error saying why there is no wrapper
 * to start ('' when there is one).
 */
function writeWrapper({ dir, calls, env, session = [process.execPath, STAND_IN], platform = process.platform, compile = null }) {
  if (platform !== 'win32') {
    const wrapper = path.join(dir, 'claude-wrapper');
    const q = (x) => `'${String(x).replace(/'/g, "'\\''")}'`;
    fs.writeFileSync(wrapper, ['#!/bin/sh', `printf '%s\\n' "$*" >> ${q(calls)}`, 'bundled=$1', 'shift', 'case " $* " in',
      `  *" --input-format "*) export ${Object.entries(env).map(([k, v]) => `${k}=${q(v)}`).join(' ')}; exec ${session.map(q).join(' ')} "$@" ;;`,
      'esac', 'exec "$bundled" "$@"', ''].join('\n'));
    fs.chmodSync(wrapper, 0o755);
    return { wrapper, error: '' };
  }
  const wrapper = path.join(dir, 'claude-wrapper.exe');
  fs.writeFileSync(path.join(dir, 'claude-wrapper.conf'), [`calls=${calls}`, `session=${session[0]}`, ...session.slice(1).map((a) => `arg=${a}`),
    ...Object.entries(env).map(([k, v]) => `env=${k}=${v}`), ''].join('\r\n'));
  const run = compile || ((out) => {
    const c = csc();
    if (!c) return 'no C# compiler (csc.exe of the .NET Framework 4) to build it with';
    const r = cp.spawnSync(c, ['/nologo', '/target:exe', '/optimize+', `/out:${out}`, WRAPPER_SOURCE], { encoding: 'utf8', windowsHide: true });
    return r.status === 0 ? '' : `${c} could not build it (${r.status}): ${`${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}`.trim().slice(-600)}`;
  });
  const why = run(wrapper);
  const error = why || (fs.existsSync(wrapper) ? '' : 'it was not built');
  return { wrapper, error: error ? `Claude Code's process wrapper ${wrapper}: ${error}` : '' };
}

/* Writes Claude Code's process wrapper of preparation `prep` again with `env` merged over the session's environment;
   sessions the panel starts after that get the new values. */
function rewriteWrapper(prep, env) {
  prep.wrapperEnv = { ...prep.wrapperEnv, ...env };
  return writeWrapper({ dir: prep.dir, calls: prep.calls, env: prep.wrapperEnv, ...(prep.wrapperSession ? { session: prep.wrapperSession } : {}), compile: () => '' });
}

/*
 * Before the window starts (run.js): the wrapper through which Claude Code's panel starts the stand-in, a folder of
 * gates for each page, the conversations with history and Agent Tower's copy of each, and the user settings Claude
 * Code's panel needs from its start. `corpus` is the corpus run.js installed (test/vscode/lib/corpus.js install()), or
 * null.
 */
function prepare({ root, home, folder, corpus, now = Date.now() }) {
  const dir = path.join(root, 'cc-compare');
  const gates = { official: path.join(dir, 'gates-official'), tower: path.join(dir, 'gates-tower') };
  for (const d of Object.values(gates)) fs.mkdirSync(d, { recursive: true });
  const logs = { official: path.join(dir, 'stand-in-official.jsonl'), tower: path.join(dir, 'stand-in-tower.jsonl') };
  /* The wrapper starts the stand-in for a session (started with --input-format) and the bundled program, its first
     argument, for anything else Claude Code's extension runs through it (its folder trust check, --version), each call
     a line of wrapper-calls.txt. */
  const calls = path.join(dir, 'wrapper-calls.txt');
  const wrapperEnv = { T7_BG_GATES: gates.official, CLAUDE_STAND_IN_LOG: logs.official, CLAUDE_STAND_IN_PROFILE: PROFILE };
  const made = writeWrapper({ dir, calls, env: wrapperEnv });
  const wrapper = made.wrapper;
  if (made.error) console.log(`  note  cc-compare: ${made.error}`);
  /* The conversations with history: for each shape the corpus's conversation when it has one, otherwise the made-up
     conversation of every entry.
     The made-up ones are of the last day: Claude Code's extension deletes transcripts older than its cleanupPeriodDays
     (30 by default) as it starts. */
  const at = now - 3 * 3600000;
  const madeUp = { entries: '6c1e0a2b-3d4f-4a5b-8c6d-7e8f90a1b2c3', long: '6c1e0a2b-3d4f-4a5b-8c6d-7e8f90a1b2c4', tools: '6c1e0a2b-3d4f-4a5b-8c6d-7e8f90a1b2c5' };
  data.write(home, folder, madeUp.entries, data.entries(madeUp.entries, folder, at));
  data.write(home, folder, madeUp.tools, data.tools(madeUp.tools, folder, at + 600000));
  /* The newest of a shape's conversations in the window's folder: Agent Tower's history list, through which
     its side bar opens one, holds the latest 2000. */
  const pd = data.projectDir(home, folder);
  const mtime = (id) => { try { return fs.statSync(path.join(pd, `${id}.jsonl`)).mtimeMs; } catch (_) { return 0; } };
  const pickShape = (shape) => {
    if (!corpus || !corpus.manifest) return '';
    const s = corpus.manifest.shapes && corpus.manifest.shapes[shape];
    const ids = (s && Array.isArray(s.claude) ? s.claude : []).filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) && !data.isCopy(id) && mtime(id) > 0);
    return ids.sort((a, b) => mtime(b) - mtime(a))[0] || '';
  };
  const history = { history: pickShape('plain'), midturn: pickShape('mid-turn'), compacted: pickShape('compacted'), subagent: pickShape('subagent') };
  /* The corpus's newest long-shaped conversation in the folder; failing that, the newest of its twenty largest
     transcripts there with LONG_RECORDS records or more; failing that, a made-up one. */
  let longest = pickShape('long');
  if (!longest && corpus && fs.existsSync(pd)) {
    const big = fs.readdirSync(pd).filter((n) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jsonl$/i.test(n) && !data.isCopy(n.slice(0, -6)))
      .map((n) => { const st = fs.statSync(path.join(pd, n)); return { id: n.slice(0, -6), size: st.size, at: st.mtimeMs }; })
      .sort((a, b) => b.size - a.size).slice(0, 20).sort((a, b) => b.at - a.at);
    longest = (big.find((x) => data.shapeOf(path.join(pd, `${x.id}.jsonl`)).lines >= LONG_RECORDS) || {}).id || '';
  }
  /* Dated within the last hours too, so that it sorts ahead of the corpus's conversations in Agent Tower's history
     list. */
  if (!longest) data.write(home, folder, madeUp.long, data.long(madeUp.long, folder, now - 2.5 * 3600000));
  const sources = {
    history: history.history || madeUp.entries, midturn: history.midturn || madeUp.entries, entries: madeUp.entries, tools: madeUp.tools, compacted: history.compacted || madeUp.entries,
    subagent: history.subagent || madeUp.entries, long: longest || madeUp.long,
  };
  const from = {
    history: history.history ? 'corpus plain' : 'made-up, every entry', midturn: history.midturn ? 'corpus mid-turn' : 'made-up, every entry', entries: 'made-up, every entry', tools: 'made-up, every tool three ways', compacted: history.compacted ? 'corpus compacted' : 'made-up, every entry (its compaction)',
    subagent: history.subagent ? 'corpus subagent' : 'made-up, every entry (its subagent)', long: !longest ? 'made-up, 120 turns' : longest === pickShape('long') ? 'corpus long' : `corpus, largest (${longest})`,
  };
  const shapes = {};
  for (const id of new Set(Object.values(sources))) {
    data.copyAs(home, folder, id, data.towerId(id));
    data.copyAs(home, folder, id, data.officialSideId(id));
    shapes[id] = data.shapeOf(path.join(data.projectDir(home, folder), `${id}.jsonl`));
  }
  /* Written last, so that they are the folder's latest. */
  const recent = data.writeRecent(home, folder, Date.now());
  const settings = {
    'claudeCode.claudeProcessWrapper': wrapper, 'claudeCode.disableLoginPrompt': true, 'claudeCode.hideOnboarding': true,
    'claudeCode.initialPermissionMode': 'default', 'claudeCode.preferredLocation': 'panel',
  };
  console.log(`  note  cc-compare: ${official()} beside Agent Tower, both on the stand-in through ${wrapper}; conversations: ${Object.entries(from).map(([k, v]) => `${k} ${v}`).join('; ')}`);
  return { dir, gates, logs, wrapper, wrapperEnv, wrapperError: made.error, calls, sources, from, shapes, settings, folder, home, recent, notStarted: [] };
}

/* ── in the window ── */

const ext = (t, body, arg) => t.call(`${CHAT} ${body}`, arg);
const exec = (t, command, ...a) => t.call(`await vscode.commands.executeCommand(${JSON.stringify(command)}, ...arg); return true;`, a);
const setting = (t, key, value) => t.call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
const boxOf = (t, sel) => t.page.locator(sel).first().boundingBox().catch(() => null);

/* Where to look for a page of `place`: the side bar or the editor area. */
async function regionOf(t, place) {
  const sel = place.where === 'sidebar' ? SIDE : EDITOR;
  return { sel, box: await boxOf(t, sel) };
}

/* The webview frame element of page frame `f` (the one in the window's own page) and its box. */
async function outerBox(f) {
  let top = f;
  while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
  const el = top.parentFrame() ? await top.frameElement().catch(() => null) : null;
  return el ? el.boundingBox().catch(() => null) : null;
}

/* The area a picture of page `f` at `place` is cropped to: the side bar, or the page's editor group, marked
   data-cc-compare-group. */
async function pictureRegion(t, place, f) {
  if (place.where === 'sidebar') return { sel: SIDE, box: await boxOf(t, SIDE) };
  const b = await outerBox(f);
  const ok = b && await t.page.evaluate(([x, y]) => {
    for (const e of document.querySelectorAll('[data-cc-compare-group]')) e.removeAttribute('data-cc-compare-group');
    const g = [...document.querySelectorAll('.editor-group-container')].find((e) => { const r = e.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
    if (g) g.setAttribute('data-cc-compare-group', '');
    return !!g;
  }, [b.x + b.width / 2, b.y + b.height / 2]).catch(() => false);
  const sel = ok ? '[data-cc-compare-group]' : EDITOR;
  return { sel, box: await boxOf(t, sel) };
}

/*
 * The window laid out for `place` before a page opens: no editor open, the panel and the primary side bar closed, one
 * editor group; for a tab the secondary side bar closed too (a tab `width` wide is laid out to it once its page is
 * open, fit()); for the side bar the secondary side bar shown `width` wide (its sash dragged).
 */
async function layout(t, place) {
  await t.call(`await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await vscode.commands.executeCommand("workbench.action.closePanel"); await vscode.commands.executeCommand("workbench.action.closeSidebar");
    await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`).catch(() => {});
  if (place.where === 'tab') await exec(t, 'workbench.action.closeAuxiliaryBar').catch(() => {});
  else await sideWidth(t, place.width);
}

/* A tab's page `f` laid out `place.width` wide (lib/editor-room.js widthTo(): its group that share of the editor area,
   an empty group beside it). Resolves to the page's width. */
async function fit(t, place, f) {
  if (place.where === 'tab' && place.width) {
    const r = await widthTo({ page: t.page, call: t.call, until }, f, place.width).catch(() => null);
    if (r && r.width) return Math.round(r.width);
  }
  const b = await outerBox(f);
  return b ? Math.round(b.width) : 0;
}

/* The secondary side bar shown and dragged by its sash to `width`; resolves to its width once it holds still. */
async function sideWidth(t, width) {
  await exec(t, 'workbench.action.focusAuxiliaryBar').catch(() => {});
  let b = await until(async () => { const x = await boxOf(t, SIDE); return x && x.width > 50 ? x : null; }, 10000, 200);
  for (let i = 0; b && i < 3 && Math.abs(b.width - width) > 2; i++) {
    const sash = await t.page.evaluate((left) => {
      const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 100 && Math.abs(r.left + r.width / 2 - left) < 6);
      return s.length ? { x: s[0].left + s[0].width / 2, y: s[0].top + s[0].height / 2 } : null;
    }, b.x).catch(() => null);
    if (!sash) break;
    await t.page.mouse.move(sash.x, sash.y);
    await t.page.mouse.down();
    await t.page.mouse.move(sash.x + (b.width - width), sash.y, { steps: 8 });
    await t.page.mouse.up();
    await sleep(300);
    b = await boxOf(t, SIDE);
  }
  return b ? Math.round(b.width) : 0;
}

/* The shown frame in `region` that holds `side`'s page: Claude Code's panel (its webview's content frame), or Agent
   Tower's chat page, with `region.conv` that conversation's page only (its body's data-conversation). Asked for a new
   conversation, Agent Tower's side bar replaces the page it shows with the new one's once it has made it, after the
   call that asked for it returned: until then the page there is the earlier one, which then leaves the window. */
async function frameIn(t, side, region) {
  const r = region.box;
  if (!r) return null;
  const own = side === 'tower' && region.conv ? `body[data-agent][data-conversation=${JSON.stringify(String(region.conv))}] #input` : 'body[data-agent] #input';
  for (const f of t.page.frames()) {
    try {
      if (side === 'tower') {
        if (!(await f.$(own))) continue;
      } else {
        const outer = f.parentFrame();
        /* The webview's address names the extension as its manifest does, publisher Anthropic. */
        if (!outer || !/[?&]extensionId=anthropic\.claude-code(&|$)/i.test(outer.url())) continue;
        if (!(await f.evaluate(() => !!document.body && document.body.childElementCount > 0))) continue;
      }
      let top = f;
      while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
      const el = top.parentFrame() ? await top.frameElement() : null;
      const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
      if (b && b.width > 50 && b.x + b.width / 2 >= r.x && b.x + b.width / 2 <= r.x + r.width && b.y + b.height / 2 >= r.y && b.y + b.height / 2 <= r.y + r.height) return f;
    } catch (_) { /* a frame going away */ }
  }
  return null;
}

/* `frame` while it is still in the window, else the page of `side` that `region` shows now: VS Code puts a new frame
   in place of a webview's page each time its HTML is set. */
async function current(t, side, region, frame) {
  if (frame && !frame.isDetached()) return frame;
  region.box = (await boxOf(t, region.sel)) || region.box;
  return (await frameIn(t, side, region)) || frame;
}

/* Waits for a page of `side` in `region` that shows `text` ('' for any): its frame, or null after `ms`. */
const shown = (t, side, region, text, ms = OPEN_MS) => until(async () => {
  region.box = (await boxOf(t, region.sel)) || region.box;
  const f = await frameIn(t, side, region);
  if (!f) return null;
  if (!text) return (await f.evaluate(() => !!document.querySelector('#input, [contenteditable]:not([contenteditable="false"]), textarea'))) ? f : null;
  return (await f.evaluate((x) => !!document.body && document.body.innerText.includes(x), text)) ? f : null;
}, ms, 400);

/* What Claude Code's panel shows in place of a turn when it could not start its program, here the process wrapper. */
const NOT_STARTED = 'Claude Code could not be started';
/* shown() for the words of a live turn, which stops waiting once Claude Code's panel says it could not start its
   program. Resolves to { frame, failed }, where `failed` is the line the panel showed, or '' if it showed none. */
async function turnShown(t, side, region, text, ms = 30000) {
  let failed = '';
  const frame = await until(async () => {
    region.box = (await boxOf(t, region.sel)) || region.box;
    const f = await frameIn(t, side, region);
    if (!f) return null;
    const seen = await f.evaluate(([x, bad]) => {
      const all = (document.body && document.body.innerText) || '';
      if (all.includes(x)) return { ok: true };
      return { failed: bad ? (all.split('\n').find((l) => l.includes(bad)) || '') : '' };
    }, [text, side === 'official' ? NOT_STARTED : '']);
    if (seen.failed) failed = seen.failed.trim();
    return seen.ok || failed ? f : null;
  }, ms, 400);
  return { frame, failed };
}

/* Agent Tower's copy of a conversation, opened in the side bar from its history list (what its row's Open
   in Sidebar does), once it appears in the session list. Resolves to the list's outcome, or '' if it never appeared. */
async function towerSidebarOpen(t, id) {
  const key = await until(() => t.call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ex = e.isActive ? e.exports : await e.activate();
      const h = ex.agentTower.sessionHistory.snapshot(); const row = h && h.rows.find((x) => x.id === arg);
      if (!row && ex.chat && ex.chat.test && ex.chat.test.sessionsChanged) ex.chat.test.sessionsChanged();
      return row ? row.key : null;`, id).catch(() => null), 60000, 1000);
  if (!key) return '';
  return t.call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ex = e.isActive ? e.exports : await e.activate();
    return String(await ex.agentTower.sessionHistory.open(arg, "sidebar"));`, key).catch((e) => String(e.message || e));
}

/* Opens `state` on page `side` at `place`: the conversation with history, or a new conversation (and its live
   turn sent). Resolves to { frame, region, ready, why }. */
async function open(t, prep, side, place, state) {
  const region = await regionOf(t, place);

  const hist = prep.sources[state];
  const id = !hist ? '' : side === 'tower' ? data.towerId(hist) : place.where === 'sidebar' ? data.officialSideId(hist) : hist;
  const shape = hist ? prep.shapes[hist] : null;
  /* A conversation's page shows its newest turns first; the long one's last message is the one it is sure to show. */
  const ready = shape ? shape.last : '';
  if (side === 'official') {
    await setting(t, 'claudeCode.preferredLocation', place.where === 'sidebar' ? 'sidebar' : 'panel');
    if (place.where === 'sidebar') {
      if (id) await exec(t, 'claude-vscode.editor.open', id, undefined, undefined, undefined, undefined, { programmatic: 'honor-preferred-location' }).catch(() => {});
      else { await exec(t, 'claude-vscode.sidebar.open').catch(() => {}); await exec(t, 'claude-vscode.sideBar.newSession').catch(() => {}); }
    } else {
      /* Opened as a pinned panel: opened the plain way, a conversation the side bar has shown before goes back to the
         side bar. */
      await t.call('await vscode.commands.executeCommand("claude-vscode.editor.open", arg || undefined, undefined, vscode.ViewColumn.One, undefined, undefined, { programmatic: "pin-to-panel" }); return true;', id).catch(() => {});
    }
  } else if (place.where === 'sidebar') {
    if (id) {
      const how = await towerSidebarOpen(t, id);
      if (!how) return { frame: null, region, ready, why: "the conversation did not appear in Agent Tower's history list within 60 s" };
    } else {
      await setting(t, 'agentTower.chat.engine', 'claude');
      const made = await t.call(NEW_IN_SIDEBAR).catch(() => '');
      region.conv = typeof made === 'string' ? made : '';
    }
  } else if (id) await exec(t, 'agentTower.chat.openConversation', id).catch(() => {});
  else await exec(t, 'agentTower.chat.newClaudeConversation').catch(() => {});
  /* Claude Code's panel opens its tab in an editor group of its own (claudeCode.lockEditorGroups): the groups are joined
     into one, so that its tab gets the same layout as Agent Tower's. */
  if (side === 'official' && place.where === 'tab') {
    await until(() => t.call('return vscode.window.tabGroups.all.some((g) => g.tabs.some((x) => /claudeVSCodePanel$/.test((x.input && x.input.viewType) || "")));'), 30000, 300);
    await t.call('if (vscode.window.tabGroups.all.length > 1) await vscode.commands.executeCommand("workbench.action.joinAllGroups"); return true;').catch(() => {});
  }
  region.box = (await boxOf(t, region.sel)) || region.box;
  let frame = await shown(t, side, region, ready);
  if (!frame) return { frame: null, region, ready, why: `the page did not show ${JSON.stringify(ready || 'its message box')} within ${OPEN_MS / 1000} s` };
  await cx.dismissDialogs(t.page);
  await cx.settled(frame);
  /* A new conversation's page lists the latest conversations once its agent has listed the folder's, which takes a
     while with thousands of them; both pages are pictured with the list shown. */
  if (state === 'empty') {
    const first = data.RECENT[0].words;
    const listed = await until(() => frame.evaluate((x) => document.body.innerText.includes(x[0]) && document.body.innerText.includes(x[1]), [RECENT, first]).catch(() => false), RECENT_MS, 500);
    if (!listed) return { frame, region, ready, why: `the new conversation's page did not list ${JSON.stringify(first)} under ${JSON.stringify(RECENT)} within ${RECENT_MS / 1000} s` };
    await cx.settled(frame);
    return { frame, region, ready, why: '', recent: await recentList(frame) };
  }
  const turn = state === 'queued' ? 'running' : state;
  if (LIVE[turn] || turn === 'retrying') {
    const sent = await send(t, frame, side, `[turn:cc-compare] ${turn}`);
    if (!sent) return { frame, region, ready, why: 'no message box to send the turn from' };
    /* The model's first words, which both pages draw whatever they make of the call after them. */
    let wait = { running: LIVE.running.opening, steer: LIVE.steer.opening, calls: LIVE.calls.opening, approval: LIVE.approval.opening, question: LIVE.question.opening, plan: LIVE.plan.opening,
      retrying: '[turn:cc-compare] retrying', error: 'Overloaded' }[turn];
    /* Claude Code's panel could not start the stand-in: noted for the step's check, not waited for again. */
    const notStarted = (failed) => {
      prep.notStarted.push({ state, said: failed });
      return { frame, region, ready, why: `Claude Code's panel could not start the stand-in: ${failed}` };
    };
    let seen;
    if (state === 'queued' || state === 'steer') {
      seen = await turnShown(t, side, region, wait);
      frame = seen.frame || (await current(t, side, region, frame));
      if (seen.failed) return notStarted(seen.failed);
      await cx.settled(frame);
      if (!(await send(t, frame, side, QUEUED))) return { frame, region, ready, why: 'no message box to send the queued message from' };
      wait = QUEUED;
    }
    /* steer: once the message is queued, gate `steer` lets the turn take it up and continue. */
    if (state === 'steer') {
      seen = await turnShown(t, side, region, wait);
      frame = seen.frame || (await current(t, side, region, frame));
      if (seen.failed) return notStarted(seen.failed);
      await cx.settled(frame);
      fs.writeFileSync(path.join(prep.gates[side], 'steer'), 'go');
      wait = LIVE.steer.after;
    }
    seen = await turnShown(t, side, region, wait);
    frame = seen.frame || (await current(t, side, region, frame));
    if (seen.failed) return notStarted(seen.failed);
    if (!(await frame.evaluate((x) => document.body.innerText.includes(x), wait).catch(() => false))) return { frame, region, ready, why: `the live turn did not show ${JSON.stringify(wait)} within 30 s` };
    await sleep(state === 'retrying' ? 1500 : 500);
    await cx.settled(frame);
  }
  if (state === 'subagent') {
    const opened = await openSubagent(t, frame, prep, hist);
    if (!opened) return { frame, region, ready, why: 'no subagent row to open was found' };
    await cx.settled(frame);
    return { frame, region, ready, why: '', rest: { at: 'mark', words: opened } };
  }
  return { frame, region, ready, why: '' };
}

/* The rows a new conversation's page lists under RECENT: { rows, ages }, each row's words and how long ago it says it
   was, read from the lines after the heading that are each followed by a line of how long ago. */
const recentList = (frame) => frame.evaluate((heading) => {
  const text = document.body.innerText;
  const i = text.indexOf(heading);
  if (i < 0) return null;
  const lines = text.slice(i + heading.length).split('\n').map((l) => l.trim()).filter(Boolean);
  const age = (l) => /^(now|just now|\d+\s*(s|m|h|d|w|mo|y)|\d+\s+\w+\s+ago)$/i.test(l || '');
  const rows = [], ages = [];
  for (let j = 0; j + 1 < lines.length && age(lines[j + 1]) && !age(lines[j]); j += 2) { rows.push(lines[j]); ages.push(lines[j + 1]); }
  return { rows, ages };
}, RECENT).catch(() => null);

/* When RECENT's conversations are a minute apart, waits until the newest is less than START_MS into a minute of its
   age, so that both pages, pictured within the rest of that minute, give each the same age; resolves to how long it
   waited. */
const START_MS = 20000;
async function minuteStart(prep) {
  const r = prep.recent;
  if (!r || r.apart !== data.RECENT_APART) return 0;
  const into = () => (Date.now() - r.at[0]) % 60000;
  if (into() < START_MS) return 0;
  const t0 = Date.now();
  await until(() => into() < START_MS, 61000, 250);
  return Date.now() - t0;
}

/* Types `words` into the message box of the page and sends them with Enter. */
async function send(t, frame, side, words) {
  if (side === 'tower') {
    await frame.fill('#input', words).catch(() => {});
    await frame.press('#input', 'Enter').catch(() => {});
    return true;
  }
  const ok = await frame.evaluate(() => {
    const all = [...document.querySelectorAll('[contenteditable]:not([contenteditable="false"]), textarea')].filter((e) => e.getClientRects().length);
    all.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
    for (const e of document.querySelectorAll('[data-cc-compare-box]')) e.removeAttribute('data-cc-compare-box');
    if (all[0]) all[0].setAttribute('data-cc-compare-box', '');
    return !!all[0];
  }).catch(() => false);
  if (!ok) return false;
  await frame.click('[data-cc-compare-box]', { timeout: 10000 }).catch(() => {});
  await t.page.keyboard.type(words, { delay: 5 });
  await t.page.keyboard.press('Enter');
  return true;
}

/* Clicks open the row of the conversation's first subagent: the element that shows its call's description, put in the
   middle of the log by its scroll position. Resolves to the description, '' when there is no row to open. */
async function openSubagent(t, frame, prep, hist) {
  let desc = '';
  try {
    const file = path.join(data.projectDir(prep.home, prep.folder), `${hist}.jsonl`);
    for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
      const r = l ? JSON.parse(l) : null;
      const c = r && r.message && Array.isArray(r.message.content) ? r.message.content : [];
      const call = c.find((b) => b && b.type === 'tool_use' && (b.name === 'Agent' || b.name === 'Task') && b.input && b.input.description);
      if (call) { desc = call.input.description; break; }
    }
  } catch (_) { /* no transcript */ }
  if (!desc) return '';
  if (!(await scroll.toText(t, frame, desc))) return '';
  const hit = await frame.evaluate((want) => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.nodeValue.includes(want) || !n.parentElement || !n.parentElement.getClientRects().length) continue;
      const el = n.parentElement.closest('button, summary, [role="button"], [aria-expanded], .call-head, .fold-head') || n.parentElement;
      for (const e of document.querySelectorAll('[data-cc-compare-open]')) e.removeAttribute('data-cc-compare-open');
      el.setAttribute('data-cc-compare-open', '');
      return true;
    }
    return false;
  }, desc).catch(() => false);
  if (!hit) return '';
  await frame.click('[data-cc-compare-open]', { timeout: 5000 }).catch(() => {});
  return desc;
}

/* The places of state `state` pictured besides where it opens, each [name, words scrolled to, options]: each entry of
   the made-up conversation of every entry (its first with `start`, at the log's start), each tool of the conversation of
   every tool, the middle of the long one. */
function marksOf(prep, state) {
  if (state === 'entries') return data.ENTRY_MARKS.map(([name, words]) => [name, words, { start: name === 'start' }]);
  if (state === 'tools') return data.toolsOf(prep.folder).map(([name]) => [name.replace(/^mcp__.*/, 'mcp').toLowerCase(), `${data.TOOL_WORDS[name]}: ending well.`, {}]);
  if (state === 'long') return [['middle', prep.shapes[prep.sources.long].middle, {}]];
  return [];
}

/* Clears the notices VS Code shows over the window and resolves to how many there were. */
async function clearToasts(t) {
  const count = () => t.page.evaluate(() => [...document.querySelectorAll('.notifications-toasts .notification-toast')].filter((e) => e.getClientRects().length).length).catch(() => 0);
  const n = await count();
  if (!n) return 0;
  await t.call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("notifications.hideToasts"); return true;').catch(() => {});
  await until(async () => (await count()) === 0, 5000, 100);
  return n;
}

/* Where a picture's page should be, as cc-scroll.js where() reads it, kept short for index.json. */
const placeOf = (w) => (w && w.log ? { top: w.top, max: w.max, from: w.from, left: w.left, ...(w.found !== undefined ? { found: w.found, seen: !!w.seen, stuck: !!w.stuck, cut: !!w.cut, inner: w.inner } : {}), ok: !!w.ok }
  : { log: false, ok: !!(w && w.ok), ...(w && w.error ? { error: w.error } : {}) });

/* The page's theme as its body's classes say: dark, light, hc or hcl. */
const themeOf = (frame) => frame.evaluate(() => {
  const c = document.body.classList;
  return c.contains('vscode-high-contrast-light') ? 'hcl' : c.contains('vscode-high-contrast') ? 'hc' : c.contains('vscode-light') ? 'light' : c.contains('vscode-dark') ? 'dark' : '';
}).catch(() => '');

/* A picture of `region` to `file` with the page's text beside it, with no VS Code notice over the window (taken
   again when one came while it was taken); resolves to its size, the notices cleared, and where the page was just
   before and just after it (`want`, cc-scroll.js where()). */
async function picture(t, region, frame, file, want = null) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await cx.dismissDialogs(t.page);
  await t.page.mouse.move(2, 2).catch(() => {});
  await shotPlace.overlayScroll(t.page);
  const full = file.replace(/\.png$/, '-window.png');
  let toasts = await clearToasts(t);
  const before = want ? await scroll.where(frame, want) : null;
  await t.page.screenshot({ path: full });
  const late = await clearToasts(t);
  if (late) { toasts += late; await t.page.screenshot({ path: full }); }
  const after = want ? await scroll.where(frame, want) : null;
  const el = await t.page.$(region.sel);
  const cut = el ? await shotPlace.cutPart(t.page, el, file, { full }) : { image: null };
  if (!cut.image) fs.copyFileSync(full, file);
  fs.writeFileSync(file.replace(/\.png$/, '.txt'), String(await frame.evaluate(() => document.body.innerText).catch((e) => `not read: ${e.message}`)));
  const img = pixels.decode(fs.readFileSync(file));
  return { width: img.width, height: img.height, toasts, before, after };
}

/* The two pictures joined, `left` then `right`, GAP pixels of grey between them, the shorter padded with the same grey. */
function join(left, right, file) {
  const a = pixels.decode(fs.readFileSync(left)), b = pixels.decode(fs.readFileSync(right));
  const width = a.width + GAP + b.width, height = Math.max(a.height, b.height);
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < out.length; i += 4) { out[i] = 128; out[i + 1] = 128; out[i + 2] = 128; out[i + 3] = 255; }
  for (let y = 0; y < a.height; y++) a.data.copy(out, y * width * 4, y * a.width * 4, (y + 1) * a.width * 4);
  for (let y = 0; y < b.height; y++) b.data.copy(out, (y * width + a.width + GAP) * 4, y * b.width * 4, (y + 1) * b.width * 4);
  fs.writeFileSync(file, pixels.encode({ width, height, data: out }));
  return file;
}

/* Sets theme `key` and waits for the page to be drawn in it. */
async function inTheme(t, frame, key) {
  await setting(t, 'workbench.colorTheme', THEMES[key].id);
  const ok = await until(async () => ((await themeOf(frame)) === THEMES[key].kind) || null, 20000, 200);
  await cx.settled(frame, 8000);
  return !!ok;
}

/* Ends what a live state left running: opens its gate, and declines with Escape a card waiting for an answer. */
async function finish(t, prep, side, place, state, frame) {
  if (state === 'running' || state === 'calls' || state === 'queued' || state === 'retrying') fs.writeFileSync(path.join(prep.gates[side], state === 'queued' ? 'running' : state), 'go');
  if (state === 'steer') fs.writeFileSync(path.join(prep.gates[side], 'steer-end'), 'go');
  if ((state === 'approval' || state === 'question' || state === 'plan') && frame) {
    await frame.evaluate(() => { const e = document.activeElement; if (e && e.blur) e.blur(); }).catch(() => {});
    await frame.click('body', { position: { x: 5, y: 5 } }).catch(() => {});
    await t.page.keyboard.press('Escape').catch(() => {});
  }
  if (LIVE[state] || state === 'queued' || state === 'steer' || state === 'retrying') await sleep(1500);
  if (side === 'tower' && place.where === 'sidebar') await exec(t, 'agentTower.chat.closeSidebarConversation').catch(() => {});
  /* Claude Code's side bar lets go of the conversation for a new one: a conversation its side bar holds opens there
     wherever it is asked for, even in a tab of a later step. */
  if (side === 'official' && place.where === 'sidebar') await exec(t, 'claude-vscode.sideBar.newSession').catch(() => {});
  await cx.dismissDialogs(t.page);
}

/* What the window showed when a page did not appear: a picture of it and, for each frame, its address, its parent's,
   whether its webview is shown and where, and the start of its text; to <file>.png and <file>.json. */
async function keepWhy(t, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await t.page.screenshot({ path: `${file}.png` }).catch(() => {});
  const frames = [];
  for (const f of t.page.frames()) {
    const b = await outerBox(f).catch(() => null);
    frames.push({ url: f.url().slice(0, 300), parent: f.parentFrame() ? f.parentFrame().url().slice(0, 300) : '', box: b,
      text: String(await Promise.race([f.evaluate(() => (document.body ? document.body.innerText : '')).catch((e) => `not read: ${e.message}`), sleep(3000).then(() => 'not read in 3 s')])).slice(0, 1500) });
  }
  const tabs = await t.call('return vscode.window.tabGroups.all.map((g) => ({ column: g.viewColumn, tabs: g.tabs.map((x) => ({ label: x.label, view: (x.input && x.input.viewType) || "" })) }));').catch((e) => String(e));
  fs.writeFileSync(`${file}.json`, JSON.stringify({ tabs, frames }, null, 2));
}

/*
 * What Claude Code's own program (the official extension's) reports about the trust of `folder` when started there as
 * Claude Code's panel starts it, in the folder's path as VS Code gives it (the window's folder that it is, else
 * vscode.Uri.file()): { directory, trusted } from its `workspace-trust --json`, or { error }. The program compares its
 * trust records with that folder as it was started there, the drive letter's case included on Windows (2.1.353), and VS
 * Code gives a lower-case drive letter, so this is how the panel finds the record Agent Tower wrote
 * (src/engines/claude/trust.js).
 */
async function panelTrust(t, folder) {
  return t.call(`const cp = require("child_process"), path = require("path");
    const e = vscode.extensions.getExtension(${JSON.stringify(OFFICIAL_ID)});
    if (!e) return { error: "Claude Code's extension is not installed" };
    const given = vscode.Uri.file(arg).fsPath;
    const cwd = (vscode.workspace.workspaceFolders || []).map((w) => w.uri.fsPath).find((p) => p.toLowerCase() === given.toLowerCase()) || given;
    const bin = path.join(e.extensionPath, "resources", "native-binary", process.platform === "win32" ? "claude.exe" : "claude");
    const env = { ...process.env, DISABLE_AUTOUPDATER: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" };
    const r = await new Promise((resolve) => cp.execFile(bin, ["workspace-trust", "--json"], { cwd, env, timeout: 60000, windowsHide: true, maxBuffer: 1 << 20 },
      (err, stdout, stderr) => resolve({ err, stdout: String(stdout || ""), stderr: String(stderr || "") })));
    const line = r.stdout.split(/\\r?\\n/).filter((l) => l.trim().startsWith("{")).pop();
    if (!line) return { cwd, error: String((r.err && r.err.message) || r.stderr || "no report").slice(0, 400) };
    const j = JSON.parse(line);
    return { cwd, directory: j.directory, trusted: j.trusted === true };`, folder).catch((e) => ({ error: String(e) }));
}

/* Takes every picture of `step` (a key of STEPS). t: { page, call, check, shot, out, prepared } */
async function run(t, step) {
  const { check, out, prepared: prep } = t;
  if (!prep) {
    console.log(`  note  ${step} is taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since it installs ${official()} from the marketplace`);
    return;
  }
  const stepStart = Date.now();
  const p = plan(step);
  const installed = await t.call(`const e = vscode.extensions.getExtension(${JSON.stringify(OFFICIAL_ID)}); return e ? e.packageJSON.version : "";`).catch(() => '');
  if (!check(!!installed, `Claude Code's own extension is installed beside Agent Tower for the comparisons (${official()})`, installed)) return;
  const trust = await t.call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, prep.folder).catch((e) => String(e));
  const asPanel = await panelTrust(t, prep.folder);
  check(trust === true && asPanel.trusted === true, `${step}: Claude Code's own program, started in the folder as its panel starts it, finds the folder Agent Tower marked as trusted, so the panel does not ask`, { trust, asPanel });
  const was = {
    channels: await t.call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;').catch(() => undefined),
    engine: await t.call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.engine").globalValue;').catch(() => undefined),
    theme: await t.call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;').catch(() => undefined),
    mode: await ext(t, 'return typeof api.test.claudeLastMode === "function" ? api.test.claudeLastMode() : null;').catch(() => null),
  };
  await setting(t, 'agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
    env: { CLAUDE_STAND_IN_LOG: prep.logs.tower, T7_BG_GATES: prep.gates.tower, CLAUDE_STAND_IN_PROFILE: PROFILE } }]);
  if (was.mode !== null) await ext(t, 'return api.test.claudeLastMode(arg);', 'default').catch(() => {});
  const indexFile = path.join(out, 'cc-compare', 'index.json');
  let index = { official: installed, cells: [] };
  try { index = JSON.parse(fs.readFileSync(indexFile, 'utf8')); index.official = installed; } catch (_) { /* a first step */ }
  const notStartedBefore = prep.notStarted.length;
  console.log(`  note  ${step}: Claude Code ${installed}; states ${p.states.join(', ')}; themes ${p.themes.join(', ')}; places ${p.places.join(', ')}`);
  try {
    for (const placeKey of p.places) {
      const place = PLACES[placeKey];
      for (const state of p.states) {
        const dir = path.join(out, 'cc-compare', placeKey, state);
        const cell = { step, place: placeKey, state, from: prep.from[state] || 'live', official: {}, tower: {}, joined: {}, widths: {}, ms: {}, missing: [], scroll: { official: {}, tower: {} }, off: [] };
        /* The made-up latest conversations were written before the window started, which Claude Code's side bar needs.
           A step earlier in the run may have made conversations since, later than them: in the folder, which both pages
           would list first (data.newerThanRecent), or another agent's, or Claude Code ones of a stand-in that writes no
           transcript, which Agent Tower's page lists among its recent sessions and Claude Code's panel does not. After
           another step, then, they are written again, later than when this step started, by which those had all been
           active, once there is room for them after it. */
        if (state === 'empty') {
          const newer = data.newerThanRecent(prep.home, prep.folder, prep.recent);
          const after = typeof t.stepsBefore === 'function' && t.stepsBefore() > 0 ? stepStart : 0;
          if (newer.length || after) {
            const left = after + RECENT_ROOM_MS - Date.now();
            if (left > 0) await sleep(left);
            prep.recent = data.writeRecent(prep.home, prep.folder, Date.now(), after);
          }
          cell.recent = { waited: await minuteStart(prep), ...(newer.length || after ? { rewritten: { newer, after: after ? new Date(after).toISOString() : '' } } : {}) };
        }
        for (const side of ['official', 'tower']) {
          for (const g of ['running', 'calls', 'retrying', 'steer', 'steer-end']) { try { fs.unlinkSync(path.join(prep.gates[side], g)); } catch (_) { /* not there */ } }
          const t0 = Date.now();
          await layout(t, place);
          const o = await open(t, prep, side, place, state);
          /* Where the page was found, to find it again by: the frame it is in may be replaced (current()). */
          const found = o.region;
          const live = async () => (o.frame = await current(t, side, found, o.frame));
          if (o.frame) {
            cell.widths[side] = await fit(t, place, o.frame);
            await cx.settled(await live());
            o.region = await pictureRegion(t, place, o.frame);
          }
          cell.ms[side] = Date.now() - t0;
          if (!o.frame || o.why) {
            cell.missing.push(`${side}: ${o.why || 'no page'}`);
            await keepWhy(t, path.join(dir, `${side}-failed`));
          }
          if (o.recent !== undefined) cell.recent = { ...(cell.recent || {}), [side]: o.recent };
          if (o.frame) {
            /* Where the state opens: the end of the log, or the row it clicked open. */
            const rest = o.rest || { at: 'end' };
            for (const key of p.themes) {
              const t1 = Date.now();
              if (!(await inTheme(t, await live(), key))) cell.missing.push(`${side}: ${key}: the page did not take the theme within 20 s`);
              const shots = [['', rest.at === 'mark' ? rest.words : null, { rest: rest.at }], ...marksOf(prep, state)];
              for (const [mark, text, opts] of shots) {
                const name = `${key}${mark ? `-${mark}` : ''}`;
                let want;
                await live();
                if (!text) { await scroll.toRest(o.frame, opts.rest); want = { at: opts.rest }; }
                else {
                  if (!(await scroll.toText(t, o.frame, text, { start: !!opts.start }))) { cell.missing.push(`${side}: ${key}: no ${JSON.stringify(text)} to scroll to`); continue; }
                  want = { at: opts.start ? 'start' : 'mark', words: text };
                }
                const { toasts, before, after, ...size } = await picture(t, o.region, await live(), path.join(dir, `${side}-${name}.png`), want);
                cell[side][name] = { file: path.relative(out, path.join(dir, `${side}-${name}.png`)), ...size, ...(toasts ? { toasts } : {}) };
                const at = { at: want.at, before: placeOf(before), after: placeOf(after) };
                at.ok = at.before.ok && at.after.ok && at.before.top === at.after.top;
                cell.scroll[side][name] = at;
                if (!at.ok) {
                  cell.off.push(`${side} ${name}: not at ${want.at}${want.words ? ` ${JSON.stringify(want.words)}` : ''} (${JSON.stringify(at.before)} -> ${JSON.stringify(at.after)})`);
                  at.why = (before && before.why) || null;
                  if (want.words) at.placed = scroll.lastPlaced();
                }
              }
              cell.ms[`${side}-${key}`] = Date.now() - t1;
            }
          }
          await finish(t, prep, side, place, state, o.frame ? await live() : null);
        }
        if (state === 'empty') {
          const r = cell.recent || {};
          const want = data.RECENT.map((x) => x.words);
          const of = (r.official && r.official.rows) || [], tw = (r.tower && r.tower.rows) || [];
          r.expected = want;
          r.written = prep.recent ? { at: prep.recent.at.map((x) => new Date(x).toISOString()), apart: prep.recent.apart, latestOther: new Date(prep.recent.latest || 0).toISOString(), later: prep.recent.later } : null;
          r.same = of.length > 0 && JSON.stringify(of) === JSON.stringify(tw) && JSON.stringify(of) === JSON.stringify(want.slice(0, of.length));
          r.sameAges = !!(r.official && r.tower) && JSON.stringify(r.official.ages) === JSON.stringify(r.tower.ages);
          cell.recent = r;
        }
        for (const name of Object.keys(cell.official)) {
          if (!cell.tower[name]) continue;
          cell.joined[name] = path.relative(out, join(path.join(out, cell.official[name].file), path.join(out, cell.tower[name].file), path.join(dir, `${name}.png`)));
        }
        index.cells = index.cells.filter((c) => !(c.place === placeKey && c.state === state)).concat(cell);
        fs.mkdirSync(path.dirname(indexFile), { recursive: true });
        fs.writeFileSync(indexFile, JSON.stringify(index, null, 2));
        console.log(`  note  ${step} ${placeKey}/${state}: ${Object.keys(cell.joined).length} joined, widths ${cell.widths.official}/${cell.widths.tower}, `
          + `made in ${Math.round(cell.ms.official / 1000)}/${Math.round(cell.ms.tower / 1000)} s${cell.missing.length ? `; missing: ${cell.missing.join(' | ')}` : ''}`
          + `${cell.off.length ? `; not where it should be: ${cell.off.length}` : ''}${cell.recent ? `; recent ${cell.recent.same && cell.recent.sameAges ? 'the same' : `differ: ${JSON.stringify({ official: cell.recent.official, tower: cell.recent.tower })}`}` : ''}`);
      }
    }
  } finally {
    await setting(t, 'agentTower.chat.claude.channels', was.channels).catch(() => {});
    await setting(t, 'agentTower.chat.engine', was.engine).catch(() => {});
    await setting(t, 'workbench.colorTheme', was.theme).catch(() => {});
    if (was.mode !== null) await ext(t, 'return api.test.claudeLastMode(arg);', was.mode).catch(() => {});
    await t.call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
  }
  /* What each page's stand-in was started with and read, beside the pictures. */
  for (const side of ['official', 'tower']) { try { fs.copyFileSync(prep.logs[side], path.join(out, 'cc-compare', `stand-in-${side}.jsonl`)); } catch (_) { /* never started */ } }
  try { fs.copyFileSync(prep.calls, path.join(out, 'cc-compare', 'wrapper-calls.txt')); } catch (_) { /* never called */ }
  /* A live state is the same turn on both pages only if Claude Code's panel started the stand-in through the wrapper:
     a call of it for a session (wrapper-calls.txt), and no turn the panel said it could not start. */
  const live = p.states.filter((s) => LIVE[s === 'queued' ? 'running' : s] || s === 'retrying' || s === 'error');
  if (live.length) {
    let sessions = 0;
    try { sessions = fs.readFileSync(prep.calls, 'utf8').split(/\r?\n/).filter((l) => /(^|\s)--input-format(\s|=|$)/.test(l)).length; } catch (_) { /* never called */ }
    /* The messages the stand-in read from Claude Code's panel, one line of its log each (helper/claude-stand-in.js). */
    let read = 0;
    try { read = fs.readFileSync(prep.logs.official, 'utf8').split(/\r?\n/).filter((l) => /"received":/.test(l)).length; } catch (_) { /* never started */ }
    const failed = prep.notStarted.slice(notStartedBefore);
    check(sessions > 0 && read > 0 && failed.length === 0, `${step}: Claude Code's panel starts the stand-in through its process wrapper (claudeCode.claudeProcessWrapper) and the stand-in reads the panel's messages, so that each live state is the same turn on both pages`,
      { wrapper: prep.wrapper, error: prep.wrapperError || '', sessions, read, notStarted: failed });
  }
  const mine = index.cells.filter((c) => c.step === step);
  const both = mine.filter((c) => Object.keys(c.joined).length > 0).length;
  check(both === mine.length, `${step}: each state is pictured in both Claude Code's panel and Agent Tower's page (${both} of ${mine.length})`,
    mine.filter((c) => c.missing.length).map((c) => ({ cell: `${c.place}/${c.state}`, missing: c.missing })));
  const off = mine.flatMap((c) => (c.off || []).map((x) => `${c.place}/${c.state}: ${x}`));
  check(off.length === 0, `${step}: just before and just after each picture, both pages are where its state opens (the end of the log, a subagent's row) or at its mark (the log's start, or the words scrolled into view with no box around them)`, off.slice(0, 40));
  /* Made by the steps that take the empty state. */
  const lists = mine.filter((c) => c.state === 'empty');
  /* The ages are compared when the made-up ones are a minute apart, which minuteStart() keeps within one minute. */
  const minute = !!prep.recent && prep.recent.apart === data.RECENT_APART;
  if (p.states.includes('empty')) {
    check(lists.every((c) => c.recent && c.recent.same && (!minute || c.recent.sameAges)), `${step}: a new conversation's page lists the same latest conversations on both pages, the made-up ones newest first${minute ? ', each with the same age' : ''}`,
      lists.map((c) => ({ cell: c.place, recent: c.recent })));
  }
  const last = { features: ['claude-compare'], part: EDITOR,
    expect: 'The editor area after the last comparison closed its tabs: no editor open, the window otherwise as the step found it.' };
  if (step === 'cc-compare') await t.shot('cc-compare-last', last);
  else if (step === 'cc-compare-side') await t.shot('cc-compare-side-last', last);
  else if (step === 'cc-compare-side-marks') await t.shot('cc-compare-side-marks-last', last);
  else if (step === 'cc-compare-mid') await t.shot('cc-compare-mid-last', last);
  else if (step === 'cc-compare-mid-marks') await t.shot('cc-compare-mid-marks-last', last);
  else if (step === 'cc-compare-wide-marks') await t.shot('cc-compare-wide-marks-last', last);
  else await t.shot('cc-compare-wide-last', last);
}

/* The steps of Undo and Redo from the Edit menu and the Command Palette that also try them in Claude Code's own panel. */
const UNDO_STEPS = Object.freeze(['menu-undo-official', 'menu-undo-probe']);
const wantedAll = (picked) => wanted(picked) || (!!picked && UNDO_STEPS.some((s) => picked.has(s)));

module.exports = { run, prepare, writeWrapper, rewriteWrapper, makeCorpus, wanted: wantedAll, official, plan, join, panelTrust, STEPS, STATES: STATE_NAMES, MARKED, THEMES, PLACES, OFFICIAL,
  internals: { layout, fit, sideWidth, frameIn, shown, open, send, picture, finish, inTheme, keepWhy, regionOf, pictureRegion, outerBox, marksOf, PLACES, THEMES, QUEUED } };
