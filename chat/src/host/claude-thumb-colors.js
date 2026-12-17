// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours the user's settings give a scroll bar's thumb, as the Claude Code panel's new look reads them for its
 * page (media/claude-thumb-colors.js puts them on a Claude Code or OpenCode page): workbench.colorCustomizations'
 * scrollbarSlider.background, scrollbarSlider.hoverBackground and scrollbarSlider.activeBackground in the user's
 * settings, those for every theme first, then those under each key that names the theme ("[Name]", or several, any
 * with "*" at an end; claude-code-colors.js namesTheme), the later over the earlier. A value that is not a colour (#rgb
 * to #rrggbbaa) is passed over, and "default" drops the colour given before it. A thumb the settings give no colour is
 * drawn in the new look's own.
 */
const { namesTheme } = require('./claude-code-colors');

const NAMES = Object.freeze(['background', 'hoverBackground', 'activeBackground']);
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/* The thumb colours ({ background, hoverBackground, activeBackground }, each only when given) that the user's
   workbench.colorCustomizations in `workbenchConfig` (the "workbench" configuration) give theme `themeId`. */
function thumbColors(themeId, workbenchConfig) {
  let all = {};
  try {
    const seen = workbenchConfig && typeof workbenchConfig.inspect === 'function' ? workbenchConfig.inspect('colorCustomizations') : null;
    all = seen && isObj(seen.globalValue) ? seen.globalValue : {};
  } catch (_) { all = {}; }
  const id = typeof themeId === 'string' ? themeId : '';
  const parts = [all, ...Object.keys(all).filter((k) => namesTheme(k, id)).map((k) => (isObj(all[k]) ? all[k] : {}))];
  const out = {};
  for (const p of parts) {
    for (const name of NAMES) {
      const v = p[`scrollbarSlider.${name}`];
      if (typeof v === 'string' && HEX.test(v)) out[name] = v;
      else if (v === 'default') delete out[name];
    }
  }
  return out;
}

/*
 * Answers a page's 'thumbColors' message `msg` ({ themeId, ask }) by `post`ing { type: 'thumbColors', ask, colors }, with
 * `vscode`'s configuration; a page that names no theme gets those of the theme workbench.colorTheme names.
 */
function answer(vscode, msg, post) {
  const ask = Number.isInteger(msg && msg.ask) ? msg.ask : 0;
  let colors = {};
  try {
    const workbench = vscode.workspace.getConfiguration('workbench');
    let themeId = msg && typeof msg.themeId === 'string' ? msg.themeId : '';
    if (!themeId) themeId = String(workbench.get('colorTheme') || '');
    colors = thumbColors(themeId, workbench);
  } catch (_) { colors = {}; }
  post({ type: 'thumbColors', ask, colors });
}

module.exports = { thumbColors, answer, NAMES };
