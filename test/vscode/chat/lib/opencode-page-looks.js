// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode page draws the parts it shares with a Claude Code page the way the Claude Code panel's new look draws
 * them, for test/vscode/chat/run.js, in Dark Modern:
 *   ring box     hovered, the box over the context ring names OpenCode's model in full, wrapping a long name rather than
 *                cutting it, has no line saying the usage could not load, and starts with how much is left until
 *                OpenCode compacts on its own ("88% of context remaining until auto-compact.", 20,000 tokens of the
 *                170,000 at which it compacts in a 200,000-token window), as the engine's `context` event gives that
 *                point (src/opencode/compaction-point.js); without one, with compaction.auto off, how much of the
 *                window is left ("90% of context remaining.")
 *   pressed fold a long output of a command that is not just a listing ("seq 1 60") shows its first 3 lines, a row with
 *                "52 more lines" and its last 5; once its count is pressed, 40 more lines of the middle, its last 5
 *                still under the row, with Show less at the box's top right and beside the count, drawn as a Claude
 *                Code page draws them (no fill, the quiet ink at 0.85 of the chat's size), the box growing with what
 *                it shows
 *   compaction   while it runs no line across the log, the working line saying Compacting…; once done the line between
 *                two wavy lines 7px high
 * Each part is a made-up conversation that the test posts, the way the extension posts one, to the page of a new
 * conversation with the OpenCode the run starts.
 */
const path = require('path');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));

const EDITOR = '#workbench\\.parts\\.editor';
/* A model name in the form OpenCode gives it through a provider that adds where the model runs; it is longer than the
   box holds beside the count at any font size the run uses. */
const MODEL = Object.freeze({ id: 'amazon-bedrock/global.anthropic.claude-haiku-4-5', name: 'Claude Haiku 4.5 (Global cross-region inference)', contextWindow: 200000 });
const SIXTY = Array.from({ length: 60 }, (_, i) => String(i + 1)).join('\n');
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.5;

/* The point at which OpenCode 2.4.1 compacts in MODEL's window when no compaction buffer is set: 15% below the window's
   size. */
const POINT = 170000;

/* The view of an OpenCode conversation whose turns are `parts` ('fold', 'compacting', 'compacted') and whose model is
   MODEL with 20,000 of its 200,000 tokens in use, with the point where OpenCode compacts it unless `point` is false. */
function viewOf(now, part, point = true) {
  const at = (s) => now - 60000 + s * 1000;
  const events = [
    { type: 'ui.model', model: MODEL, at: at(0) },
    { type: 'userMessage', text: 'Count to sixty.', at: at(1) },
    { type: 'turnStart', turnId: 'pl1', at: at(1) },
    { type: 'toolCall', id: 'pl-call-1', name: 'bash', input: { command: 'seq 1 60', description: 'Count to sixty' }, at: at(2) },
    { type: 'toolResult', id: 'pl-call-1', content: SIXTY, at: at(3) },
    { type: 'text', delta: 'Counted to sixty.', at: at(4) },
    { type: 'usage', input: 20000, output: 200, contextUsed: 20000, contextWindow: 200000, at: at(5) },
    ...(point ? [{ type: 'context', window: 200000, autoCompactAt: POINT, modelId: MODEL.id, at: at(5) }] : []),
    { type: 'turnEnd', turnId: 'pl1', reason: 'endTurn', at: at(6) },
  ];
  if (part !== 'fold') {
    events.push({ type: 'userMessage', text: '/compact', at: at(10) }, { type: 'turnStart', turnId: 'pl2', at: at(10) },
      { type: 'compaction', status: 'running', at: at(11) });
    if (part === 'compacted') events.push({ type: 'compaction', status: 'completed', summary: 'The conversation counted to sixty.', at: at(14) }, { type: 'turnEnd', turnId: 'pl2', reason: 'endTurn', at: at(15) });
  }
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}

