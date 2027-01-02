// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The grey of each agent's page (--at-ink-quiet, chat/media/chat.css) in the Claude Code panel's quiet ink, for
 * test/vscode/chat/run.js. A Codex page (the stand-in app-server of lib/cx-timeline-rows.js), a Claude Code page (the
 * stand-in claude of lib/t3-replies-common.js) and an OpenCode page, each about 393 pixels wide beside an editor, the
 * width the panel was measured at, show a turn with a thinking row, a file read, a command, a reply and an Agent
 * Tower notice, drawn as Agent Tower's card; the command prints 30 lines, so its box folds them under a count and Open
 * in editor, and the turn reads the editor's problems with getDiagnostics, whose box lists one. In Dark 2026, whose text colour is light enough that
 * the page's ground shows through the quiet ink, Light 2026 and Default High Contrast:
 *   the page's quiet ink  the panel's, worked out here from the theme's text colour and the page's ground as the panel
 *                         works it out (lib/agent-logos.js panelInks): the text colour a fifth of the way into the
 *                         ground, held to a lightness of .72, in a dark theme; .49 to .51 light in a light one; the
 *                         theme's description colour in a high contrast one; and the page's formula on the colour the
 *                         page is drawn on (a Codex page's is set on its body) gives the same ink, a channel off by one
 *   the log's grey parts  the file name in the file-read row is in the quiet ink, and every part of the log drawn in it
 *                         is listed, as is every part drawn in the theme's description colour or the page's fainter
 *                         grey
 *   the boxes' grey words the problem's place "1:7" and its source "ts 2322" in the getDiagnostics box, and the count
 *                         and Open in editor under the folded output, in the quiet ink; Open in editor in the theme's
 *                         text colour in a high contrast theme, as the panel's new look draws them
 *   the times             a call's row, the reply and your message start with their time in the ink the panel draws
 *                         that row's words in (the row's own; a reply's reading ink; your message's strong ink, or the
 *                         colour agentTower.chat.userMessageColor gives it), at .6 of its strength and at .8 of the
 *                         chat's font size; at full strength in a high contrast theme
 *   enough contrast       on the page's ground the ink is at least 4.5 times as bright or as dark as the ground
 * The theme, the layout and the tabs are put back as they were.
 */
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const cx = require('./cx-timeline-rows');
const t3 = require('./t3-replies-common');
const { panelInks } = require('./agent-logos');
const { widthTo } = require('./editor-room');

const EDITOR = '#workbench\\.parts\\.editor';
/* The page this wide, as the Claude Code panel's was measured, with an editor beside the chat. */
const WIDTH = 393;
const THEMES = { dark: 'Dark 2026', light: 'Light 2026', hc: 'Default High Contrast' };
const BODY = { dark: 'vscode-dark', light: 'vscode-light', hc: 'vscode-high-contrast' };
const NAMES = { dark: 'dark', light: 'light', hc: 'high contrast' };
const NOTICE = 'Agent Tower notice, not a message from the user: No longer running: a command this conversation left running detached. '
  + 'Its exit code cannot be known; look at its output if you need the result.';
const MODELS = { codex: 'gpt-5.5-codex', claude: 'claude/claude-opus-5-5-20261201', opencode: 'amazon-bedrock/anthropic.claude-opus-5-5-20261201-v1:0' };
/* Contrast the WCAG asks of words of a common size against their ground. */
const ENOUGH = 4.5;

/* What the command prints: 30 lines, which its box folds to its first lines and a count. */
const TEST_OUT = Array.from({ length: 30 }, (_, i) => `  ok ${i + 1} rate ${i + 1} parses`).join('\n');
/* The one problem the editor reports in BAD, as Claude Code's getDiagnostics tool returns it. */
const BAD = 'bad.ts';
const PROBLEM = Object.freeze({ at: '1:7', source: 'ts 2322' });
const problemsOf = (folder) => JSON.stringify([{ uri: pathToFileURL(path.join(folder, BAD)).href, diagnostics: [{ message: "Type 'string' is not assignable to type 'number'.",
  severity: 'Error', range: { start: { line: 0, character: 6 }, end: { line: 0, character: 7 } }, source: 'ts', code: '2322' }] }]);

/* The calls of the turn, as each agent's program reports a file read and a command, and the editor's problems read as
   Claude Code reads them. */
