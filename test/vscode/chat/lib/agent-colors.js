// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each agent's page in its own colour, for test/vscode/chat/run.js on the stand-ins (a Claude Code conversation on
 * helper/claude-stand-in.js, a Codex one on test/fake-codex-app-server.js, an Antigravity one on test/fake-agy.js, an
 * OpenCode one on the fake backend): Claude Code in Claude's orange, Codex in the green of the extension's icon,
 * Antigravity in its magenta and OpenCode in the icon's blue. Each page is read with
 * one of your messages answered, in Dark Modern and Light Modern, and (for your message and the context ring only) in
 * Default High Contrast and Default High Contrast Light too. Every colour is read as the 8-bit sRGB a canvas paints it
 * in, over the page's background wherever the part is see-through, and compared, with each channel off by two at most,
 * against the colour the page's own colour variables give for it:
 *
 *   the page's mark       the icon's orange (a deeper orange in a light theme), its green (a deep green), its blue
 *                         (a deeper blue), Antigravity's magenta (a deeper magenta), as chat/media/palette.css gives them: your message's bar, the message box's edge with
 *                         the focus in it, the context ring's arc and its outline once the context runs low, a running
 *                         call's dot and ring, the working line's dots, a checked box, an answered option, the box of a
 *                         message you edit and the flash of one you jump to, Compacting and a todo in progress, and on a
 *                         Codex page the bar of the account and usage meter
 *   the page's tint       the icon's orange, green or blue 18% (12% in a light theme) into your message's own
 *                         fill (the text colour 10%, 7% in a light theme, into the page's ground): your message's fill;
 *                         none in high contrast
 *   the box at rest       the page's mark 30% into the box's raised surface
 *   the main fill         the send and stop buttons, a switch that is on and the effort's steps: the deeper orange,
 *                         the green (its deep green in a light theme), the deeper blue; a main button with words on it a
 *                         fill whose contrast with its words is at least 4.5 to 1: the deeper orange, the green, the
 *                         deeper blue
 *   a toggle that is on   the page's mark 25% over the button's ground
 *
 * The words of your message are read against its fill, at 4.5 to 1 at least. The parts that keep the theme's own colour
 * must read the same on the four pages: links, the rail's buttons, a menu's chosen row, a badge, a change's figures
 * and the keyboard's focus ring, the theme's own on a Codex page too. With agentTower.chat.userMessageEdge off, your
 * message has no bar and its own fill alone. Some parts are not on the page at rest; they are added for the measurement
 * with the classes the page's script gives them, and removed after. The values read are written to agent-colors.json in
 * the run's results; the themes, the channels and the setting are put back as they were.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { kit } = require('./t1-menu');
const palette = require('../../../../chat/test/ui/palette');
const FS = require('./forced-sweep');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const CODEX_STAND_IN = path.join(REPO, 'test', 'fake-codex-app-server.js');
const AGY_STAND_IN = path.join(REPO, 'test', 'fake-agy.js');
const VIEW = 'agentTower.chat.chat';
const AGENTS = ['claude', 'codex', 'antigravity', 'opencode'];
const COLOURED = AGENTS;
const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode', antigravity: 'Antigravity' };
const ASKS = { claude: 'Look around the project.', codex: 'Say hello.', antigravity: 'text Say hello.', opencode: 'Say: Ready.' };
const THEMES = { dark: 'Default Dark Modern', light: 'Default Light Modern', hc: 'Default High Contrast', hclight: 'Default High Contrast Light' };
const WORKBENCH = { dark: 'vs-dark', light: 'vs', hc: 'hc-black', hclight: 'hc-light' };
const BODY = { dark: 'vscode-dark', light: 'vscode-light', hc: 'vscode-high-contrast', hclight: 'vscode-high-contrast-light' };
/* Each agent's colours as palette.css gives its page in a dark and a light theme: the mark, the icon's own colour, the
   main fill, and the fill of a main button with words on it (a Codex page's is its fill). */
const byTheme = (pick) => Object.fromEntries(COLOURED.map((a) => [a, { dark: pick(palette.page(NAMES[a], 'dark')), light: pick(palette.page(NAMES[a], 'light')) }]));
const MARK = byTheme((p) => p.mark);
const LOGO = Object.fromEntries(COLOURED.map((a) => [a, palette.page(NAMES[a], 'dark').logo]));
const FILL = byTheme((p) => p.fill);
const WORDS = byTheme((p) => p.mainFill || p.fill);
/* Light themes, high contrast light included, take the deeper mark. */
const markOf = (agent, which) => MARK[agent][which === 'light' || which === 'hclight' ? 'light' : 'dark'];

/* In the page: each part's colours as 8-bit sRGB hex, and the colours the page's own variables give the formulas above,
   worked out in the same places. `want` carries the agent's mark, tint and main fill. */
function readColors(want) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const paint = (c, under) => {
    cx.clearRect(0, 0, 1, 1);
    if (under) { cx.fillStyle = under; cx.fillRect(0, 0, 1, 1); }
    cx.fillStyle = '#000';
    cx.fillStyle = c;
    cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    return '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
  };
  const cs = (e, p) => getComputedStyle(e, p || null);
  const log = document.getElementById('log');
  const made = [];
  const add = (parent, html) => { const t = document.createElement('div'); t.innerHTML = html; const e = t.firstElementChild; parent.appendChild(e); made.push(e); return e; };
  /* A colour expression as the page resolves it inside `where`. */
  const resolve = (where, expr, prop = 'backgroundColor') => {
    const p = document.createElement('i');
    p.style.cssText = `position: absolute; width: 0; height: 0; ${prop === 'color' ? 'color' : 'background-color'}: ${expr};`;
    where.appendChild(p);
    const v = cs(p)[prop === 'color' ? 'color' : 'backgroundColor'];
    p.remove();
    return v;
  };
  const ground = paint(resolve(log, 'var(--page-bg)'));
  const over = (c) => paint(c, ground);
  const light = document.body.classList.contains('vscode-light') || document.body.classList.contains('vscode-high-contrast-light');
  const hc = document.body.classList.contains('vscode-high-contrast');
  const out = { ground, light, hc, got: {}, want: {} };
  const put = (key, got, wanted) => { out.got[key] = got; if (wanted !== undefined) out.want[key] = wanted; };

  /* Your message: its bar, its fill and its words, and the fill the formula gives, computed in the page. */
  const msg = [...log.querySelectorAll('.msg.user:not(.supervisor):not(.peer):not(.queued-msg)')].pop();
  if (msg) {
    const box = msg.querySelector('.user-box');
    const fill = over(cs(box).backgroundColor);
    put('ownBar', over(cs(box).borderLeftColor), want.mark);
    put('ownEdges', [cs(box).borderTopColor, cs(box).borderRightColor, cs(box).borderBottomColor].every((c) => /rgba\(.*, 0\)$|transparent/.test(c)) ? 'transparent' : 'drawn', hc ? undefined : 'transparent');
    const own = `color-mix(in srgb, var(--at-fg) ${hc ? 0 : light ? 7 : 10}%, var(--page-bg))`;
    put('ownFill', fill, hc ? ground : over(resolve(msg, `color-mix(in srgb, ${want.logo} ${light ? 12 : 18}%, ${own})`)));
    put('ownInk', paint(cs(msg.querySelector('.bubble')).color, fill));
    put('ownPlainFill', over(resolve(msg, own)));
  }
  /* The pinned copy, which is in the page while hidden. */
  const pinned = document.getElementById('pinned');
  if (pinned && msg) {
    put('pinnedBar', over(cs(pinned).borderLeftColor), want.mark);
  }
  /* A message waiting in the queue, added for the measurement. */
  const queued = document.getElementById('queued');
  if (queued) {
    const q = add(queued, '<div class="msg user queued-msg"><div class="user-box"><div class="bubble">Queued words</div></div></div>');
    put('queuedFill', over(cs(q.querySelector('.user-box')).backgroundColor), hc ? undefined : over(resolve(q, `color-mix(in srgb, ${want.logo} ${light ? 12 : 18}%, var(--page-bg))`)));
  }
  /* The message box at rest and with the focus in it, in its mode's colour over the box's raised surface. */
  const composer = document.getElementById('composer');
  const raised = paint(cs(composer).backgroundColor, ground);
  put('boxRest', want.rest ? paint(want.rest, raised) : 'not read', hc ? undefined : paint(resolve(composer, `color-mix(in srgb, ${want.mark} 30%, var(--box-raised))`), raised));
  put('boxFocus', paint(resolve(composer, 'var(--box-mode)'), raised), hc ? undefined : want.mark);
  put('boxFocused', composer.matches(':focus-within') ? paint(cs(composer).borderTopColor, raised) : 'not focused', hc ? undefined : want.mark);
  /* The send button, with and without words to send, and the stop button, which the page keeps while it is hidden. */
  const send = document.getElementById('send'), stop = document.getElementById('stop');
  const wasEmpty = send.classList.contains('empty');
  send.classList.remove('empty');
  put('send', paint(cs(send).backgroundColor, raised), hc ? undefined : want.fill);
  send.classList.add('empty');
  put('sendEmpty', paint(cs(send).backgroundColor, raised));
  send.classList.toggle('empty', wasEmpty);
  put('stop', paint(cs(stop).backgroundColor, raised), hc ? undefined : want.fill);
  /* The context ring. */
  const ring = document.getElementById('ring') || document.querySelector('.ring');
  if (ring) {
    const fillEl = ring.querySelector('.fill');
    /* A Claude Code page's ring in high contrast is still drawn in Claude's own orange (claude-composer-footer.css). */
    put('ringArc', fillEl ? paint(cs(fillEl).stroke, raised) : '', want.mark);
    const wasLow = ring.classList.contains('low');
    ring.classList.add('low');
    put('ringFrame', cs(ring).outlineStyle === 'none' ? 'none' : paint(cs(ring).outlineColor, raised), want.mark);
    ring.classList.toggle('low', wasLow);
  }
  if (hc) { made.forEach((e) => e.remove()); return out; }
  /* Log rows added for the measurement: a running call, one waiting for you, a command left running, Compacting, a todo
     in progress, an edited message's box and a flashed one. */
  const running = add(log, '<div class="tool tl state-running"><div class="tool-head"><span class="tool-name">Bash</span></div></div>');
  put('runningDot', over(cs(running, '::before').backgroundColor), want.mark);
  const waiting = add(log, '<div class="tool tl state-running waiting"><div class="tool-head"><span class="tool-name">Bash</span></div></div>');
  put('waitingDot', over(cs(waiting, '::before').backgroundColor));
  put('themeFocus', paint(cs(document.documentElement).getPropertyValue('--vscode-focusBorder').trim() || 'transparent', ground));
  const bgRuns = add(log, '<div class="tool tl state-done bg-runs"><div class="tool-head"><span class="tool-name">Bash</span></div></div>');
  put('bgRing', over(cs(bgRuns, '::before').borderTopColor), want.mark);
  const comp = add(log, '<div class="compaction status-running"><div class="compaction-line"><span class="compaction-label">Compacting</span></div></div>');
  put('compacting', over(cs(comp.querySelector('.compaction-label')).color), want.mark);
  const todo = add(log, '<div class="todo-in_progress"><span class="codicon codicon-circle"></span></div>');
  put('todoDoing', over(cs(todo.firstElementChild).color), want.mark);
  const edit = add(log, '<div class="edit-box">x</div>');
  put('editBox', over(cs(edit).borderTopColor), want.mark);
  if (msg) {
    msg.classList.add('flash');
    put('flash', over(cs(msg.querySelector('.user-box')).outlineColor), want.mark);
    msg.classList.remove('flash');
  }
  /* The working line's dots and the new-message dot of Jump to bottom. */
  const status = document.getElementById('status');
  if (status) {
    const was = status.className, kids = [...status.childNodes];
    const dots = document.createElement('span');
    dots.className = 'st-dots';
    dots.innerHTML = '<i></i><i></i><i></i>';
    status.classList.add('working');
    status.replaceChildren(dots);
    put('statusDots', over(cs(dots).color), want.mark);
    status.replaceChildren(...kids);
    status.className = was;
  }
  const tb = document.getElementById('toBottom');
  if (tb) {
    const had = tb.classList.contains('has-new');
    tb.classList.add('has-new');
    put('newDot', over(cs(tb, '::after').backgroundColor), want.bright);
    tb.classList.toggle('has-new', had);
  }
  /* A question's checked box and chosen option, a main button and a permission's main button, a switch that is on,
     and the effort's steps. */
  const q = add(log, '<div class="question"><div class="q-field"><label class="q-option"><input type="checkbox" checked><span>One</span></label><label class="q-option"><input type="radio" checked><span>Two</span></label></div></div>');
  put('checkbox', over(cs(q.querySelector('input[type=checkbox]')).backgroundColor), want.mark);
  put('radio', over(cs(q.querySelector('input[type=radio]')).borderTopColor), want.mark);
  const primary = add(document.body, '<button class="primary">Go</button>');
  put('primary', over(cs(primary).backgroundColor), want.words);
  put('primaryInk', paint(cs(primary).color, over(cs(primary).backgroundColor)));
  const perm = add(log, '<div class="permission"><div class="perm-actions"><button class="primary">Allow</button></div></div>');
  put('permPrimary', over(cs(perm.querySelector('button')).backgroundColor), want.words);
  const sw = add(document.body, '<span class="switch-track on"><span class="switch-thumb"></span></span>');
  put('switchOn', over(cs(sw).backgroundColor), want.fill);
  const steps = add(document.body, '<div class="model-effort-steps"><span class="effort-step filled"></span><span class="effort-step current"></span></div>');
  put('effortFilled', over(cs(steps.children[0]).backgroundColor), want.fill);
  const eff = add(document.body, '<div class="effort-steps"><span class="effort-step current"></span></div>');
  put('effortCurrent', over(cs(eff.firstElementChild).backgroundColor), want.fill);
  /* Toggles that are on: the subagent filter, a turn toggle, the editor context pill. */
  const tint = (el) => over(resolve(el.parentElement || document.body, `color-mix(in srgb, ${want.mark} 25%, transparent)`));
  const sub = document.getElementById('subBtn');
  if (sub) {
    const had = sub.classList.contains('filtered');
    sub.classList.add('filtered');
    put('subFiltered', over(cs(sub).backgroundColor), tint(sub));
    sub.classList.toggle('filtered', had);
  }
  const tt = document.querySelector('#tools .turn-toggle');
  if (tt) {
    const had = tt.classList.contains('on');
    tt.classList.add('on');
    put('turnToggleOn', over(cs(tt).backgroundColor), want.agent === 'Codex' ? undefined : tint(tt));
    tt.classList.toggle('on', had);
  }
  const ctx = document.querySelector('.ctx-pill');
  if (ctx) {
    const had = ctx.classList.contains('on');
    ctx.classList.add('on');
    put('ctxPillOn', over(cs(ctx).backgroundColor), want.agent === 'Codex' ? tint(ctx) : undefined);
    ctx.classList.toggle('on', had);
  }
  /* What keeps the theme's colour: a link, a mention, the rail, a menu's chosen row, a badge, a change's figures, the
     model pill's words, and the keyboard's focus ring (read, not judged). */
  const link = add(log, '<div class="msg reply"><div class="md"><p><a href="#x">a link</a></p></div></div>');
  put('link', over(cs(link.querySelector('a')).color));
  put('themeLink', paint(cs(document.documentElement).getPropertyValue('--vscode-textLink-foreground').trim() || 'transparent', ground));
  if (msg) { const m = add(msg.querySelector('.bubble'), '<span class="mention-chip">@a.js</span>'); put('mention', over(cs(m).color)); }
  const rail = document.querySelector('.rail-btn');
  if (rail) put('rail', over(cs(rail).color));
  const row = add(document.body, '<div class="menu-item active">row</div>');
  put('menuActive', over(cs(row).backgroundColor));
  const badge = add(document.body, '<span class="map-badge">2</span>');
  put('badge', over(cs(badge).backgroundColor));
  const nAdd = add(document.body, '<span class="n-add">+3</span>'), nDel = add(document.body, '<span class="n-del">-2</span>');
  put('nAdd', over(cs(nAdd).color));
  put('nDel', over(cs(nDel).color));
  const model = document.querySelector('.model-pill');
  if (model) put('modelPill', over(cs(model).color));
  const ringBtn = add(document.body, '<button style="outline: var(--at-focus-outline, 1px solid var(--vscode-focusBorder))">x</button>');
  put('focusRing', over(cs(ringBtn).outlineColor));
  /* A Codex page's account and usage meter: its bar in the page's green, not the theme's chart blue. */
  if (want.agent === 'Codex') {
    const meter = add(document.body, '<div class="cx-meter-track"><span class="cx-meter-fill" style="width: 50%"></span></div>');
    put('meterFill', over(cs(meter.firstElementChild).backgroundColor), hc ? undefined : want.mark);
  }
  made.forEach((e) => e.remove());
  return out;
}

