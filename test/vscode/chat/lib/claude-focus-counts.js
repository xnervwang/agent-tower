// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of the lines added and removed on Focus view's line for a turn's folded calls, as the Claude Code
 * panel's new look draws its folded row's counts, for test/vscode/chat/run.js on the stand-in claude program (the turn
 * of helper/stand-in-turns/claude-card-diff.js, an Edit and a Write each allowed from its card), with Focus view on
 * (agentTower.chat.focusView), in Dark Modern, Light Modern, High Contrast and High Contrast Light. The "+N" and the
 * "−N" are compared with the panel's own formulas for its green and red worked out from the theme's colours in the
 * page apart from the page's CSS (FORMULAS): a channel off by two at most, an alpha by .01; each is drawn in that
 * colour, with no fill of its own.
 *
 * The theme and the Focus view setting are put back as they were.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:claude-card-diff] Raise the version and count the items in the total.';

/* The panel's green and red from the theme's colours, $P its text colour. */
const TURN = 'calc(h + clamp(0, 152 - h, 60) * clamp(0, h - 95, 1))';
const ADD_FG = `oklch(from oklab(from var(--vscode-gitDecoration-addedResourceForeground) l calc(a * 128) calc(b * 128)) l calc(c / 128) ${TURN})`;
const DEL_FG = 'var(--vscode-gitDecoration-deletedResourceForeground)';
const HC_ERROR = 'oklch(from var(--vscode-errorForeground) calc(l + .01) max(c, .17) max(h - max(0, h - 20) * clamp(round(up, .07 - c, 1), 61 - h, 1), 17 * round(up, .07 - c, 1)) / 1)';
const FORMULAS = Object.freeze({
  dark: {
    P: 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)',
    added: `color-mix(in srgb, ${ADD_FG} 75%, $P)`,
    removed: `oklab(from color-mix(in srgb, oklch(from ${DEL_FG} l c calc(h - clamp(0, h - 22, 25) * clamp(0, 46 - h, 1))) 60%, $P) max(l, .76) a b / 1)`,
  },
  light: {
    P: 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)',
    added: `oklab(from ${ADD_FG} min(l, .48) a b / 1)`,
    removed: `color-mix(in srgb, ${DEL_FG} 85%, $P)`,
  },
  hc: {
    P: 'var(--vscode-foreground)',
    added: `oklch(from ${ADD_FG} min(l, .82) max(c, .15) h / 1)`,
    removed: `oklch(from ${HC_ERROR} clamp(.76, l, .82) max(c, .12) h / 1)`,
  },
  hcLight: {
    P: 'var(--vscode-foreground)',
    added: `color-mix(in srgb, ${ADD_FG} 75%, $P)`,
    removed: `color-mix(in srgb, ${DEL_FG} 60%, $P)`,
  },
});

/* In the page: `formulas`' green and red worked out from the theme's colours, each [r, g, b, a] (0..255, a 0..1). */
function inks(formulas) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = document.createElement('span');
  document.body.append(probe);
  const resolve = (f) => { probe.style.color = ''; probe.style.color = f.replace(/\$P/g, formulas.P); return probe.style.color ? rgba(getComputedStyle(probe).color) : null; };
  const out = { added: resolve(formulas.added), removed: resolve(formulas.removed) };
  probe.remove();
  return out;
}

/* In the page: the last Focus view line on screen, its words and its counts, each count's text, colour and the colour
   its text is filled with; null while there is no such line with counts. */
function readCounts() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const body = document.body;
  const line = [...document.querySelectorAll('#log .focus-line')].filter((l) => l.getClientRects().length > 0).pop();
  const add = line && line.querySelector('.focus-added');
  const del = line && line.querySelector('.focus-removed');
  if (!add || !del) return null;
  const part = (e) => { const c = getComputedStyle(e); return { text: e.textContent, color: rgba(c.color), fill: rgba(c.webkitTextFillColor) }; };
  const words = line.querySelector('.focus-words');
  return { on: body.classList.contains('focus-view'), words: words ? words.textContent.replace(/\s+/g, ' ').trim() : '', add: part(add), del: part(del),
    theme: body.dataset.vscodeThemeId || '',
    kind: body.classList.contains('vscode-high-contrast-light') ? 'hcLight' : body.classList.contains('vscode-high-contrast') ? 'hc' : body.classList.contains('vscode-light') ? 'light' : 'dark' };
}

/* Whether colours `a` and `b` are the same within two of a channel and .01 of alpha. */
function same(a, b) {
  if (!a || !b) return false;
  return a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 2) && Math.abs(a[3] - b[3]) <= 0.01;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const focusWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  const update = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value === null ? undefined : arg.value, vscode.ConfigurationTarget.Global); return true;',
    { key, value: value === undefined ? null : value });
  try {
    await steps(t, (id) => update('workbench.colorTheme', id));
  } finally {
    await update('agentTower.chat.focusView', focusWas).catch(() => {});
    await update('workbench.colorTheme', themeWas).catch(() => {});
  }
}