function callsFor(engine, file, folder) {
  const rel = 'rates/2026/april.csv';
  const diag = { name: 'mcp__claude-vscode__getDiagnostics', input: {}, out: problemsOf(folder) };
  if (engine === 'codex') {
    return [
      { name: 'shell', input: { command: `/bin/bash -lc 'cat ${rel}'`, commandActions: [{ type: 'read', command: `cat ${rel}`, name: 'april.csv', path: file }] }, out: 'day,rate\n1,1.08\n' },
      { name: 'shell', input: { command: "/bin/bash -lc 'npm test'", commandActions: [{ type: 'unknown', command: 'npm test' }] }, out: `${TEST_OUT}\n` },
      diag,
    ];
  }
  if (engine === 'claude') {
    return [
      { name: 'Read', input: { file_path: file }, out: '1\tday,rate\n2\t1,1.08\n' },
      { name: 'Bash', input: { command: 'npm test', description: 'Run the checks' }, out: TEST_OUT },
      diag,
    ];
  }
  return [
    { name: 'read', input: { filePath: file }, out: '<file>\n00001| day,rate\n00002| 1,1.08\n</file>' },
    { name: 'bash', input: { command: 'npm test', description: 'Run the checks' }, out: TEST_OUT },
    diag,
  ];
}

/* The turn and the notice each page is drawn, as the view model gives them for `engine`, its times just past. */
function viewFor(engine, file, folder) {
  const t0 = Date.now() - 40000;
  const events = [
    { type: 'ui.agent', engine },
    { type: 'userMessage', text: 'Read the April rates and run the checks.', at: t0 },
    { type: 'turnStart', turnId: 'qi1', at: t0, modelId: MODELS[engine], effort: 'medium' },
    { type: 'reasoning', delta: 'Reading the rates first, then the checks.', at: t0 + 2000, durationMs: 3000 },
  ];
  callsFor(engine, file, folder).forEach((c, i) => {
    const id = `call_qi${i}`;
    events.push({ type: 'toolCall', id, name: c.name, input: c.input, at: t0 + 6000 + i * 3000 });
    events.push({ type: 'toolResult', id, content: c.out, isError: false, at: t0 + 7000 + i * 3000 });
  });
  events.push({ type: 'text', delta: 'The April rates are in, and all 12 checks pass.', at: t0 + 14000 });
  events.push({ type: 'turnEnd', turnId: 'qi1', reason: 'endTurn', at: t0 + 15000 });
  events.push({ type: 'userMessage', text: NOTICE, synthetic: true, at: t0 + 20000 });
  return vm.toView(vm.reduceAll(events, vm.initialState(), t0 + 21000));
}

/* In the page: the theme's colours, the page's ground, its quiet ink as painted, and the parts of its log drawn in that
   ink, each colour as the 8-bit sRGB (and alpha) a canvas paints it in. */
