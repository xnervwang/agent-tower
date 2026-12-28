// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What looks like a credential in text a scheduled run shows or sends on: the first paragraph of a reply
 * (scheduler.js summaryOf) and the output of a command (command-output.js). Each match becomes [redacted]: access keys,
 * keys with the common prefixes, GitHub and Slack tokens, JSON web tokens, a bearer header, `name = value` where the
 * name says token, password, secret or key, a private key's whole block, and a long run of letters and digits mixed as
 * a key or a token is (a long word or a path is left). It is a net, not a guarantee: what it does not know the shape of
 * goes through. The windows and the host both use this file. No editor API here.
 */

const SECRETS = Object.freeze([
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /\bbearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi,
  /\b(?:token|password|passwd|secret|api[_-]?key|access[_-]?key)\s*[:=]\s*\S+/gi,
]);
const OPAQUE = /[A-Za-z0-9+_=-]{32,}/g;
const mixed = (m) => (m.match(/\d/g) || []).length >= 4 && (m.match(/[A-Za-z]/g) || []).length >= 4;

/* `text` with what looks like a credential replaced by [redacted]. */
function redact(text) {
  let s = String(text == null ? '' : text);
  for (const re of SECRETS) s = s.replace(re, '[redacted]');
  return s.replace(OPAQUE, (m) => (mixed(m) ? '[redacted]' : m));
}

module.exports = { redact, SECRETS };
