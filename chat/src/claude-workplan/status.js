// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Show Status's lines about the work plan in Claude Code conversations, for the Claude Code engine's statusRows()
 * (src/engines/claude/index.js): for each Claude Code folder its channels use, whether Claude Code loads
 * agent-work-plan@agent-tower there, and what the plugin's hooks add to a conversation's context.
 *
 * Read from Claude Code's records and the plans folder alone, as the Codex engine reads config.toml
 * (src/engines/codex/status.js), so nothing is started. Claude Code loads a plugin of a folder marketplace from that
 * folder each time (index.js): the plugin is loaded where installed_plugins.json lists it, settings.json does not set it
 * to false, and the folder its marketplace is registered at holds it. The hooks read config.json in the plans folder at
 * each turn (plan_common.py settings), which the window writes from the token mode (chat/src/host/claude-work-plan.js);
 * a feature is on unless config.json sets it to false, the conversation brief only with the work plan, and a
 * config.json whose extensionMarkers all name folders that are gone has the hooks add none of them.
 *
 *   pluginState(config)        { registered, enabled, loaded, from, version, stagedBy, stagedId, why, others, folders }:
 *                              `stagedBy` the version of the build whose copy is in place (index.js STAGED_BY) and
 *                              `stagedId` its package's build id, '' for a note from before it
 *   pluginLine(config)         'Claude Code work plan plugin in <config>: ...', naming that build as
 *                              'staged by Agent Tower <version> (build <id>)', or without the id where the note has none
 *   tokenLine(config, opts)    'Token mode in Claude Code conversations: ...'; opts.named puts the folder in the label,
 *                              and a boolean opts.detachedEndNotices, which the engine itself acts on
 *                              (ctx.claudeSettings(), src/engines/claude/follow.js), is said after the plugin's features
 *   lines(configs, opts)       both lines for each folder, each folder once; opts.detachedEndNotices as tokenLine's
 */
const fs = require('fs');
const path = require('path');
const cw = require('./index');
const tokenMode = require('../../../src/token-mode');

/* The plugin's features as config.json names them, in the order the Codex engine's line gives them. */
const FEATURES = Object.freeze([['workPlan', 'enabled'], ['timeZone', 'tellTimeZone'], ['conversationBrief', 'brief'], ['resources', 'resources'],
  ['scheduleTools', 'scheduleTools']]);
const nameOf = (id) => (tokenMode.featureOf(id) || { name: id }).name;

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return undefined; }
}

/* The version installed_plugins.json records for `ref`, or ''. */
function recordedVersion(config, ref) {
  const r = readJson(path.join(config, 'plugins', 'installed_plugins.json'));
  const list = r && r.plugins && typeof r.plugins === 'object' ? r.plugins[ref] : null;
  const e = Array.isArray(list) ? list.find((x) => x && typeof x.version === 'string') : null;
  return e ? e.version : '';
}

function pluginState(config) {
  const registered = cw.listed(config, cw.REF);
  const enabled = registered && cw.enabledIn(config, cw.REF);
  const folders = cw.marketFolders(config, cw.MARKETPLACE);
  const from = folders.map((d) => path.join(d, cw.PLUGIN)).find((d) => fs.existsSync(path.join(d, '.claude-plugin', 'plugin.json'))) || '';
  const manifest = from ? readJson(path.join(from, '.claude-plugin', 'plugin.json')) : null;
  const version = (manifest && typeof manifest.version === 'string' && manifest.version) || recordedVersion(config, cw.REF);
  const staged = from ? readJson(path.join(path.dirname(from), cw.STAGED_BY)) : null;
  const stagedBy = staged && typeof staged.version === 'string' ? staged.version : '';
  /* The build id of the package that staged it (index.js buildOf); '' for a note from before it. */
  const stagedId = stagedBy && typeof staged.id === 'string' ? staged.id : '';
  const mark = (m) => fs.existsSync(path.join(cw.planDir(config), m));
  const why = !registered || enabled ? '' : mark(cw.UNLOADED_MARKER) ? 'token mode' : mark(cw.YIELDED_MARKER) ? 'other copy' : 'turned off';
  return { registered, enabled, loaded: enabled && !!from, from, version, stagedBy, stagedId, why, others: cw.copiesLoaded(config), folders };
}

