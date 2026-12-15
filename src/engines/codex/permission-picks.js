// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The permission choices of a Codex conversation's mode menu, as Codex's own panel offers them: from Codex's permission
 * profiles (permissionProfile/list), the requirements an administrator set (configRequirements/read, requirements.toml
 * or a device policy) and config.toml (config/read), all for the conversation's folder.
 *
 *   built-in modes   Ask for approval, Approve for me and Full access, each offered while its profile is allowed and
 *                    the requirements allow its approval policy and reviewer; one that is not is still listed, disabled
 *                    by the requirements ("Disabled by requirements.toml" on the page). Approve for me turned off in
 *                    config.toml (features.guardian_approval = false) is disabled by config ("Disabled in config.toml").
 *   profiles         each permission profile of config.toml's own ([permissions.<id>]) that is allowed, by its id, with
 *                    its description, for which the page says "Uses the permissions defined by this profile" when there
 *                    is none
 *   Custom           while config.toml sets approval settings of its own that match no mode and no profile of its own is
 *                    defined, as the panel offers it
 *   Managed          the only choice when the requirements leave none of the others ("Uses permissions resolved from
 *                    your configuration")
 *   required         when the requirements make the conversation's model run with automatic review
 *                    (autoReview.requiredOnModels), every choice but Approve for me is disabled, and the conversation
 *                    is moved to it
 *
 * readPicks() reads the three for one app-server and folder at most once every FRESH_MS; menuOf() gives the menu.
 */

const FRESH_MS = 60000;
const PAGE = 100;
const PAGES = 10;
const UNKNOWN = /unknown (?:method|variant)|method not found/i;
/* Why a choice is disabled, as the page names it: it says "Disabled by requirements.toml" or "Disabled in config.toml". */
const BY_REQUIREMENTS = 'requirements';
const BY_CONFIG = 'config';
const PROFILE_WORDS = 'Uses the permissions defined by this profile';
const MANAGED = Object.freeze({ value: 'managed', name: 'Managed', description: 'Uses permissions resolved from your configuration' });
/* The panel's catalog of modes: the profile each runs with and its approval policy and reviewer. */
const CATALOG = Object.freeze([
  { mode: 'read-only', profile: ':read-only', sandbox: 'read-only', policy: 'on-request', reviewer: 'user' },
  { mode: 'auto', profile: ':workspace', sandbox: 'workspace-write', policy: 'on-request', reviewer: 'user' },
  { mode: 'guardian-approvals', profile: ':workspace', sandbox: 'workspace-write', policy: 'on-request', reviewer: 'guardian_subagent' },
  { mode: 'full-access', profile: ':danger-full-access', sandbox: 'danger-full-access', policy: 'never', reviewer: 'user' },
]);
const SANDBOX_PROFILE = Object.freeze({ 'read-only': ':read-only', 'workspace-write': ':workspace', 'danger-full-access': ':danger-full-access' });

const autoReviewer = (r) => r === 'auto_review' || r === 'guardian_subagent';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* Whether requirements `req` allow approval policy `policy` and reviewer `reviewer` (and sandbox mode `sandbox`). */
function allows(req, { policy, reviewer, sandbox } = {}) {
  if (!req) return true;
  if (Array.isArray(req.allowedSandboxModes) && sandbox != null && !req.allowedSandboxModes.includes(sandbox)) return false;
  if (Array.isArray(req.allowedApprovalPolicies) && policy != null && !req.allowedApprovalPolicies.some((p) => same(p, policy))) return false;
  const reviewers = req.allowedApprovalsReviewers;
  if (!Array.isArray(reviewers) || reviewer == null) return true;
  return reviewers.includes(reviewer) || (autoReviewer(reviewer) && reviewers.some(autoReviewer));
}

/* Config.toml's features.guardian_approval: true, false, or undefined when it does not say. */
function guardianFeature(config) {
  const c = config && typeof config === 'object' ? config : {};
  if (typeof c['features.guardian_approval'] === 'boolean') return c['features.guardian_approval'];
  const f = c.features;
  return f && typeof f === 'object' && !Array.isArray(f) && typeof f.guardian_approval === 'boolean' ? f.guardian_approval : undefined;
}

/* Whether the requirements make `model` run with automatic review. A model named with its provider in front
   ("<provider>/<model>") is matched by its own name. */
function reviewRequired(req, model) {
  const list = req && req.autoReview && Array.isArray(req.autoReview.requiredOnModels) ? req.autoReview.requiredOnModels : null;
  if (!list || !model) return false;
  const m = String(model);
  const at = m.indexOf('/');
  const name = at === -1 ? m : (at > 0 && /^[A-Za-z0-9_-]+$/.test(m.slice(0, at)) && !m.slice(at + 1).includes('/') ? m.slice(at + 1) : null);
  return name !== null && list.includes(name);
}

/* Whether config.toml's own approval settings give a choice of their own: set, allowed, and none of the `modes`. */
function customOffered(config, profiles, req, modes) {
  const c = config && typeof config === 'object' ? config : {};
  const policy = c.approval_policy == null ? null : c.approval_policy;
  const reviewer = c.approvals_reviewer == null ? null : c.approvals_reviewer;
  const sandbox = c.sandbox_mode == null ? null : c.sandbox_mode;
  if (policy == null && reviewer == null && sandbox == null) return false;
  if (sandbox != null && !profiles.some((p) => p.allowed && p.id === SANDBOX_PROFILE[sandbox])) return false;
  if (req && Array.isArray(req.allowedApprovalPolicies) && policy != null && !req.allowedApprovalPolicies.some((p) => same(p, policy))) return false;
  if (req && Array.isArray(req.allowedApprovalsReviewers) && reviewer != null && !req.allowedApprovalsReviewers.includes(reviewer)
    && !(autoReviewer(reviewer) && req.allowedApprovalsReviewers.some(autoReviewer))) return false;
  const want = { sandbox: sandbox || 'read-only', policy: policy || (sandbox === 'danger-full-access' ? 'never' : 'on-request'), reviewer: autoReviewer(reviewer) ? 'auto' : 'user' };
  /* A workspace sandbox with roots, network or temporary folders of its own is no mode's. */
  const w = c.sandbox_workspace_write && typeof c.sandbox_workspace_write === 'object' ? c.sandbox_workspace_write : null;
  if (want.sandbox === 'workspace-write' && w && ((Array.isArray(w.writable_roots) && w.writable_roots.length) || w.network_access || w.exclude_slash_tmp || w.exclude_tmpdir_env_var)) return true;
  const match = CATALOG.find((e) => e.sandbox === want.sandbox && same(e.policy, want.policy) && (autoReviewer(e.reviewer) ? 'auto' : 'user') === want.reviewer);
  return !match || !modes.includes(match.mode);
}

/*
 * The menu: [{ kind: 'mode', mode ('ask', 'auto-review', 'full-access'), disabled? } | { kind: 'profile', id,
 * description ('' for none) } | { kind: 'custom' } | { kind: 'managed' }], `disabled` why a choice is disabled
 * ('requirements' or 'config');
 * and `required`, the mode the requirements make the conversation run in, or ''. `readOnly` says Ask for approval runs
 * read only, where only that profile is allowed.
 */
function menuOf({ profiles = [], requirements = null, config = null, model = '' } = {}) {
  const list = (Array.isArray(profiles) ? profiles : []).filter((p) => p && typeof p.id === 'string');
  const required = reviewRequired(requirements, model);
  const guardianOff = guardianFeature(config) === false;
  const allowed = CATALOG.filter((e) => list.some((p) => p.allowed && p.id === e.profile) && allows(requirements, e))
    .filter((e) => e.mode !== 'guardian-approvals' || required || !guardianOff).map((e) => e.mode);
  const modes = allowed.includes('auto') ? allowed.filter((m) => m !== 'read-only') : allowed;
  const own = list.filter((p) => p.allowed && !p.id.startsWith(':')).map((p) => ({ kind: 'profile', id: p.id, description: String(p.description || '').trim() }));
  const custom = !own.length && customOffered(config, list, requirements, modes) ? [{ kind: 'custom' }] : [];
  if (!modes.length && !custom.length && !own.length) return { entries: [{ kind: 'managed' }], required: '', readOnly: false };
  const ask = modes.includes('auto') ? 'auto' : modes.includes('read-only') ? 'read-only' : '';
  const builtIn = [
    { kind: 'mode', mode: 'ask', ...(ask ? {} : { disabled: BY_REQUIREMENTS }) },
    { kind: 'mode', mode: 'auto-review', ...(modes.includes('guardian-approvals') ? {} : { disabled: guardianOff ? BY_CONFIG : BY_REQUIREMENTS }) },
    { kind: 'mode', mode: 'full-access', ...(modes.includes('full-access') ? {} : { disabled: BY_REQUIREMENTS }) },
  ];
  if (required) {
    return { entries: [...builtIn, ...custom, ...own].map((e) => (e.kind === 'mode' && e.mode === 'auto-review' ? { kind: 'mode', mode: 'auto-review' } : { ...e, disabled: BY_REQUIREMENTS })),
      required: 'auto-review', readOnly: ask === 'read-only' };
  }
  const anyMode = builtIn.some((e) => !e.disabled);
  return { entries: anyMode ? [...builtIn, ...custom, ...own] : [...custom, ...own], required: '', readOnly: ask === 'read-only' };
}

/* Every page of permissionProfile/list for `cwd`, or [] where the app-server has no such request. */
async function profilesOf(s, cwd) {
  const out = [];
  let cursor = null;
  try {
    for (let i = 0; i < PAGES; i++) {
      const r = await s.request('permissionProfile/list', { cursor, limit: PAGE, ...(cwd ? { cwd } : {}) });
      out.push(...(r && Array.isArray(r.data) ? r.data : []));
      cursor = r && r.nextCursor;
      if (!cursor) break;
    }
  } catch (e) {
    if (UNKNOWN.test(String((e && e.message) || '')) || (e && e.code === -32601)) return null;
    throw e;
  }
  return out;
}

/* Promise of { profiles, requirements, config } for app-server `s` and folder `cwd`, read again after FRESH_MS; null
   where the app-server has no permission profiles to list. */
function readPicks(s, cwd, { now = Date.now } = {}) {
  if (!s || typeof s.request !== 'function') return Promise.resolve(null);
  if (!s._permissionPicks) s._permissionPicks = new Map();
  const key = String(cwd || '');
  const kept = s._permissionPicks.get(key);
  if (kept && now() - kept.at < FRESH_MS) return kept.promise;
  const promise = profilesOf(s, key).then((profiles) => (profiles === null ? null : Promise.all([
    s.request('configRequirements/read', {}).then((r) => (r && r.requirements) || null, () => null),
    s.request('config/read', key ? { cwd: key } : {}).then((r) => (r && r.config) || null, () => null),
  ]).then(([requirements, config]) => ({ profiles, requirements, config }))), () => null);
  s._permissionPicks.set(key, { at: now(), promise });
  return promise;
}

/* The part of the engine (features.js) that has each conversation the engine opens read its permission choices once it
   is made. */
function create() {
  return {
    conversation(conv) {
      if (typeof conv._loadPicks === 'function') setImmediate(() => conv._loadPicks());
      return {};
    },
  };
}

module.exports = { create, menuOf, readPicks, reviewRequired, guardianFeature, MANAGED, PROFILE_WORDS, BY_REQUIREMENTS, BY_CONFIG, FRESH_MS };