/* Read in the page: the box over the ring, the long output's box and its Show less buttons, the compaction's line and
   the working line, and the colour the page gives its quiet ink. */
function readLooks() {
  const body = document.body;
  const chat = parseFloat(getComputedStyle(body).getPropertyValue('--vscode-chat-font-size')) || 13;
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const ink = (v, host) => { const p = document.createElement('span'); p.style.color = v; (host || body).append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const box = document.getElementById('ctxBox');
  const model = box && box.querySelector('.ctx-model');
  const ring = shown(box) ? {
    lines: [...box.querySelectorAll(':scope > .ctx-remaining')].map((x) => x.textContent),
    model: model ? { text: model.textContent, cut: model.scrollWidth > model.clientWidth + 0.5, height: model.getBoundingClientRect().height,
      line: parseFloat(getComputedStyle(model).lineHeight) || 0, top: model.getBoundingClientRect().top } : null,
    figuresTop: box.querySelector('.ctx-figures') ? box.querySelector('.ctx-figures').getBoundingClientRect().top : null,
    figures: (box.querySelector('.ctx-figures') || {}).textContent || '',
    status: (box.querySelector('.ctx-status') || {}).textContent || '',
  } : null;
  const tool = [...document.querySelectorAll('#log .tool')].find((t) => (t.querySelector('.tool-in') || t).textContent.includes('seq 1 60'));
  const out = tool && tool.querySelector('.tool-out');
  const lessOf = (b) => { const c = getComputedStyle(b); return { text: b.textContent.trim(), bg: c.backgroundColor, color: c.color, size: parseFloat(c.fontSize), display: c.display, float: c.cssFloat, radius: c.borderTopLeftRadius }; };
  const fold = out ? {
    tailed: out.classList.contains('out-tailed'),
    text: out.innerText,
    count: [...out.querySelectorAll('button.out-more')].filter(shown).map((b) => b.textContent.trim()),
    less: [...out.querySelectorAll('button.out-less')].filter(shown).map(lessOf),
    top: !!out.querySelector('.out-less-top') && shown(out.querySelector('.out-less-top')),
    maxHeight: (() => { const p = out.querySelector('.out-wrap > pre'); return p ? getComputedStyle(p).maxHeight : ''; })(),
    quiet: ink('var(--at-ink-quiet)', out),
  } : null;
  const comp = document.querySelector('#log .compaction');
  const line = comp && comp.querySelector('.compaction-line');
  const pseudo = (w) => { const c = getComputedStyle(line, w); return { mask: c.maskImage || c.webkitMaskImage || '', height: c.height, border: c.borderTopStyle }; };
  const status = document.querySelector('#status .st-word');
  return {
    agent: body.dataset.agent || '', chat, ring, fold,
    compaction: comp ? { shown: shown(comp), label: (comp.querySelector('.compaction-label') || {}).textContent || '', before: line && shown(comp) ? pseudo('::before') : null,
      after: line && shown(comp) ? pseudo('::after') : null } : null,
    working: shown(status) ? status.textContent : '',
    log: (document.getElementById('log') || {}).innerText ? document.getElementById('log').innerText.slice(0, 1200) : '',
    tools: document.querySelectorAll('#log .tool').length,
  };
}

/* t: { page, call, check, shot, until, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  await theme('Default Dark Modern');
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const id = await until(async () => (await activeId()) || null, 30000);
  if (!check(!!id, 'a new OpenCode conversation opens in a tab')) { await theme(themeWas).catch(() => {}); return; }
  const chat = await frameWith(page, '#input', 30000, id);
  if (!check(!!chat, 'its page loads')) { await theme(themeWas).catch(() => {}); return; }
  const post = (part, point = true) => chat.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(Date.now(), part, point));
  const read = () => chat.evaluate(readLooks);
  const when = async (ok, ms = 15000) => (await until(async () => { const x = await read().catch(() => null); return x && ok(x) ? x : null; }, ms, 300)) || read();
  try {
    await post('fold');
    const x0 = await when((x) => !!x.fold && x.fold.count.length > 0);
    if (!check(x0.agent === 'OpenCode' && !!x0.fold, 'the OpenCode page draws the turn with the long output', x0)) return;

    // The box over the ring.
    await page.mouse.move(2, 2).catch(() => {});
    await chat.hover('#ring');
    const r = await when((x) => !!x.ring && !!x.ring.model);
    check(!!r.ring && !!r.ring.model && r.ring.model.text === MODEL.name && !r.ring.model.cut && r.ring.model.height > r.ring.model.line * 1.5,
      'hovered, the box over the ring names OpenCode\'s long model in full, wrapping it instead of cutting it short', r.ring);
    check(!!r.ring && !!r.ring.model && near(r.ring.figuresTop, r.ring.model.top), 'the count at the right of the name\'s first line', r.ring);
    check(!!r.ring && r.ring.lines[0] === '88% of context remaining until auto-compact.', 'its first line says how much is left until OpenCode compacts on its own', r.ring && r.ring.lines);
    check(!!r.ring && !r.ring.status && !r.ring.lines.some((l) => /Couldn.t load/.test(l)), 'it has no line saying the context usage could not load', r.ring);
    check(!!r.ring && /^20(\.0)?k \/ 200(\.0)?k tokens \(10%\)$/.test(r.ring.figures), 'the count says 20k of 200k tokens, 10%', r.ring && r.ring.figures);
    await shot('opencode-page-looks-01-ring', { features: ['opencode-page-looks'], part: EDITOR,
      expect: 'An OpenCode chat tab with a turn that ran "seq 1 60"; over the left part of the message box, the box over the context ring: "88% of context remaining until auto-compact.", under it "Click to see what fills the context. You can compact from there." or "Click to see what fills the context.", then the model "Claude Haiku 4.5 (Global cross-region inference)" in full on two lines, with "20.0k / 200.0k tokens (10%)" at the right of its first line. Not: the name cut short with an ellipsis, or a grey line "Couldn\'t load context usage…".' });
    await page.mouse.move(2, 2).catch(() => {});
    // With no point (compaction.auto off), how much of the window is left.
    await post('fold', false);
    await when((x) => !!x.fold && x.fold.count.length > 0);
    await chat.hover('#ring');
    const r0 = await when((x) => !!x.ring && !!x.ring.lines[0] && !/until/.test(x.ring.lines[0]));
    check(!!r0.ring && r0.ring.lines[0] === '90% of context remaining.', 'with no point where OpenCode compacts, the first line says how much of the window is left', r0.ring && r0.ring.lines);
    await page.mouse.move(2, 2).catch(() => {});
    await post('fold');

    // The long output, folded and then with its count pressed.
    const f0 = await when((x) => !!x.fold && x.fold.count.length > 0);
    const lines0 = f0.fold.text.split('\n').map((l) => l.trim()).filter(Boolean);
    check(f0.fold.count[0] === '52 more lines' && ['1', '2', '3', '56', '57', '58', '59', '60'].every((n) => lines0.includes(n)) && !lines0.includes('4') && !lines0.includes('55'),
      'the long output shows lines 1 to 3, a row with "52 more lines" and lines 56 to 60', { count: f0.fold.count, lines: lines0 });
    await chat.evaluate(() => { const b = document.querySelector('#log .tool .tool-out .out-fold button.out-more'); if (b) b.scrollIntoView({ block: 'center' }); });
    await chat.click('#log .tool .tool-out .out-fold button.out-more');
    const f1 = await when((x) => !!x.fold && x.fold.tailed && x.fold.less.length > 0);
    if (!check(!!f1.fold, 'once its count is pressed, the long output is still drawn', { tools: f1.tools, log: f1.log })) return;
    const lines1 = f1.fold.text.split('\n').map((l) => l.trim()).filter(Boolean);
    check(['1', '43', '56', '57', '58', '59', '60'].every((n) => lines1.includes(n)) && !lines1.includes('44') && !lines1.includes('55'),
      'then lines 1 to 43 are over the row and its last lines, 56 to 60, still under it', lines1);
    const want = f1.chat * 0.85;
    check(f1.fold.tailed && f1.fold.count[0] === '12 more lines' && f1.fold.top && f1.fold.less.length === 2,
      'with its count pressed, 40 more lines of the middle show, with Show less at the box\'s top right and beside "12 more lines"', f1.fold);
    /* Either one box with the caret after its words (b443), or a block with the caret floating at the box's top right. */
    check(f1.fold.less.length > 0 && f1.fold.less.every((b) => b.text === 'Show less' && /rgba\(0, 0, 0, 0\)|transparent/.test(b.bg) && b.color === f1.fold.quiet && near(b.size, want) && /^(inline-)?(flex|block)$/.test(b.display) && b.radius === '6px'),
      'Show less drawn as on a Claude Code page: no fill, the quiet ink at 0.85 of the chat\'s size, 6px corners', { less: f1.fold.less, quiet: f1.fold.quiet, size: want });
    check(f1.fold.less.some((b) => b.float === 'right'), 'the top Show less at the box\'s top right, with the lines flowing round it', f1.fold.less);
    check(f1.fold.maxHeight === 'none', 'the box grows with what it shows instead of scrolling', f1.fold.maxHeight);
    await page.mouse.move(2, 2).catch(() => {});
    await chat.evaluate(() => { const r = document.querySelector('#log .tool .tool-out .out-midrow'); if (r) r.scrollIntoView({ block: 'center' }); });
    await shot('opencode-page-looks-02-fold', { features: ['opencode-page-looks'], part: EDITOR,
      expect: 'The OpenCode page\'s bash row of "seq 1 60" after its count was pressed, scrolled to the middle of its output: the numbers up to 43, then a row "12 more lines ⌄" with a small grey "Show less ⌃" beside it, a hairline across and Open in editor at the right, then 56 to 60 under the row. Not: a grey filled button, a scroll bar inside the box, the row with no lines under it, or a Show less in the text\'s own colour and size.' });

    // The compaction, running and done.
    await post('compacting');
    const c0 = await when((x) => !!x.compaction && /Compacting/.test(x.working));
    check(!!c0.compaction && !c0.compaction.shown, 'while the conversation compacts no line is drawn across the log', c0.compaction);
    check(/^Compacting…$/.test(c0.working), 'the working line says Compacting…', c0.working);
    await shot('opencode-page-looks-03-compacting', { features: ['opencode-page-looks'], part: EDITOR,
      expect: 'The OpenCode page with "/compact" as the last message and under it only the working line "Compacting…" with its three dots. Not: a line across the log saying "Compacting conversation".' });
    await post('compacted');
    const c1 = await when((x) => !!x.compaction && x.compaction.shown);
    /* 7px high to within 1/64 of a screen pixel, since a zoomed-out window rounds lengths to that (6.9975px at
       level -2). */
    const wave = (p) => !!p && /svg/.test(p.mask) && Math.abs(parseFloat(p.height) - 7) <= 0.05 && p.border === 'none';
    check(!!c1.compaction && c1.compaction.shown && /^Conversation compacted/.test(c1.compaction.label) && wave(c1.compaction.before) && wave(c1.compaction.after),
      'once done, "Conversation compacted" between two wavy lines 7px high', c1.compaction);
    await chat.evaluate(() => { const c = document.querySelector('#log .compaction'); if (c) c.scrollIntoView({ block: 'center' }); });
    await shot('opencode-page-looks-04-compacted', { features: ['opencode-page-looks'], part: EDITOR,
      expect: 'The OpenCode page with "Conversation compacted ›" in the middle of the log between two grey wavy lines. Not: thin straight lines either side.' });
  } finally {
    await page.mouse.move(5, 5).catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, viewOf, readLooks, MODEL };
