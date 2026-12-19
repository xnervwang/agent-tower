// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's states, drawn as in the Claude Code panel's new look (media/claude-map-states.css), for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js), in a dark, a light and a high
 * contrast theme:
 *   - a compaction's line under the pointer in the primary ink (--cc-primary), in the quiet ink otherwise;
 *   - the plan bar under the pointer outlined in the theme's focus colour, in every theme;
 *   - a slash command's name in a message you sent semibold, in the editor's font at 9/10 of the words' size;
 *   - in the Agent map (opened with /tasks), running work marked in the green of the tab marks, the conversation's row
 *     ringed in it while only work it started runs, and a subagent that finished in the success green
 *     (--cc-success-mark);
 *   - a wait for you in the fixed red of the tab marks, the same in every theme, on the conversation's row in the map
 *     and on the background pill's dot. For the pictures, the test sets the row's dot to the waiting one.
 * The test adds the line, the bar and the message to the page the way the page draws them (chat.js), so that their
 * styles can be read without the program running a compaction, a plan or a command; the theme and the tab are put back
 * as they were.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern'], ['hc', 'Default High Contrast']];
const GREEN = 'rgb(34, 197, 94)';
const RED = 'rgb(239, 68, 68)';

/* In the page: puts the probes in place once, as the page draws a compaction's line, the plan bar and a message that ran
   a slash command. */
function place() {
  const log = document.getElementById('log');
  const dock = document.getElementById('dock');
  if (!document.getElementById('ms-compaction')) {
    const c = document.createElement('div');
    c.id = 'ms-compaction';
    c.className = 'compaction has-summary';
    const line = document.createElement('div');
    line.className = 'compaction-line';
    const label = document.createElement('span');
    label.className = 'compaction-label';
    label.textContent = 'Compacted · manual · from 61k tokens';
    line.append(label);
    c.append(line);
    const m = document.createElement('div');
    m.id = 'ms-message';
    m.className = 'msg user';
    const b = document.createElement('div');
    b.className = 'bubble';
    const name = document.createElement('span');
    name.dataset.commandName = '';
    name.textContent = '/compact';
    b.append(name, document.createTextNode(' keep the plan'));
    m.append(b);
    log.append(m, c);
    c.scrollIntoView({ block: 'center' });
  }
  /* The plan bar's own sheet (media/plan-bar.js) outlines it in the focus colour under the pointer; the probe has that
     rule even before a plan bar was drawn, so that the page's rule over it is what is read. */
  if (!document.querySelector('style[data-agent-tower-plan-bar-style]') && !document.getElementById('ms-plan-style')) {
    const st = document.createElement('style');
    st.id = 'ms-plan-style';
    st.textContent = '[data-agent-tower-plan-bar]{border:1px solid var(--vscode-input-border, var(--vscode-widget-border, rgba(128,128,128,.35)))}'
      + '[data-agent-tower-plan-bar]:hover{border-color:var(--vscode-focusBorder, #007fd4)}';
    document.head.append(st);
  }
  if (dock && !document.getElementById('ms-plan')) {
    const bar = document.createElement('div');
    bar.id = 'ms-plan';
    bar.setAttribute('data-agent-tower-plan-bar', '');
    bar.style.height = '26px';
    bar.textContent = 'Plan';
    dock.prepend(bar);
  }
  return true;
}

/* In the page: the inks and the font the probes are drawn in, what they resolve to, and the map's marks while it is open. */
function read() {
  const ink = (v, prop = 'color') => {
    const p = document.createElement('span');
    p.style[prop] = v;
    document.body.append(p);
    const got = getComputedStyle(p)[prop];
    p.remove();
    return got;
  };
  const cs = (sel) => { const n = document.querySelector(sel); return n ? getComputedStyle(n) : null; };
  const line = cs('#ms-compaction > .compaction-line');
  const bar = cs('#ms-plan');
  const name = cs('#ms-message [data-command-name]');
  const words = cs('#ms-message .bubble');
  const dlg = document.querySelector('#background .map-dialog');
  let mark = '';
  let ring = null;
  let done = null;
  let wait = null;
  if (dlg) {
    const probe = document.createElement('span');
    probe.style.color = 'var(--map-working-mark)';
    dlg.append(probe);
    mark = getComputedStyle(probe).color;
    probe.style.color = 'var(--cc-success-mark)';
    dlg.append(probe);
    const success = getComputedStyle(probe).color;
    probe.remove();
    const host = dlg.querySelector('.map-tree') || dlg;
    const fin = document.createElement('span');
    fin.className = 'map-dot dot-idle dot-done';
    host.append(fin);
    const fs = getComputedStyle(fin);
    done = { fill: fs.backgroundColor, opacity: fs.opacity, success };
    fin.remove();
    const main = dlg.querySelector('.map-main .map-line') || dlg.querySelector('.map-main');
    if (main) {
      const dot = document.createElement('span');
      dot.className = 'map-dot dot-background';
      main.prepend(dot);
      const s = getComputedStyle(dot);
      /* The ring is an inset shadow, which is not cut to whole pixels before the scale as a border is (claude-map-states.css). */
      const inset = /^(.*?)\s+0px 0px 0px (-?[\d.]+)px inset$/.exec(s.boxShadow || '');
      ring = { color: inset ? inset[1] : s.borderTopColor, width: inset ? parseFloat(inset[2]) : parseFloat(s.borderTopWidth), scale: s.scale, size: dot.offsetWidth };
      dot.className = 'map-dot dot-waiting';
      wait = { row: getComputedStyle(dot).backgroundColor };
      dot.remove();
    }
  }
  /* The pill's dot while the conversation waits for you: data-dot is set to 'waiting' just for this reading. */
  const pill = document.getElementById('background');
  const sum = pill && pill.querySelector(':scope > summary');
  if (sum) {
    const was = pill.getAttribute('data-dot');
    pill.setAttribute('data-dot', 'waiting');
    wait = { ...(wait || {}), pill: getComputedStyle(sum, '::before').backgroundColor };
    if (was === null) pill.removeAttribute('data-dot'); else pill.setAttribute('data-dot', was);
  }
  const t = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  return {
    theme: t === 'high-contrast' ? 'hc' : t,
    line: line ? line.color : '', primary: ink('var(--cc-primary)'),
    bar: bar ? bar.borderTopColor : '', edge: ink('var(--vscode-input-border, var(--vscode-widget-border, rgba(128,128,128,.35)))'),
    focus: ink('var(--vscode-focusBorder)'),
    name: name ? { weight: name.fontWeight, size: parseFloat(name.fontSize), family: name.fontFamily } : null,
    wordsSize: words ? parseFloat(words.fontSize) : 0,
    editorFamily: ink('var(--vscode-editor-font-family, monospace)', 'fontFamily'),
    chatSize: parseFloat(ink('var(--vscode-chat-font-size, 13px)', 'fontSize')),
    open: !!dlg, mark, ring, done, wait,
  };
}