function pluginLine(config) {
  const s = pluginState(config);
  const ref = cw.REF;
  let what;
  if (!s.registered) {
    what = s.folders.length ? `not installed: the ${cw.MARKETPLACE} marketplace is registered (${s.folders.join(', ')}), but installed_plugins.json does not list ${ref}`
      : `not installed (installed_plugins.json does not list ${ref})`;
  } else if (!s.enabled) {
    const because = s.why === 'token mode' ? 'the token mode Interface features turned it off'
      : s.why === 'other copy' ? 'Agent Tower turned it off beside another copy Claude Code loads'
        : 'turned off by Stop Loading the Work Plan Plugin in Claude Code, or in Claude Code itself';
    what = `INSTALLED BUT NOT LOADED (settings.json sets enabledPlugins."${ref}" to false: ${because})`;
  } else if (!s.loaded) {
    what = `registered, but ${s.folders.length ? `no copy of it is in ${s.folders.join(', ')}` : `Claude Code's records name no folder for the ${cw.MARKETPLACE} marketplace`}, so Claude Code does not load it`;
  } else {
    what = `loaded (${ref}${s.version ? ` ${s.version}` : ''}, from ${s.from}${s.stagedBy ? `, staged by Agent Tower ${s.stagedBy}${s.stagedId ? ` (build ${s.stagedId})` : ''}` : ''})`;
  }
  if (s.others.length) {
    const are = s.others.length === 1 ? 'is' : 'are';
    what += `; ${s.others.join(', ')}, the same plugin from another marketplace, ${are} loaded there ${s.loaded ? 'as well' : 'instead'}`;
  }
  return `Claude Code work plan plugin in ${config}: ${what}`;
}

function tokenLine(config, { named = false, detachedEndNotices } = {}) {
  const head = `Token mode in Claude Code conversations${named ? ` in ${config}` : ''}`;
  const all = FEATURES.map(([id]) => nameOf(id)).join(', ');
  const notices = typeof detachedEndNotices === 'boolean' ? `${nameOf('detachedEndNotices')} ${detachedEndNotices ? 'on' : 'off'}` : '';
  const s = pluginState(config);
  if (!s.loaded) return `${head}: Agent Tower's work plan plugin is not loaded there, so none of ${all} come from it${notices ? `; ${notices}` : ''}`;
  const file = path.join(cw.planDir(config), 'config.json');
  const given = readJson(file);
  const values = given && typeof given === 'object' ? given : {};
  const markers = Array.isArray(values.extensionMarkers) ? values.extensionMarkers.filter((m) => typeof m === 'string' && path.isAbsolute(m)) : [];
  if (markers.length && !markers.some((m) => fs.existsSync(m))) {
    return `${head}: their work plan plugin is Agent Tower's, but ${file} names only editors' folders that are gone, so its hooks add none of ${all}${notices ? `; ${notices}` : ''}`;
  }
  const on = (key) => values[key] !== false;
  const said = [...FEATURES.map(([id, key]) => `${nameOf(id)} ${on(key) && (key !== 'brief' || on('enabled')) ? 'on' : 'off'}`), ...(notices ? [notices] : [])].join(', ');
  return `${head}: their work plan plugin is Agent Tower's; ${said}${given ? '' : ` (no ${file} yet: the hooks' defaults)`}`;
}

function lines(configs, { detachedEndNotices } = {}) {
  const seen = [...new Set((Array.isArray(configs) ? configs : []).filter((c) => typeof c === 'string' && c).map((c) => path.resolve(c)))];
  const out = [];
  for (const c of seen) out.push(pluginLine(c), tokenLine(c, { named: seen.length > 1, detachedEndNotices }));
  return out;
}

module.exports = { pluginState, pluginLine, tokenLine, lines, FEATURES };
