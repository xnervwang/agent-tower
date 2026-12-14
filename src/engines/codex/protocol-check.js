// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which Codex build the engine's knowledge of the app-server's protocol was checked against, and whether the Codex of
 * each channel is that build. The lists of src/engines/codex/protocol-known.js were taken from one build, and
 * test/codex-against-latest.js checks a newer one against them; CHECKED_BUILD is the build of its fixture
 * (test/codex-protocol.json), and a check of this repository fails while the two differ.
 *
 * Codex ships most weeks, and an app-server of another build may have renamed a method, dropped a field or added a state
 * the engine does not read; nothing tells the engine so, and the change shows only as a request that fails or a thing
 * not drawn. Nothing here turns anything off for that: another build is said once in the log for
 * each version an app-server of this window reports in its initialize answer (its userAgent, `<client>/<version> ...`),
 * and Show Status says where each running channel stands.
 *
 * Engine method:
 *   protocolCheck()   { checked, channels: [{ channel, version, checked }] }: CHECKED_BUILD, and for each app-server of
 *                     this window that has started, the version it reports ('' when it reports none) and whether that is
 *                     the checked build.
 */

const CHECKED_BUILD = '0.177.4';
/* The version in an initialize answer's userAgent. */
const VERSION = /^[^/\s]+\/(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)/;

/* The Codex version an initialize answer `info` reports, or ''. */
const versionOf = (info) => {
  const m = VERSION.exec(String((info && info.userAgent) || ''));
  return m ? m[1] : '';
};

/* The log's line for an app-server of `version`, '' for the checked build or none. */
function noticeLine(version, checked = CHECKED_BUILD) {
  if (!version || version === checked) return '';
  return `Codex ${version} is not the build this engine's protocol was checked against (${checked}). Nothing is turned off for that: `
    + 'a method or field that build changed fails or is left out where it is used, and Show Status says where each channel stands.';
}

/* Show Status's line for `channels` ([{ channel, version, checked }]). */
function statusLine(channels, checked = CHECKED_BUILD) {
  if (!channels.length) return `Codex protocol: checked against Codex ${checked}; no app-server runs in this window yet`;
  const each = channels.map((c) => (c.checked ? `${c.channel} runs it` : c.version ? `${c.channel} runs ${c.version}, NOT the checked build`
    : `${c.channel} did not say its version`));
  return `Codex protocol: checked against Codex ${checked}; ${each.join('; ')}`;
}

function create(api) {
  const said = new Set();
  const channels = () => (typeof api.ownServers === 'function' ? api.ownServers() : []).map((o) => {
    const version = versionOf(o.info);
    return { channel: String(o.name || ''), version, checked: version === CHECKED_BUILD };
  });
  /* Says once for each version of another build that an app-server of this window reports. */
  const look = () => {
    for (const c of channels()) {
      if (!c.version || c.checked || said.has(c.version)) continue;
      said.add(c.version);
      api.log(noticeLine(c.version));
    }
  };
  return {
    engine: {
      protocolCheck() { look(); return { checked: CHECKED_BUILD, channels: channels() }; },
    },
    conversation() { look(); return {}; },
    status() { look(); return statusLine(channels()); },
  };
}

module.exports = { create, versionOf, noticeLine, statusLine, CHECKED_BUILD };