/* In the page: gives the conversation's row in the open map the waiting dot for a picture (`on`), or puts its own
   dot back. */
function showWaiting(on) {
  const dot = document.querySelector('#background .map-dialog .map-main .map-dot');
  if (!dot) return false;
  if (on) { dot.dataset.was = dot.className; dot.className = 'map-dot dot-waiting'; } else if (dot.dataset.was) { dot.className = dot.dataset.was; delete dot.dataset.was; }
  return true;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][1]);
  const c = await common.open(t, 'map-states', {});
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const now = () => c.f.evaluate(read);
  const when = (ok, ms = 20000) => until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  try {
    await c.f.evaluate(place);
    for (const [tag, name] of THEMES) {
      await theme(name);
      await pointerAway(page, c.f, until);
      const calm = await when((r) => r.theme === tag && !!r.line);
      check(!!calm && calm.line !== calm.primary || tag === 'hc', `${tag}: a compaction's line off the pointer is in its quiet ink, not the primary one`, calm || await now());
      await c.f.hover('#ms-compaction > .compaction-line');
      const lit = await when((r) => r.theme === tag && r.line === r.primary);
      check(!!lit, `${tag}: under the pointer the compaction's line takes the primary ink, ${lit ? lit.primary : '?'}`, lit || await now());
      await c.f.hover('#ms-plan');
      const bar = await when((r) => r.theme === tag && !!r.bar && r.bar === r.focus);
      check(!!bar, `${tag}: under the pointer the plan bar's border takes the theme's focus colour, as the plan bar's own sheet draws it`, bar || await now());
      const n = bar && bar.name;
      check(!!n && n.weight === '600' && Math.abs(n.size - bar.chatSize * 0.9) <= 0.5 && n.family === bar.editorFamily,
        `${tag}: a slash command's name in a message is semibold, in the editor's font at 9/10 of the words' size`, bar || await now());
      await pointerAway(page, c.f, until);
      await c.f.fill('#input', '/tasks');
      await c.f.press('#input', 'Enter');
      const map = await when((r) => r.theme === tag && r.open && !!r.ring);
      check(!!map && map.mark === GREEN, `${tag}: the Agent map marks what runs in the tab marks' green, ${GREEN}`, map || await now());
      check(!!map && map.ring.color === GREEN && Math.abs(map.ring.size * Number(map.ring.scale) - 12) <= 0.5 && Math.abs(map.ring.width * Number(map.ring.scale) - 3) <= 0.5,
        `${tag}: the conversation's row ringed while only its background work runs is a 12px ring of 3px in that green, as the Claude Code panel's`, map || await now());
      check(!!map && !!map.done && map.done.fill === map.done.success && map.done.opacity === '1',
        `${tag}: a subagent that finished is marked in the success green, ${map && map.done ? map.done.success : '?'}, not the stopped grey`, map || await now());
      check(!!map && !!map.wait && map.wait.row === RED && map.wait.pill === RED,
        `${tag}: a wait for you is the tab marks' fixed red, ${RED}, on the conversation's row in the map and on the background pill's dot`, map || await now());
      const shown = tag !== 'hc' && await c.f.evaluate(showWaiting, true).catch(() => false);
      const opts = { features: ['claude-map-states'], part: common.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme with the Agent map open near its top: the title "Agent map", a close cross and this conversation's row, its dot a small filled bright red one (the test sets it to the waiting dot for this picture). Behind the dimmed page, the message "/compact keep the plan" with "/compact" in a semibold monospace font smaller than the words after it, and a line "Compacted · manual · from 61k tokens" between two rules. The map is not empty and no error is shown.` };
      if (tag === 'dark') await shot('claude-map-states-01-dark', opts);
      else if (tag === 'light') await shot('claude-map-states-01-light', opts);
      if (shown) await c.f.evaluate(showWaiting, false).catch(() => {});
      await c.f.click('#background .map-close').catch(() => {});
      await when((r) => !r.open, 10000);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, read, place, showWaiting };
