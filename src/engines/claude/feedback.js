// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's own "Report a problem" (its panel's item of that name, and /feedback and /bug): the user's words with
 * the conversation, which the program either sends to Anthropic or, where it may not send one (a third-party provider
 * such as Bedrock or Vertex, a gateway, no Anthropic sign-in), writes on this machine as one zip with known API keys and
 * tokens removed, for the user to pass on.
 *
 * The program says which in its answer to initialize, `feedback_mode` { kind }: 'post' sends the report, 'bundle'
 * writes it under <config home>/feedback-bundles and answers with the zip's path, 'share' is an internal build's upload,
 * and 'disabled' refuses it for a cause that lasts the session (an environment variable, the nonessential traffic
 * setting). An organization that does not accept feedback is learned later: each turn's system/init message says it as
 * `product_feedback_disabled`. A program that does not say `feedback_mode` (one older than it) is not offered the
 * report, since nothing tells whether a report would be sent or saved.
 *
 * attach(c, { ask, ready, configHome }) adds to conversation `c`:
 *
 *   feedback()             a field: null until the program has answered initialize, then { offered, turnedOff?,
 *                          productDisabled?, offNotice?, savesLocally, title, placeholder, hint, button,
 *                          learnMoreUrl? }: `offered` false while the program would refuse a report, or does not say
 *                          what it does with one; `turnedOff` true where the program or the organization said it
 *                          refuses them, `productDisabled` true where a turn's system/init said so, on which Claude
 *                          Code's panel takes Report a problem out of its menu; while a report is not offered,
 *                          offNotice is the panel's words for that, which it says when Report a problem or /feedback
 *                          is picked; the words are those of Claude Code's dialog for the mode in use, and learnMoreUrl
 *                          (the data usage article, for a report that is sent) is absent for one saved here
 *   submitFeedback(text)   Promise of { feedbackId, notice, bundlePath? } once the program took the report, bundlePath
 *                          when it was saved on this machine rather than sent, `notice` the panel's words for it; or
 *                          { error } in the panel's words. The program is started first when it does not run
 *   feedbackFolder(file)   Promise of { folder, file }, the folder a page shows for a saved report, when `file` is a
 *                          report in <config home>/feedback-bundles; or { error } in the panel's words
 *
 * and note(c, msg) reads each message of the program for system/init's product_feedback_disabled.
 */
const fs = require('fs');
const path = require('path');

/* How long a report may take: one that is sent uploads the conversation's transcript. */
const SUBMIT_MS = 120000;
const BUNDLES = 'feedback-bundles';
const KINDS = Object.freeze(['post', 'bundle', 'share', 'disabled']);
const CALLS = Object.freeze(['submitFeedback', 'feedbackFolder']);
const FIELDS = Object.freeze(['feedback']);
/* The words of Claude Code's dialog. */
const WORDS = Object.freeze({
  title: 'Feedback',
  placeholder: 'Describe a problem or an idea (optional)',
  savedHint: 'Nothing is sent. Your feedback, environment info, and the current session transcript are saved on this computer as one file, '
    + 'with known API keys and tokens removed. Send that file to your Anthropic account representative or attach it to your support request.',
  sentHint: 'Submitting this report will send the entire current conversation to Anthropic for future improvements to our products and models.',
  saveButton: 'Save report',
  sendButton: 'Send feedback',
  /* What the panel says when /feedback or /bug is picked while reports are turned off. */
  turnedOff: "Feedback is turned off by your organization's policy or this environment's settings.",
});
const DATA_USE_TEAM = 'https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training';
const DATA_USE_PERSONAL = 'https://privacy.claude.com/en/articles/10023580-is-my-data-used-for-model-training';
const DATA_USE_DOCS = 'https://code.claude.com/docs/en/data-usage';
/* The panel's words for a failure_reason of submit_feedback; `dir` the folder a bundle is written to. */
const FAILURES = Object.freeze({
  zdr_org: () => 'feedback collection is not available for organizations with custom data retention policies',
  auth_error: () => 'not signed in',
  auth_refused: () => 'the server did not accept the credentials this session uses',
  scope_refused: () => 'the sign-in this session uses is not allowed to send feedback',
  login_changed: () => 'the sign-in switched to a different account or organization while sending. Check which account is signed in, then try again',
  org_refused: () => 'your organization does not accept feedback',
  http_error: (status) => (status ? `server returned ${status}` : 'server error'),
  timeout: () => 'request timed out',
  payload_too_large_timeout: () => 'request timed out',
  network_error: () => "couldn't reach the service",
  payload_too_large_precheck: () => 'session transcript is too large to upload',
  payload_too_large_413: () => 'session transcript is too large to upload',
  payload_too_large_range_error: () => 'session transcript is too large to upload',
  bundle_write_failed: (status, dir) => `nothing was written under ${dir}`,
});

