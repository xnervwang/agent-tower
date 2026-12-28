// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each agent's colours as media/palette.css writes them, for the checks that a page is drawn in them: a check takes the
 * colour it expects from here rather than writing it out, so that a colour is written in palette.css alone.
 *
 *   PALETTE              { 'claude-code': { icon, deep, orange, clay }, codex: { icon, deep }, opencode: { icon, mid,
 *                        deep }, antigravity: { icon, mid, deep } }: each named colour of palette.css's root
 *                        (--palette-<agent>-<name>), as '#rrggbb'
 *   colour(agent, name)  one of them; `agent` a key of PALETTE or a page's data-agent ('Claude Code', 'Codex',
 *                        'OpenCode', 'Antigravity')
 *   page(agent, theme)   a page's own colours on its body, as palette.css cascades them for a page of `agent` in
 *                        `theme` ('dark', 'light', 'hc', 'hc-light'): { mark, logo, fill, mainFill, mainText, mainHover },
 *                        each with its var()s written out, undefined where the page has none
 *   resolve(value)       `value` with each var(--palette-...) in it written out as its colour
 *   rgb(c) / rgbText(c)  colour '#rrggbb' as [r, g, b], and as getComputedStyle writes it, 'rgb(r, g, b)'
 *   FILE / CSS           palette.css's path and text
 */
const fs = require('fs');
const path = require('path');
const { rulesOf, el, cascade } = require('./css-cascade');

const FILE = path.join(__dirname, '..', '..', 'media', 'palette.css');
const CSS = fs.readFileSync(FILE, 'utf8');
const RULES = rulesOf(CSS, 'palette.css');
const AGENTS = Object.freeze({ 'claude-code': 'Claude Code', codex: 'Codex', opencode: 'OpenCode', antigravity: 'Antigravity' });
const LOOKS = Object.freeze({ 'Claude Code': 'panel', Codex: 'codex', OpenCode: 'panel', Antigravity: 'panel' });
const THEMES = Object.freeze({ dark: ['vscode-dark'], light: ['vscode-light'], hc: ['vscode-high-contrast'], 'hc-light': ['vscode-high-contrast', 'vscode-high-contrast-light'] });

const PALETTE = (() => {
  const out = {};
  for (const r of RULES.filter((x) => x.selector === ':root')) {
    for (const d of r.decl) {
      const m = /^--palette-(claude-code|codex|opencode|antigravity)-([a-z]+)$/.exec(d.name);
      if (!m) continue;
      if (!/^#[0-9a-f]{6}$/.test(d.value)) throw new Error(`palette.css: ${d.name} is ${d.value}, not a #rrggbb colour`);
      (out[m[1]] = out[m[1]] || {})[m[2]] = d.value;
    }
  }
  for (const a of Object.keys(AGENTS)) if (!out[a] || !out[a].icon || !out[a].deep) throw new Error(`palette.css has no icon and deep colour for ${a}`);
  return Object.freeze(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Object.freeze(v)])));
})();

const keyOf = (agent) => (PALETTE[agent] ? agent : Object.keys(AGENTS).find((k) => AGENTS[k] === agent));
function colour(agent, name) {
  const k = keyOf(agent);
  const c = k && PALETTE[k][name];
  if (!c) throw new Error(`palette.css has no ${name} colour for ${agent}`);
  return c;
}

const resolve = (value) => String(value).replace(/var\(--palette-(claude-code|codex|opencode|antigravity)-([a-z]+)\)/g, (_, a, n) => colour(a, n));

const pages = new Map();
function page(agent, theme) {
  const name = AGENTS[keyOf(agent)] || agent;
  if (!THEMES[theme]) throw new Error(`no theme ${theme}`);
  const key = `${name}|${theme}`;
  if (pages.has(key)) return pages.get(key);
  const body = el('body', { classes: THEMES[theme], attrs: { 'data-agent': name, 'data-look': LOOKS[name] || 'panel' } });
  el('html', {}, [body]);
  const { computed } = cascade(RULES);
  const read = (p) => computed(body, p);
  const out = Object.freeze({ mark: read('--at-page-mark'), logo: read('--at-page-logo'), fill: read('--at-page-fill'),
    mainFill: read('--at-main-button-fill'), mainText: read('--at-main-button-text'), mainHover: read('--at-main-button-hover') });
  pages.set(key, out);
  return out;
}

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const rgbText = (c) => `rgb(${rgb(c).join(', ')})`;

module.exports = { FILE, CSS, PALETTE, AGENTS, THEMES, colour, page, resolve, rgb, rgbText };