/* WCAG contrast of two #rrggbb colours. */
function contrast(a, b) {
  const lum = (h) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/* Whether two #rrggbb colours differ by at most `by` in each channel. */
function near(a, b, by = 2) {
  if (!/^#[0-9a-f]{6}$/.test(a || '') || !/^#[0-9a-f]{6}$/.test(b || '')) return false;
  return [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= by);
}

/* t: { page, call, check, shot, until, sleep, folder, root, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const claudeWas = await k.channels();
  const codexWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  const agyWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.antigravity.channels").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const edgeWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.userMessageEdge").globalValue;');
  const theme = async (which) => {
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, WORKBENCH[which]), 10000);
    await sleep(600);
  };
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const openNew = {
    claude: () => call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");'),
    codex: () => call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");'),
    antigravity: () => call('return vscode.commands.executeCommand("agentTower.chat.newAntigravityConversation");'),
    opencode: () => call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");'),
  };
  /* The page of `agent` after your message `words` and its reply. A new Codex conversation's tab is taken over
     by the thread its first message starts, whose id is not the tab's, so the page is found by what it shows. */
  const answeredPage = async (agent, words) => {
    for (const fr of page.frames()) {
      try {
        if (await fr.evaluate((x) => document.body.dataset.agent === x.name && !!document.getElementById('input')
          && [...document.querySelectorAll('#log .msg.user .bubble')].some((b) => b.textContent.includes(x.words)) && !!document.querySelector('#log .msg.reply'),
        { name: NAMES[agent], words })) return fr;
      } catch (_) { /* not ready */ }
    }
    return null;
  };
  const SHOTS = {
    'claude dark': (o) => shot('agent-colors-01-claude-dark', o),
    'claude light': (o) => shot('agent-colors-02-claude-light', o),
    'codex dark': (o) => shot('agent-colors-03-codex-dark', o),
    'codex light': (o) => shot('agent-colors-04-codex-light', o),
    'opencode dark': (o) => shot('agent-colors-05-opencode-dark', o),
    'opencode light': (o) => shot('agent-colors-06-opencode-light', o),
    'antigravity dark': (o) => shot('agent-colors-07-antigravity-dark', o),
    'antigravity light': (o) => shot('agent-colors-08-antigravity-light', o),
  };
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-colors-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  const made = [];
  const seen = {};
  try {
    await k.standIn('Stand-in agent colours', '', path.join(root, 'agent-colors-claude.jsonl'));
    await k.setting('agentTower.chat.codex.channels',
      [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    await k.setting('agentTower.chat.antigravity.channels', [{ name: 'Stand-in', program: process.execPath, args: [AGY_STAND_IN], env: { FAKE_AGY_LOG: path.join(standDir, 'agy.jsonl'), FAKE_AGY_FIRST: String((Math.floor(Date.now() / 100) % 1e8) * 1000 + 1) } }]);
    await k.setting('agentTower.chat.userMessageEdge', true);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, "agent colours: Claude Code's record marks the workspace folder as trusted", trust);
    await clear();
    for (const agent of AGENTS) {
      const known = ((await tabs()) || []).map((x) => x.id);
      await openNew[agent]();
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `agent colours: New ${NAMES[agent]} Conversation opens a page`, await tabs())) continue;
      made.push(id);
      let f = await until(() => k.pageOf(id), 30000);
      if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent).catch(() => '')) === NAMES[agent], `agent colours: the page shows a ${NAMES[agent]} conversation`, id)) continue;
      await f.fill('#input', ASKS[agent]);
      await f.press('#input', 'Enter');
      f = await until(() => answeredPage(agent, ASKS[agent]), 60000, 500);
      if (!check(!!f, `agent colours: the ${NAMES[agent]} page shows your message and a reply`)) continue;
      const front = ((await tabs()) || []).find((y) => y.active);
      if (front && !made.includes(front.id)) made.push(front.id);
      for (const which of ['dark', 'light', 'hc', 'hclight']) {
        await theme(which);
        await until(() => f.evaluate((c) => document.body.classList.contains(c), BODY[which]).catch(() => false), 15000);
        const where = `${THEMES[which]}, a ${NAMES[agent]} page`;
        /* The box's edge at rest is read with the focus outside the page; the other colours with the focus in the box.
           */
        await f.evaluate(() => { if (document.activeElement) document.activeElement.blur(); }).catch(() => {});
        await sleep(300);
        const rest = await f.evaluate(() => getComputedStyle(document.getElementById('composer')).borderTopColor).catch(() => '');
        await f.focus('#input').catch(() => {});
        await sleep(300);
        const want = { agent: NAMES[agent], mark: markOf(agent, which), bright: MARK[agent].dark, logo: LOGO[agent], fill: FILL[agent][which === 'light' || which === 'hclight' ? 'light' : 'dark'], words: WORDS[agent][which === 'light' || which === 'hclight' ? 'light' : 'dark'], rest };
        const r = await f.evaluate(readColors, want).catch((e) => ({ error: String(e) }));
        seen[`${agent} ${which}`] = r;
        if (!check(!!r && !r.error && !!r.got, `agent colours (${where}): the page's colours are read`, r)) continue;
        /* Each colour that has a wanted value must match it, with each channel off by two at most. */
        for (const [key, wanted] of Object.entries(r.want)) {
          check(r.got[key] === wanted || near(r.got[key], wanted), `agent colours (${where}): ${key} is ${wanted}`, { got: r.got[key], want: wanted });
        }
        if (r.got.primaryInk && r.got.primary) {
          const ratio = contrast(r.got.primaryInk, r.got.primary);
          check(ratio >= 4.5, `agent colours (${where}): a main button's words are at least 4.5 to 1 against its fill`, { ink: r.got.primaryInk, fill: r.got.primary, ratio: Math.round(ratio * 100) / 100 });
        }
        if (r.got.ownInk && r.got.ownFill) {
          const ratio = contrast(r.got.ownInk, r.got.ownFill);
          check(ratio >= 4.5, `agent colours (${where}): your message's words are at least 4.5 to 1 against its fill`, { ink: r.got.ownInk, fill: r.got.ownFill, ratio: Math.round(ratio * 100) / 100 });
        }
        if (which === 'dark' || which === 'light') {
          if (agent === 'codex' && r.got.waitingDot) {
            check(near(r.got.waitingDot, r.got.themeFocus) && !near(r.got.waitingDot, r.got.runningDot, 24),
              `agent colours (${where}): a call waiting for you has the theme's focus colour, not the running dot's green`, { waiting: r.got.waitingDot, focus: r.got.themeFocus, running: r.got.runningDot });
          }
          check(near(r.got.link, r.got.themeLink), `agent colours (${where}): a link keeps the theme's link colour`, { link: r.got.link, theme: r.got.themeLink });
          await page.mouse.move(5, 5);
          await clear();
          await SHOTS[`${agent} ${which}`]({ on: page, features: ['agent colours'],
            expect: `A ${NAMES[agent]} conversation in ${THEMES[which]} with one message of yours answered. Your message's box has a bar down its left edge and a faint fill in ${{ claude: 'orange', codex: 'green', antigravity: 'magenta', opencode: 'blue' }[agent]}, the words in it easy to read; the message box at the bottom has a faint thin edge in that colour, and its send button is that colour too. Nothing on the page is in another agent's colour, and nothing is cut off or overlaps.` });
        }
      }
      /* With the system's colours forced, from Dark Modern: every mark of the page drawn by a fill still shows, the rows
         and parts added for the sweep too (lib/forced-sweep.js). */
      await theme('dark');
      await until(() => f.evaluate((c) => document.body.classList.contains(c), BODY.dark).catch(() => false), 15000);
      await f.evaluate(() => { if (document.activeElement) document.activeElement.blur(); }).catch(() => {});
      await f.evaluate(FS.samples).catch(() => {});
      seen[`${agent} forced`] = await FS.sweep({ page, check }, f, `${NAMES[agent]} page, its rows and the parts added for the sweep`);
      /* With agentTower.chat.userMessageEdge off: no bar, the message's own fill alone. */
      await theme('dark');
      await k.setting('agentTower.chat.userMessageEdge', false);
      const off = await until(async () => {
        const x = await f.evaluate(() => {
          const box = [...document.querySelectorAll('#log .msg.user:not(.supervisor):not(.peer) .user-box')].pop();
          return box && document.body.dataset.off && document.body.dataset.off.split(' ').includes('userMessageEdge')
            ? { bar: getComputedStyle(box).borderLeftColor, width: getComputedStyle(box).borderLeftWidth } : null;
        }).catch(() => null);
        return x;
      }, 10000, 200);
      check(!!off && /rgba\(.*, 0\)$|transparent/.test(off.bar), `agent colours (${NAMES[agent]} page): with agentTower.chat.userMessageEdge off your message has no bar`, off);
      await k.setting('agentTower.chat.userMessageEdge', true);
    }
    /* What keeps the theme's colour is the same on the four pages. */
    for (const which of ['dark', 'light']) {
      for (const key of ['link', 'mention', 'rail', 'menuActive', 'badge', 'nAdd', 'nDel', 'modelPill', 'focusRing']) {
        const vals = AGENTS.map((a) => seen[`${a} ${which}`] && seen[`${a} ${which}`].got && seen[`${a} ${which}`].got[key]);
        if (vals.some((v) => !v)) continue;
        check(vals.every((v) => near(v, vals[0])), `agent colours (${THEMES[which]}): ${key} is the same on the four pages`, Object.fromEntries(AGENTS.map((a, i) => [a, vals[i]])));
      }
    }
  } finally {
    if (t.out) fs.writeFileSync(path.join(t.out, 'agent-colors.json'), JSON.stringify(seen, null, 1));
    for (const id of made) await closeTab(id);
    await k.putBack(claudeWas).catch(() => {});
    await k.setting('agentTower.chat.codex.channels', codexWas).catch(() => {});
    await k.setting('agentTower.chat.antigravity.channels', agyWas).catch(() => {});
    await k.setting('agentTower.chat.userMessageEdge', edgeWas).catch(() => {});
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas).catch(() => {});
    fs.rmSync(standDir, { recursive: true, force: true });
  }
}

module.exports = { run, readColors, contrast, near, MARK, LOGO, FILL };