const text = (v) => (typeof v === 'string' ? v : '');
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/* The mode of `info`, the program's answer to initialize: one of KINDS, or '' when it does not say one this file knows. */
function modeOf(info) {
  const m = plain(info) && plain(info.feedback_mode) ? info.feedback_mode.kind : '';
  return KINDS.includes(m) ? m : '';
}

/* The data usage article Claude Code's dialog links for a report that is sent, by the account `info` names. */
function learnMoreOf(info) {
  const a = plain(info) && plain(info.account) ? info.account : {};
  const sub = text(a.subscriptionType);
  if (sub) return sub === 'team' || sub === 'enterprise' ? DATA_USE_TEAM : DATA_USE_PERSONAL;
  const provider = text(a.apiProvider);
  if ((provider && provider !== 'firstParty') || (text(a.apiKeySource) && a.apiKeySource !== 'none')) return DATA_USE_TEAM;
  return DATA_USE_DOCS;
}

/* The feedback() field for the program's answer to initialize `info` and the latest product_feedback_disabled. */
function feedbackOf(info, productDisabled = false) {
  if (!plain(info)) return null;
  const mode = modeOf(info);
  const savesLocally = mode === 'bundle';
  /* Turned off: the program refuses reports for the session, or the organization does. */
  const off = mode === 'disabled' || productDisabled === true;
  const offered = (mode === 'post' || mode === 'bundle' || mode === 'share') && !off;
  const out = {
    offered,
    ...(off ? { turnedOff: true } : {}),
    ...(productDisabled === true ? { productDisabled: true } : {}),
    ...(offered ? {} : { offNotice: WORDS.turnedOff }),
    savesLocally,
    title: WORDS.title,
    placeholder: WORDS.placeholder,
    hint: savesLocally ? WORDS.savedHint : WORDS.sentHint,
    button: savesLocally ? WORDS.saveButton : WORDS.sendButton,
  };
  if (!savesLocally) out.learnMoreUrl = learnMoreOf(info);
  return out;
}

/* The fields of the submit_feedback request for the user's words `description`, as Claude Code's panel sends them. */
function requestOf(description, savesLocally) {
  return { description: text(description).trim(), surface: 'ide', save_locally: savesLocally === true };
}

/* The answer to the program's response `r` to submit_feedback: { feedbackId, notice, bundlePath? } or { error }, in
   the panel's words; `dir` the folder bundles are written to. */
function answerOf(r, { savesLocally = false, dir = '' } = {}) {
  const fail = (why) => ({ error: savesLocally ? `Couldn't save the report to this computer: ${why}` : `Couldn't send feedback: ${why}` });
  if (!plain(r)) return fail('Claude Code did not answer.');
  const reason = text(r.failure_reason);
  const failure = reason ? (FAILURES[reason] ? FAILURES[reason](typeof r.status_code === 'number' ? r.status_code : 0, dir) : reason) : '';
  const why = text(r.unavailable_reason) || failure;
  if (why) return fail(why);
  const id = text(r.feedback_id);
  const bundle = text(r.bundle_path);
  if (bundle) {
    return { feedbackId: id, bundlePath: bundle,
      notice: `Saved your report to ${bundle}. Nothing was sent. Send this file to your Anthropic account representative or attach it to your support request.` };
  }
  if (!id) return fail('Claude Code did not answer.');
  return { feedbackId: id, notice: `Thank you for your report! Feedback ID: ${id}` };
}