async function steps(t, setTheme) {
  const { page, call, check, shot, until, folder } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const themes = await call(`const all = vscode.extensions.all.flatMap((x) => (x.packageJSON.contributes && x.packageJSON.contributes.themes) || []);
    const pick = (ui, re) => { const x = all.find((y) => y.uiTheme === ui && re.test(y.path || "")); return x ? (x.id || x.label) : null; };
    return { dark: pick("vs-dark", /dark_modern/), light: pick("vs", /light_modern/), hc: pick("hc-black", /hc_black/), hcLight: pick("hc-light", /hc_light/) };`);
  check(!!themes && !!themes.dark && !!themes.light && !!themes.hc && !!themes.hcLight, 'VS Code has its Dark Modern, Light Modern, High Contrast and High Contrast Light themes to pick', themes);
  if (!themes || !themes.dark || !themes.light || !themes.hc || !themes.hcLight) return;

  const turn = C.turnOf('claude-card-diff');
  C.putFiles(folder, { [turn.EDIT.file]: turn.EDIT.before, [turn.WRITE.file]: turn.WRITE.before });
  const conv = await C.open(t, { channel: 'Stand-in focus counts' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const yes = (request) => C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  try {
    // FC1. A turn that edits a file and writes another, each allowed from its card, ends.
    await setTheme(themes.dark);
    await C.send(f, MESSAGE);
    for (const [label, tool] of [['Make this edit to', 'pyproject.toml?'], ['Allow write to', 'total.js?']]) {
      const c = await cardWith((x) => x.label === label && x.tool === tool);
      if (!check(!!c, `the ${label} ${tool} card asks`, await f.evaluate(C.readCards))) return;
      await yes(c.request);
    }
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(turn.DONE) ? r : null; }, 30000, 300);
    if (!check(!!ended && !ended.errors.length, 'the turn ends, and the page logs no error', ended && { errors: ended.errors })) return;

    // FC2. Focus view folds the turn's calls into one line, which counts the lines they added and removed.
    await setting('agentTower.chat.focusView', true);
    await page.mouse.move(5, 5).catch(() => {});
    const first = await until(() => f.evaluate(readCounts), 15000, 200);
    check(!!first && first.on && /^\u00a0\+[1-9][\d,]*$/.test(first.add.text) && /^\u00a0\u2212[1-9][\d,]*$/.test(first.del.text),
      'Focus view folds the turn into a line that ends with the lines its calls added and removed, "+N" and a minus sign before "N"', first);
    if (!first) return;

    // FC3. In each theme the "+N" and the "−N" in the panel's green and red, drawn in that colour.
    for (const kind of ['dark', 'light', 'hc', 'hcLight']) {
      await setTheme(themes[kind]);
      const x = await until(async () => { const r = await f.evaluate(readCounts); return r && r.kind === kind && r.theme === themes[kind] ? r : null; }, 20000, 300);
      const want = await f.evaluate(inks, FORMULAS[kind]);
      check(!!x && same(x.add.color, want.added) && same(x.add.fill, want.added),
        `in ${kind} Focus view's "+N" is in the panel's green`, x && { add: x.add, want: want.added });
      check(!!x && same(x.del.color, want.removed) && same(x.del.fill, want.removed),
        `in ${kind} its minus N is in the panel's red`, x && { del: x.del, want: want.removed });
      if (kind === 'dark') {
        await shot('focus-counts-01-dark', { features: ['claude-focus-counts'], part: C.EDITOR,
          expect: 'Dark Modern, Focus view: under the message, the turn\'s folded line saying what its calls did, ending in "+N" in a pale green and "−N", a long minus sign, in a pale red. Not: the brighter yellow-green or orange-red of the explorer\'s added and deleted files, or a short hyphen.' });
      } else if (kind === 'light') {
        await shot('focus-counts-02-light', { features: ['claude-focus-counts'], part: C.EDITOR,
          expect: 'Light Modern, the same folded line: "+N" in a dark green and "−N" in a dark red. Not: the lighter green or the bright red of the explorer\'s added and deleted files.' });
      } else if (kind === 'hc') {
        await shot('focus-counts-03-high-contrast', { features: ['claude-focus-counts'], part: C.EDITOR,
          expect: 'High Contrast, the same folded line on black: "+N" in a bright green and "−N" in a bright pink-red. Not: an orange-red minus N.' });
      }
    }
    await setTheme(themes.dark);
  } finally {
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readCounts, inks, same, FORMULAS };
