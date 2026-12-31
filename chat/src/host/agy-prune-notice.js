// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The warning that the agy running Antigravity conversations is older than 1.5.20, as Antigravity's changelog tells of
 * two faults it had:
 *   - before 1.5.15 (CLI 1.5.15), each time it started it deleted the saved conversations beyond its 500 most recent,
 *     whatever Agent Tower pinned or archived; from 1.5.15 it keeps them all;
 *   - before 1.5.20 (CLI 1.5.20), `agy acp` listed the conversations other apps saved, such as the Antigravity desktop
 *     app's, and took them in session/load, only for the next prompt to fail with "trajectory not found"; from 1.5.20 it
 *     leaves them out. Agent Tower shows what agy lists, so those rows were there and could not go on.
 * A version before 1.5.15 is told of the first, one from 1.5.15 to 1.5.19 of the second, and both are asked to update to
 * 1.5.20 or later. The window says so once for each such version, in a warning notification with How to Update, which
 * opens the section of Set up Antigravity on updating agy. Nothing waits for the notification. The versions told about
 * are kept in the extension's global state, which every window shares: another window does not tell about the same
 * version again, and another version still too old is told about once more. A version that cannot be read is not told
 * about.
 *
 * Only agy's version counts. The Antigravity desktop app pruned its own conversations before 2.35.0, which it keeps in
 * ~/.gemini/antigravity/, apart from agy's ~/.gemini/antigravity-cli/ (Antigravity's CLI documentation, Shared data and
 * customizations); Agent Tower lists only agy's.
 *
 *   check(version)   version: what agy printed, its text or { text }. 'unknown' when it holds no x.y.z, 'current' at
 *                    1.5.20 or later, 'told' when that version was told about before, else 'shown' once the
 *                    notification is asked for
 *   watch(conv)      for an Antigravity conversation of this window: check() of its programVersion() now and at the
 *                    start of each of its turns, as the agy running it may have been started again from another
 *                    program. Returns the function that stops it
 *
 * deps: vscode; memo, the extension's global state (get(key, fallback), update(key, value)); log(line).
 */
const noticeTime = require('../../../src/notice-time');
const { parseVersion } = require('../antigravity/program');

/* The first version of agy that keeps every saved conversation, and the first that lists only its own: the one to update
   to. */
const KEEPS_ALL = Object.freeze({ major: 1, minor: 5, patch: 15, text: '1.5.15' });
const FIXED = Object.freeze({ major: 1, minor: 5, patch: 20, text: '1.5.20' });
const KEY = 'agentTower.chat.antigravityPruneNoticeVersions';
/* How many versions told about are kept. */
const KEEP = 20;
const BUTTON = 'How to Update';
const DOC = 'https://github.com/xnervwang/agent-tower/blob/main/docs/antigravity-setup.md#update-antigravity-cli';

/* What is said of agy `version` ({ major, minor, patch, text }), which comes before FIXED. */
function textOf(version) {
  const update = `Update agy to ${FIXED.text} or later.`;
  if (older(version, KEEPS_ALL)) {
    return `Antigravity CLI (agy) ${version.text} deletes all but your 500 most recent saved conversations each time it starts, `
      + `including conversations pinned or archived in Agent Tower. ${update}`;
  }
  return `Antigravity CLI (agy) ${version.text} lists the Antigravity app's conversations along with its own, and they appear in `
    + `Agent Tower but fail with "trajectory not found" when you send a message. ${update}`;
}

/* Whether version `v` ({ major, minor, patch }) comes before `than`. */
function older(v, than = FIXED) {
  if (v.major !== than.major) return v.major < than.major;
  if (v.minor !== than.minor) return v.minor < than.minor;
  return v.patch < than.patch;
}

function createAgyPruneNotice({ vscode, memo = null, log = () => {} } = {}) {
  /* The versions this window told about, while the global state may not have them yet. */
  const told = new Set();
  const kept = () => {
    let v = [];
    try { v = memo && typeof memo.get === 'function' ? memo.get(KEY, []) : []; } catch (_) { v = []; }
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  };
  const say = (e) => String((e && e.message) || e || 'unknown');

  function check(version) {
    const v = parseVersion(version && typeof version === 'object' ? version.text : version);
    if (!v) return 'unknown';
    if (!older(v)) return 'current';
    const before = kept();
    if (told.has(v.text) || before.includes(v.text)) return 'told';
    told.add(v.text);
    try {
      if (memo && typeof memo.update === 'function') {
        Promise.resolve(memo.update(KEY, [...before, v.text].slice(-KEEP))).catch((e) => log(`keeping agy ${v.text} as told about failed: ${say(e)}`));
      }
    } catch (e) { log(`keeping agy ${v.text} as told about failed: ${say(e)}`); }
    const text = textOf(v);
    log(text);
    if (!vscode || !vscode.window || typeof vscode.window.showWarningMessage !== 'function') return 'shown';
    let shown;
    try { shown = noticeTime.warning(vscode, text, BUTTON); } catch (e) { log(`the notice about agy ${v.text} could not be shown: ${say(e)}`); return 'shown'; }
    Promise.resolve(shown).then((pick) => {
      if (pick !== BUTTON || !vscode.env || typeof vscode.env.openExternal !== 'function') return undefined;
      return vscode.env.openExternal(vscode.Uri.parse(DOC));
    }).catch((e) => log(`the notice about agy ${v.text}: ${say(e)}`));
    return 'shown';
  }

  function watch(conv) {
    if (!conv || conv.engine !== 'antigravity' || typeof conv.programVersion !== 'function') return () => {};
    const look = () => {
      let v = '';
      try { v = conv.programVersion(); } catch (_) { v = ''; }
      return check(v);
    };
    look();
    if (typeof conv.on !== 'function') return () => {};
    let off = null;
    try { off = conv.on((ev) => { if (ev && ev.type === 'turnStart') look(); }); } catch (_) { off = null; }
    if (typeof off === 'function') return off;
    return off && typeof off.dispose === 'function' ? () => off.dispose() : () => {};
  }

  return { check, watch };
}

module.exports = { createAgyPruneNotice, older, textOf, KEEPS_ALL, FIXED, KEY, KEEP, BUTTON, DOC };
