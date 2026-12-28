// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether Agent Tower's attention colour reads on the status bar of the theme in use (src/views.js, the Conversations
 * entry while a conversation needs the user). The colour is the theme's chart blue by default (package.json
 * contributes.colors), which does not read on a blue status bar, such as that of Dark+, Light+ and the other themes
 * that keep VS Code's own blue bar, nor on Dark Modern's bar while a program is debugged. An extension is given no
 * colour of the theme, so the bar's colour is read from the theme's own file and the workbench's colour
 * customizations, as VS Code works it out:
 *
 *   colours(vscode, readFile)   the colours of the theme in use: its file's `colors`, those of the files it includes
 *                               under them, then workbench.colorCustomizations over all (those for every theme, then
 *                               those for this theme by its name); null when the theme or its file cannot be found
 *   barOf(c, kind, state)       the bar's background in `state` ({ debugging, noFolder }), VS Code's own where the
 *                               theme gives none
 *   reads(vscode, readFile)     false when the chart blue, the attention colour's default, is less than 3 to 1 against
 *                               the bar's background, so the entry should keep the bar's own text colour; true
 *                               otherwise, and whenever the theme cannot be read, it is a high contrast theme (whose
 *                               default is the bar's own text colour already) or the user has given the attention colour
 *                               a value of their own
 *   reader(vscode, readFile)    reads() for a caller that asks often: the theme's colours are read again only once the
 *                               theme, the customizations or the extensions change
 *
 * `kind` is vscode.ColorThemeKind's number: 1 light, 2 dark, 3 high contrast, 4 high contrast light.
 */
const path = require('path');

const ATTENTION = 'agentTower.statusBar.attentionForeground';
/* VS Code's own colours where a theme gives none (src/vs/workbench/common/theme.ts, src/vs/platform/theme/common/
   colors/chartsColors.ts and editorColors.ts), for a dark and a light theme. The chart blue is the editor's info colour
   unless the theme gives it. */
const DEFAULTS = {
  dark: { 'statusBar.background': '#007ACC', 'statusBar.debuggingBackground': '#CC6633', 'statusBar.noFolderBackground': '#68217A', 'editorInfo.foreground': '#59A4F9' },
  light: { 'statusBar.background': '#007ACC', 'statusBar.debuggingBackground': '#CC6633', 'statusBar.noFolderBackground': '#68217A', 'editorInfo.foreground': '#0063D3' },
};
/* Below this the words are hard to read on the bar: the chart blue on VS Code's own blue bar is about 1.5 to 1, on Dark
   Modern's and Light Modern's grey bars 5 to 1 and more. */
const LEAST = 3;

/* JSON with comments and trailing commas, as theme files are written. */
function parseLoose(text) {
  let out = '', i = 0;
  const t = String(text || '');
  while (i < t.length) {
    const c = t[i], n = t[i + 1];
    if (c === '"') {
      let j = i + 1;
      while (j < t.length && t[j] !== '"') j += t[j] === '\\' ? 2 : 1;
      out += t.slice(i, j + 1);
      i = j + 1;
    } else if (c === '/' && n === '/') {
      while (i < t.length && t[i] !== '\n') i++;
    } else if (c === '/' && n === '*') {
      const j = t.indexOf('*/', i + 2);
      i = j < 0 ? t.length : j + 2;
    } else {
      out += c;
      i++;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

/* The names VS Code has given its default themes before, which it still takes in workbench.colorTheme for the themes'
   ids now. */
const MOVED = { 'Default Dark Modern': 'Dark Modern', 'Default Light Modern': 'Light Modern', 'Default Dark+': 'Dark+', 'Default Light+': 'Light+' };

/* The theme in use by its id or label: the one workbench.colorTheme names, or with the window following the system's
   scheme the preferred one of the active theme's kind. */
function themeName(vscode, kind) {
  const wb = vscode.workspace.getConfiguration('workbench');
  const win = vscode.workspace.getConfiguration('window');
  if (win.get('autoDetectHighContrast') !== false && (kind === 3 || kind === 4)) {
    const hc = wb.get(kind === 3 ? 'preferredHighContrastColorTheme' : 'preferredHighContrastLightColorTheme');
    if (hc) return hc;
  }
  if (win.get('autoDetectColorScheme') === true) {
    const pref = wb.get(kind === 1 ? 'preferredLightColorTheme' : 'preferredDarkColorTheme');
    if (pref) return pref;
  }
  return wb.get('colorTheme');
}

/* Whether a customization's key ("[Theme A][Theme B]", each of which may hold * for any letters) names the theme. */
function namesTheme(key, names) {
  const parts = String(key).match(/\[[^\]]*\]/g) || [];
  return parts.some((p) => {
    const re = new RegExp('^' + p.slice(1, -1).split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i');
    return names.some((n) => n && re.test(n));
  });
}

/* What the theme's colours are read from: the theme's name, the customizations and the extensions there are. */
function keyOf(vscode) {
  const kind = vscode.window.activeColorTheme && vscode.window.activeColorTheme.kind;
  const custom = vscode.workspace.getConfiguration('workbench').get('colorCustomizations') || {};
  return JSON.stringify([kind, themeName(vscode, kind), custom, (vscode.extensions.all || []).length]);
}

function colours(vscode, readFile) {
  const kind = vscode.window.activeColorTheme && vscode.window.activeColorTheme.kind;
  const name = themeName(vscode, kind);
  if (!name) return null;
  const named = [name, MOVED[name]].filter(Boolean);
  let found = null;
  for (const e of vscode.extensions.all || []) {
    const themes = (e.packageJSON && e.packageJSON.contributes && e.packageJSON.contributes.themes) || [];
    const t = themes.find((x) => x && (named.includes(x.id) || named.includes(x.label)));
    if (t && t.path) { found = { file: path.join(e.extensionPath, t.path), names: [...named, t.id, t.label] }; break; }
  }
  if (!found) return null;
  const chain = [];
  for (let file = found.file, n = 0; file && n < 8; n++) {
    let json;
    try { json = parseLoose(readFile(file)); } catch (_) { return null; }
    chain.unshift(json && typeof json.colors === 'object' && json.colors ? json.colors : {});
    file = json && typeof json.include === 'string' ? path.join(path.dirname(file), json.include) : null;
  }
  const out = Object.assign({}, ...chain);
  const custom = vscode.workspace.getConfiguration('workbench').get('colorCustomizations') || {};
  for (const [k, v] of Object.entries(custom)) if (!k.startsWith('[') && typeof v === 'string') out[k] = v;
  for (const [k, v] of Object.entries(custom)) if (k.startsWith('[') && v && typeof v === 'object' && namesTheme(k, found.names)) Object.assign(out, v);
  return out;
}

function barOf(c, kind, state = {}) {
  const d = DEFAULTS[kind === 1 || kind === 4 ? 'light' : 'dark'];
  const of = (k) => (c && typeof c[k] === 'string' && c[k]) || d[k];
  if (state.debugging) return of('statusBar.debuggingBackground');
  if (state.noFolder) return of('statusBar.noFolderBackground');
  return of('statusBar.background');
}

/* A #rgb, #rgba, #rrggbb or #rrggbbaa colour as [r, g, b] out of 255, or null. */
function rgb(hex) {
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const h = m[1].length <= 4 ? m[1].split('').map((x) => x + x).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
/* WCAG contrast of two colours, or null when either is not a hex colour. */
function contrast(a, b) {
  const x = rgb(a), y = rgb(b);
  if (!x || !y) return null;
  const lum = (c) => c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [p, q] = [lum(x), lum(y)].sort((m, n) => n - m);
  return (p + 0.05) / (q + 0.05);
}

/* Whether the bar has its debugging colour: a debug session runs that debugs, and the setting leaves the colour on. */
function debugging(vscode) {
  if (vscode.workspace.getConfiguration('debug').get('enableStatusBarColor') === false) return false;
  const s = vscode.debug && vscode.debug.activeDebugSession;
  return !!s && !(s.configuration && s.configuration.noDebug);
}

function reads(vscode, readFile, known) {
  try {
    const kind = vscode.window.activeColorTheme && vscode.window.activeColorTheme.kind;
    if (kind !== 1 && kind !== 2) return true;
    const c = known ? known() : colours(vscode, readFile);
    if (!c) return true;
    if (typeof c[ATTENTION] === 'string') return true;
    const ink = c['charts.blue'] || c['editorInfo.foreground'] || DEFAULTS[kind === 1 ? 'light' : 'dark']['editorInfo.foreground'];
    const folders = vscode.workspace.workspaceFolders;
    const r = contrast(ink, barOf(c, kind, { debugging: debugging(vscode), noFolder: !folders || !folders.length }));
    return r === null || r >= LEAST;
  } catch (_) {
    return true;
  }
}

function reader(vscode, readFile) {
  let key = null, kept = null;
  const known = () => {
    const k = keyOf(vscode);
    if (k !== key) { key = k; kept = colours(vscode, readFile); }
    return kept;
  };
  return () => reads(vscode, readFile, known);
}

module.exports = { parseLoose, namesTheme, colours, barOf, contrast, reads, reader, LEAST, DEFAULTS, ATTENTION };