function readQuiet() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const x = cv.getContext('2d', { willReadFrequently: true });
  /* `c` painted alone, and painted over `under` (an opaque colour). */
  const paint4 = (c) => { x.clearRect(0, 0, 1, 1); x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const over = (c, under) => { x.clearRect(0, 0, 1, 1); x.fillStyle = `rgb(${under.join(',')})`; x.fillRect(0, 0, 1, 1); x.fillStyle = c; x.fillRect(0, 0, 1, 1);
    return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const root = getComputedStyle(document.documentElement);
  const log = document.getElementById('log');
  /* The first background under the log that is painted, else the editor's. */
  let ground = null;
  for (let e = log; e && !ground; e = e.parentElement) { const c = paint4(getComputedStyle(e).backgroundColor); if (c[3] === 255) ground = c.slice(0, 3); }
  if (!ground) ground = paint4(root.getPropertyValue('--vscode-editor-background').trim()).slice(0, 3);
  const probe = document.createElement('div');
  probe.style.color = 'var(--at-ink-quiet)';
  log.append(probe);
  const quiet = getComputedStyle(probe).color;
  probe.remove();
  /* The parts of the log drawn in the quiet ink: an element with words of its own, or its ::before or ::after with
     words, by its tag and classes, with the first of its words. */
  const parts = new Map();
  const ownWords = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
  for (const e of log.querySelectorAll('*')) {
    if (!e.getClientRects().length) continue;
    const name = `${e.tagName.toLowerCase()}${[...e.classList].map((c) => `.${c}`).join('')}`;
    const cs = getComputedStyle(e);
    if (cs.visibility !== 'hidden' && cs.color === quiet && ownWords(e)) { if (!parts.has(name)) parts.set(name, ownWords(e).slice(0, 40)); }
    for (const pseudo of ['::before', '::after']) {
      const ps = getComputedStyle(e, pseudo);
      const words = /^"(.+)"$/.exec(ps.content || '');
      if (words && words[1].trim() && ps.color === quiet && !parts.has(name + pseudo)) parts.set(name + pseudo, words[1].slice(0, 40));
    }
  }
  /* The colour under `e`: the ground, with every background from the outermost to `e`'s own laid over it. */
  const under = (e) => {
    const fills = [];
    for (let n = e; n && n !== document.documentElement; n = n.parentElement) fills.unshift(getComputedStyle(n).backgroundColor);
    return fills.reduce((g, c) => (paint4(c)[3] ? over(c, g) : g), ground);
  };
  /* `e`'s words as painted: its colour at its opacity over what is under it. */
  const shownOf = (e, cs) => { const c = paint4(cs.color); const a = (c[3] / 255) * Number(cs.opacity); const g = under(e.parentElement);
    return c.slice(0, 3).map((v, i) => Math.round(v * a + g[i] * (1 - a))); };
  const first = (sel) => [...log.querySelectorAll(sel)].find((e) => !e.hidden && e.getClientRects().length) || null;
  const inked = (e) => { if (!e) return null; const cs = getComputedStyle(e); return { words: e.textContent.trim().slice(0, 40), colour: paint4(cs.color), shown: shownOf(e, cs) }; };
  /* The grey words of the getDiagnostics call's box and under the folded output. */
  const boxes = { at: inked(first('.tool-out .problem-at')), src: inked(first('.tool-out .problem-src')),
    more: inked(first('.out-more')), open: inked(first('.out-open')) };
  /* A colour worked out inside `host`, as a word there would have it. */
  const inkIn = (host, css) => { const s = document.createElement('span'); s.style.color = css; host.append(s); const c = getComputedStyle(s).color; s.remove(); return paint4(c); };
  const sizer = document.createElement('span');
  sizer.style.fontSize = 'calc(var(--vscode-chat-font-size, 13px) * 0.8)';
  log.append(sizer);
  const stampSize = parseFloat(getComputedStyle(sizer).fontSize);
  sizer.remove();
  /* Each time: its colour, opacity and size as drawn, the ink the panel uses for that row's words, and how it shows.
     Its opacity is the effective one: its own times that of each box around it up to its row: a reply's time line fades
     as a whole, so that its ellipsis fades with it. */
  const faded = (e) => { let o = 1; for (let n = e; n && !n.matches('.tl, .msg, #log'); n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; };
  const stamp = (time, want) => {
    if (!time) return null;
    const cs = getComputedStyle(time);
    const o = faded(time);
    return { words: time.textContent.trim(), colour: paint4(cs.color), opacity: Math.round(o * 1000) / 1000, size: parseFloat(cs.fontSize), want: want(time),
      shown: shownOf(time, { color: cs.color, opacity: o }) };
  };
  const stamps = {
    call: stamp(first('.tool.tl > .meta .time'), (t) => paint4(getComputedStyle(t.closest('.tool')).color)),
    reply: stamp(first('.msg.reply > .meta .time'), (t) => inkIn(t.parentElement, 'var(--at-ink-read)')),
    yours: stamp(first('.msg.user .meta > .time'), (t) => inkIn(t.parentElement, 'var(--own-text, var(--at-ink-strong))')),
  };
  /* The page's quiet ink worked out again by the page's formula from the colour shown under the log. */
  const g = `rgb(${ground.join(' ')})`;
  const body = document.body.classList;
  const formula = body.contains('vscode-high-contrast') ? 'var(--vscode-descriptionForeground)'
    : body.contains('vscode-light') ? `oklab(from color-mix(in oklab, oklab(from var(--vscode-foreground) min(l, max(0.5, (l - 0.73) * 1000)) a b) 80%, ${g}) clamp(0.49, l, 0.51) a b / 1)`
      : `rgb(from color-mix(in srgb, oklab(from color-mix(in oklab, oklab(from var(--vscode-foreground) max(l, clamp(0, (l - 0.45) * 1000, 0.79)) a b) 80%, ${g}) min(l, 0.72) a b / 1) 67%, `
        + `oklch(from ${g} 1 0 0 / calc(clamp(0, (l - 0.245) * 8, 0.3) * clamp(0, (0.6 - l) * 20, 1)))) r g b / 1)`;
  const onGround = inkIn(log, formula);
  /* The parts drawn in the theme's description colour (--muted) or the page's fainter grey (--faint) and not in the quiet
     ink, by their tag and classes. */
  const muted = getComputedStyle(log).getPropertyValue('--muted') ? inkIn(log, 'var(--muted)') : null;
  const faint = inkIn(log, 'var(--faint)');
  const greys = new Map();
  for (const e of log.querySelectorAll('*')) {
    if (!e.getClientRects().length || !ownWords(e)) continue;
    const c = paint4(getComputedStyle(e).color);
    if (c.join() === paint4(quiet).join()) continue;
    const which = muted && c.join() === muted.join() ? 'muted' : c.join() === faint.join() ? 'faint' : '';
    const name = `${e.tagName.toLowerCase()}${[...e.classList].map((x) => `.${x}`).join('')}`;
    if (which && !greys.has(name)) greys.set(name, `${which} "${ownWords(e).slice(0, 30)}"`);
  }
  return { agent: document.body.dataset.agent || '', body: document.body.className, theme: document.body.dataset.vscodeThemeId || '', vw: innerWidth, boxes, stamps, stampSize, onGround,
    greys: [...greys].map(([k, v]) => `${k} ${v}`), problems: log.querySelectorAll('.tool-out .problem').length, folded: !!first('.out-more'),
    fg: paint4(root.getPropertyValue('--vscode-foreground').trim()).slice(0, 3), desc: paint4(root.getPropertyValue('--vscode-descriptionForeground').trim()),
    ground, quiet: paint4(quiet), shown: over(quiet, ground), parts: [...parts].map(([k, v]) => `${k} "${v}"`),
    name: (() => { const n = [...log.querySelectorAll('.tool .tool-head .tool-name')].find((e) => /^read$/i.test(e.textContent.trim()));
      return n ? { words: n.textContent.trim(), colour: getComputedStyle(n).color, quiet: getComputedStyle(n).color === quiet } : null; })(),
    rows: log.querySelectorAll('.tool').length, notices: log.querySelectorAll('details.aside.tower-notice').length, thinking: log.querySelectorAll('details.reasoning').length };
}

/* WCAG's contrast of two 8-bit sRGB colours. */
function contrast(a, b) {
  const lum = (c) => { const [r, g, bl] = c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, folder } = t;
  const beside = path.join(folder, 'quiet-ink-notes.txt');
  fs.writeFileSync(beside, 'A file beside the chat, so that the chat is as wide as the panel was measured.\n');
  const file = path.join(folder, 'rates', '2026', 'april.csv');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'day,rate\n1,1.08\n');
  fs.writeFileSync(path.join(folder, BAD), 'const n: number = "one";\n');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const area = () => page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
  const besideFile = () => call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true, preview: false }); return true;`, beside);
  const closeFile = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.toString() === vscode.Uri.file(arg).toString());
    await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`, beside).catch(() => false);
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const quiet = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => false);

  /* The pictures, each agent's page in each theme, by their names. */
  const picture = (key, opts) => {
    switch (key) {
      case 'claude dark': return shot('page-quiet-ink-01-claude-dark', opts);
      case 'claude light': return shot('page-quiet-ink-02-claude-light', opts);
      case 'claude hc': return shot('page-quiet-ink-03-claude-hc', opts);
      case 'codex dark': return shot('page-quiet-ink-04-codex-dark', opts);
      case 'codex light': return shot('page-quiet-ink-05-codex-light', opts);
      case 'codex hc': return shot('page-quiet-ink-06-codex-hc', opts);
      case 'opencode dark': return shot('page-quiet-ink-07-opencode-dark', opts);
      case 'opencode light': return shot('page-quiet-ink-08-opencode-light', opts);
      default: return shot('page-quiet-ink-09-opencode-hc', opts);
    }
  };

  const pages = [
    { engine: 'claude', agent: 'Claude Code',
      open: async () => { const c = await t3.open(t, 'quiet-ink'); return c ? { id: c.id, done: () => c.close() } : null; } },
    { engine: 'codex', agent: 'Codex',
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        const got = await cx.codexPage(t);
        const id = ((await chatTabs()).find((x) => !known.includes(x.id)) || {}).id || '';
        return got ? { id, done: async () => { if (id) await closeChat(id); await cx.dropStandIn(call); } } : null;
      } },
    { engine: 'opencode', agent: 'OpenCode',
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
        const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
        return id ? { id, done: () => closeChat(id) } : null;
      } },
  ];

  try {
    for (const p of pages) {
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `quiet ink: a new ${p.agent} conversation opens in a tab`, opened)) { if (opened) await opened.done(); continue; }
      try {
        await besideFile();
        /* The chat's group the share of the editor area that leaves its page WIDTH wide. */
        /* Read once the layout under the page is done (lib/editor-room.js). */
        const find = () => frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
        const all = await area();
        await widthTo(t, find, WIDTH, { most: 0.8, start: all > 0 ? (WIDTH + 2) / all : 0, layout });
        const chat = await find();
        const vw = chat ? await chat.evaluate(() => innerWidth).catch(() => 0) : 0;
        if (!check(!!chat && Math.abs(vw - WIDTH) <= 2, `quiet ink: the ${p.agent} page is about ${WIDTH} pixels wide`, { vw })) continue;
        await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), viewFor(p.engine, file, folder));
        for (const which of ['dark', 'light', 'hc']) {
          await theme(THEMES[which]);
          const seen = await until(async () => {
            const v = await chat.evaluate(readQuiet).catch(() => null);
            /* The theme the page says it has, not only its kind: the theme before may be of the same kind. */
            return v && v.theme === THEMES[which] && v.body.split(' ').includes(BODY[which]) && v.rows >= 2 && v.notices >= 1 && v.thinking >= 1 ? v : null;
          }, 20000, 300) || await chat.evaluate(readQuiet).catch(() => null);
          const tag = `quiet ink, ${NAMES[which]} theme, the ${p.agent} page`;
          if (!check(!!seen && seen.theme === THEMES[which] && seen.body.split(' ').includes(BODY[which]) && seen.rows >= 2 && seen.notices >= 1 && seen.thinking >= 1,
            `${tag}: in ${THEMES[which]}, the turn's thinking row, its calls' rows and the notice, Agent Tower's card, are drawn`, seen)) continue;
          const want = panelInks({ fg: seen.fg, bg: seen.ground, desc: seen.desc.slice(0, 3) }, which).quiet;
          const near = (a, b, d = 2) => a.every((c, i) => Math.abs(c - b[i]) <= d);
          const same = which === 'hc' ? near(seen.quiet, seen.desc, 1) : seen.quiet[3] === 255 && near(seen.quiet.slice(0, 3), want);
          const ratio = Math.round(contrast(seen.shown, seen.ground) * 100) / 100;
          console.log(`  note  ${tag}, ${seen.vw}px: quiet rgba(${seen.quiet}) shown rgb(${seen.shown}) on ground rgb(${seen.ground}), contrast ${ratio}; theme fg rgb(${seen.fg}) description rgba(${seen.desc}); `
            + `the panel's quiet rgb(${which === 'hc' ? seen.desc : want}); in it: ${seen.parts.join('; ') || 'nothing'}`);
          check(same, `${tag}: its quiet ink is the Claude Code panel's, worked out of the theme's text colour and the page's ground${which === 'hc' ? ' (the theme\'s description colour)' : ''}`,
            { quiet: seen.quiet, want: which === 'hc' ? seen.desc : want, fg: seen.fg, ground: seen.ground });
          check(!!seen.name && seen.name.quiet, `${tag}: the name of the file read's row is drawn in it`, { name: seen.name, quiet: seen.quiet });
          check(ratio >= ENOUGH, `${tag}: on the page's ground the quiet ink has a contrast of at least ${ENOUGH} to 1`, { ratio, shown: seen.shown, ground: seen.ground });
          const one = (a, b) => !!a && !!b && a.every((c, i) => Math.abs(c - b[i]) <= 1);
          check(one(seen.quiet, seen.onGround), `${tag}: the page's formula on the colour the page is drawn on gives the same quiet ink, a channel off by one at most`,
            { quiet: seen.quiet, onGround: seen.onGround, ground: seen.ground });
          const b = seen.boxes;
          const desc = (x) => (x ? `"${x.words}" rgba(${x.colour}) shown rgb(${x.shown})` : 'not drawn');
          console.log(`  note  ${tag}: getDiagnostics box ${desc(b.at)}, ${desc(b.src)}; under the output ${desc(b.more)}, ${desc(b.open)}`);
          /* The editor's problems have their box on every page the call is drawn as Claude Code's; the folded output's
             count and Open in editor on a Claude Code and an OpenCode page. */
          const boxed = p.engine !== 'codex' || seen.problems > 0;
          if (boxed) {
            check(!!b.at && !!b.src && b.at.words === PROBLEM.at && b.src.words === PROBLEM.source && one(b.at.colour, seen.quiet) && one(b.src.colour, seen.quiet),
              `${tag}: the getDiagnostics box draws the problem's place "${PROBLEM.at}" and its source "${PROBLEM.source}" in the quiet ink`, { at: b.at, src: b.src, quiet: seen.quiet });
          }
          if (p.engine !== 'codex' || seen.folded) {
            check(!!b.more && /^\d+ more lines$/.test(b.more.words) && one(b.more.colour, seen.quiet),
              `${tag}: under the folded output its count of the lines left out is in the quiet ink`, { more: b.more, quiet: seen.quiet });
            const openWant = which === 'hc' ? [...seen.fg, 255] : seen.quiet;
            check(!!b.open && b.open.words === 'Open in editor' && one(b.open.colour, openWant),
              `${tag}: and Open in editor beside it ${which === 'hc' ? "in the theme's text colour, opaque" : 'in the quiet ink'}`, { open: b.open, want: openWant });
          }
          const opacity = which === 'hc' ? 1 : 0.6;
          for (const [row, label] of [['call', "a call's row"], ['reply', 'the reply'], ['yours', 'your message']]) {
            const s = seen.stamps[row];
            console.log(`  note  ${tag}: the time of ${label} ${s ? `"${s.words}" rgba(${s.colour}) at ${s.opacity}, ${s.size}px, shown rgb(${s.shown}); its row's ink rgba(${s.want})` : 'not drawn'}`);
            check(!!s && one(s.colour, s.want) && Math.abs(s.opacity - opacity) < 0.005 && Math.abs(s.size - seen.stampSize) < 0.05,
              `${tag}: the time of ${label} is in the ink the panel draws that row's words in, at ${opacity} of its strength and ${seen.stampSize}px`, { stamp: s, opacity, size: seen.stampSize });
          }
          console.log(`  note  ${tag}: drawn in the description colour or the fainter grey: ${seen.greys.join('; ') || 'nothing'}`);
          await page.mouse.move(2, 450);
          await quiet();
          await chat.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = 0; }).catch(() => {});
          const grey = which === 'light' ? 'mid grey, clearly darker than the white page' : which === 'hc' ? 'a light grey, clear on the black page' : 'light grey, clearly lighter than the dark page';
          await picture(`${p.engine} ${which}`, { features: ['page-quiet-ink'], part: EDITOR,
            expect: `The editor area in a ${NAMES[which]} theme: on the left a ${p.agent} conversation about ${WIDTH} pixels wide, on the right quiet-ink-notes.txt. In the conversation, from the top: your message "Read the April rates and run the checks." with its time in small grey figures, a thinking row "Thought for 3s", a row reading april.csv and a row running npm test whose box shows the first lines of its output and under them "25 more lines" at the left and an underlined Open in editor at the right, then a getDiagnostics row whose box lists bad.ts and a problem "1:7 Error Type 'string' is not assignable to type 'number'. ts 2322"; further down (it may be past the bottom) the reply "The April rates are in, and all 12 checks pass." and Agent Tower's notice card about a command left running, its mark, "Agent Tower notice" and one line. Each row's time over it is in small figures a little dimmer than its row's words${which === 'hc' ? ' (in this high contrast theme as bright as the words)' : ''}. The grey words (the calls' tool names or folder, "1:7", "ts 2322", the count${which === 'hc' ? '' : ', Open in editor'}) are ${grey}, as easy to read as the rest${which === 'hc' ? ', and Open in editor is white like the text' : ''}.` });
        }
      } finally {
        await closeFile();
        await opened.done();
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  }
}

module.exports = { run, viewFor, readQuiet, contrast };