/* Whether `file` is a report in folder `dir`: { folder, file }, or { error } in the panel's words. The folder must be a
   folder of its own, not a link; the program may name it by a path that goes through a link above it, which is
   compared as the folder it leads to. */
async function folderOf(file, dir) {
  const f = text(file);
  if (!dir) return { error: 'Claude Code\'s folder is not known here, so the report cannot be shown.' };
  const want = path.resolve(dir);
  const outside = { error: `The report is on the machine that runs Claude Code, at ${f}; this window can only show ${want}.` };
  if (!f || !path.isAbsolute(f)) return outside;
  const parent = path.dirname(path.resolve(f));
  if (parent !== want) {
    const real = async (p) => { try { return await fs.promises.realpath(p); } catch (_) { return ''; } };
    const [a, b] = await Promise.all([real(parent), real(want)]);
    if (!a || a !== b) return outside;
  }
  let st = null;
  try { st = await fs.promises.lstat(want); } catch (_) { return { error: `${want} does not exist.` }; }
  if (!st.isDirectory()) return { error: `${want} is not a folder this host can show (a link, or not a directory).` };
  return { folder: want, file: path.resolve(f) };
}

/*
 * attach(c, deps), deps:
 *   ask(subtype, fields)   Promise of the program's response to control request `subtype`, the program started first
 *                          when it does not run; given SUBMIT_MS as its timeout for submit_feedback
 *   ready()                Promise settled once the conversation's program runs and has answered initialize, started
 *                          first when it does not run
 *   configHome()           the Claude Code folder of the conversation's channel, where bundles are written
 */
function createFeedback() {
  const states = new WeakMap();
  const stateOf = (c) => {
    let s = states.get(c);
    if (!s) { s = { productDisabled: false }; states.set(c, s); }
    return s;
  };
  const infoOf = (c) => {
    try { return typeof c.programInfo === 'function' ? c.programInfo() : null; } catch (_) { return null; }
  };
  return {
    /* Reads a message of `c`'s program: each turn's system/init says whether an organization refuses feedback. */
    note(c, msg) {
      if (!msg || msg.type !== 'system' || msg.subtype !== 'init' || !('product_feedback_disabled' in msg)) return;
      stateOf(c).productDisabled = msg.product_feedback_disabled === true;
    },
    attach(c, { ask, ready = async () => {}, configHome = () => '' } = {}) {
      const s = stateOf(c);
      const dirOf = () => { const h = text(configHome()); return h ? path.join(h, BUNDLES) : ''; };
      c.feedback = () => feedbackOf(infoOf(c), s.productDisabled);
      c.submitFeedback = async (description) => {
        const before = feedbackOf(infoOf(c), s.productDisabled);
        if (before && !before.offered) return { error: 'Claude Code does not take reports in this session.' };
        let saves = !!(before && before.savesLocally);
        try {
          /* The program's answer to initialize is known only once it runs: a report asked for before then starts it. */
          if (!before) await ready();
          const now = feedbackOf(infoOf(c), s.productDisabled);
          if (!now || !now.offered) return { error: 'Claude Code does not take reports in this session.' };
          saves = now.savesLocally;
          return answerOf(await ask('submit_feedback', requestOf(description, saves)), { savesLocally: saves, dir: dirOf() });
        } catch (e) {
          const why = (e && e.message) || e;
          return { error: saves ? `Couldn't save the report to this computer: ${why}` : `Couldn't send feedback: ${why}` };
        }
      };
      c.feedbackFolder = (file) => folderOf(file, dirOf());
      c.remoteFields = [...new Set([...(Array.isArray(c.remoteFields) ? c.remoteFields : []), ...FIELDS])];
      c.remoteCalls = [...new Set([...(Array.isArray(c.remoteCalls) ? c.remoteCalls : []), ...CALLS])];
      return c;
    },
  };
}

module.exports = { createFeedback, feedbackOf, modeOf, learnMoreOf, requestOf, answerOf, folderOf, CALLS, FIELDS, SUBMIT_MS, BUNDLES, WORDS };
