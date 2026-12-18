// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The permission choices of a Codex conversation's mode menu, as Codex's composer offers them where its newer menu of
 * permission selections is switched off (a staged switch of Codex's own, off without a ChatGPT sign-in): from the
 * requirements an administrator set (configRequirements/read, requirements.toml or a device policy), config.toml
 * (config/read) and Codex's permission profiles (permissionProfile/list), all for the conversation's folder.
 *
 *   Ask for approval   while the requirements allow the workspace profile, its sandbox, approvals on request and the
 *                      user (or the automatic reviewer) answering them; left out otherwise
 *   Approve for me     always listed; disabled, "Requires default sandboxed permissions in this workspace" on the page,
 *                      where the requirements rule it out or config.toml turns it off (features.guardian_approval = false)
 *   Full access        always listed; disabled, "Disabled by requirements.toml", where the requirements rule it out
 *   profiles           each permission profile of config.toml's own ([permissions.<id>]) the requirements allow, by its
 *                      id, with its description, for which the page says "Uses the permissions defined by this profile"
 *                      when there is none
 *   Custom             while config.toml sets approval settings of its own that the requirements allow and that are no
 *                      mode's ("Custom (config.toml)")
 *   required           when the requirements make the conversation's model run with automatic review
 *                      (autoReview.requiredOnModels), every choice but Approve for me is disabled, and the conversation
 *                      is moved to it
 *
 * agentModeOf() reads a conversation's settings as that menu reads them. readPicks() reads the three for one app-server
 * and folder at most once every FRESH_MS; menuOf() gives the menu.
 */

const FRESH_MS = 60000;
const PAGE = 100;
const PAGES = 10;
const UNKNOWN = /unknown (?:method|variant)|method not found/i;
/* Why a choice is disabled, as the page names it: "Disabled by requirements.toml", "Requires default sandboxed
   permissions in this workspace", or, for one the required automatic review rules out, nothing. */
const BY_REQUIREMENTS = 'requirements';
const BY_SANDBOX = 'sandbox';
const BY_REQUIRED = 'required';
const PROFILE_WORDS = 'Uses the permissions defined by this profile';
/* The approval policy of Codex's granular mode, which asks only for permissions and MCP elicitations. */
const GRANULAR = Object.freeze({ granular: Object.freeze({ sandbox_approval: false, rules: false, skill_approval: false, request_permissions: true, mcp_elicitations: true }) });
/* Codex's catalog of modes: the profile, sandbox mode, approval policy and reviewer each runs with. */
const CATALOG = Object.freeze([
  { mode: 'read-only', profile: ':read-only', sandbox: 'read-only', policy: 'on-request', reviewer: 'user' },
  { mode: 'auto', profile: ':workspace', sandbox: 'workspace-write', policy: 'on-request', reviewer: 'user' },
  { mode: 'granular', profile: ':workspace', sandbox: 'workspace-write', policy: GRANULAR, reviewer: 'user' },
  { mode: 'guardian-approvals', profile: ':workspace', sandbox: 'workspace-write', policy: 'on-request', reviewer: 'guardian_subagent' },
  { mode: 'full-access', profile: ':danger-full-access', sandbox: 'danger-full-access', policy: 'never', reviewer: 'user' },
]);
const SANDBOX_MODE = Object.freeze({ readOnly: 'read-only', workspaceWrite: 'workspace-write', dangerFullAccess: 'danger-full-access' });

const autoReviewer = (r) => r === 'auto_review' || r === 'guardian_subagent';
const sameReviewer = (a, b) => a === b || (autoReviewer(a) && autoReviewer(b));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);

/*
 * The mode a conversation's settings `p` ({ approvalPolicy, approvalsReviewer, sandbox }) are in, as Codex's menu reads
 * them: 'read-only', 'auto', 'granular', 'guardian-approvals' or 'full-access'; 'custom' for settings of none of them;
 * null without both an approval policy and a sandbox. A permission profile does not enter into it: the sandbox does.
 */
function agentModeOf(p) {
  const s = p && obj(p.sandbox);
  const policy = p ? p.approvalPolicy : null;
  if (policy == null || !s) return null;
  /* A workspace sandbox of the modes': no network, and the temporary folders writable; roots do not matter. */
  const plain = s.type === 'workspaceWrite' && s.excludeSlashTmp === false && s.excludeTmpdirEnvVar === false && s.networkAccess === false;
  if (s.type === 'readOnly' && policy === 'on-request' && s.networkAccess === false) return 'read-only';
  if (plain && same(policy, GRANULAR) && p.approvalsReviewer === 'user') return 'granular';
  if (plain && policy === 'on-request') return autoReviewer(p.approvalsReviewer) ? 'guardian-approvals' : 'auto';
  if (s.type === 'dangerFullAccess' && policy === 'never') return 'full-access';
  return 'custom';
}

/* Whether requirements `req` allow sandbox mode `sandbox`, approval policy `policy` and reviewer `reviewer`. */
function allows(req, { policy, reviewer, sandbox } = {}) {
  if (!req) return true;
  if (Array.isArray(req.allowedSandboxModes) && sandbox != null && !req.allowedSandboxModes.includes(sandbox)) return false;
  if (Array.isArray(req.allowedApprovalPolicies) && policy != null && !req.allowedApprovalPolicies.some((p) => same(p, policy))) return false;
  const reviewers = req.allowedApprovalsReviewers;
  if (!Array.isArray(reviewers) || reviewer == null) return true;
  return reviewers.includes(reviewer) || (autoReviewer(reviewer) && reviewers.some(autoReviewer));
}
const profileAllowed = (req, id) => !req || !obj(req.allowedPermissionProfiles) || req.allowedPermissionProfiles[id] === true;
/* The modes the requirements allow, in the catalog's order. */
const modesAllowed = (req) => CATALOG.filter((e) => profileAllowed(req, e.profile) && allows(req, e)).map((e) => e.mode);

/* Config.toml's features.guardian_approval: true, false, or undefined when it does not say. */
function guardianFeature(config) {
  const c = obj(config) || {};
  if (typeof c['features.guardian_approval'] === 'boolean') return c['features.guardian_approval'];
  const f = obj(c.features);
  return f && typeof f.guardian_approval === 'boolean' ? f.guardian_approval : undefined;
}

/* The reviewer config.toml names: user, or the automatic reviewer where it names one (guardian_subagent only while
   features.guardian_approval is not off). */
function configReviewer(config) {
  const r = config && config.approvals_reviewer;
  if (r !== 'user' && r !== 'auto_review' && r !== 'guardian_subagent') return 'user';
  return r === 'guardian_subagent' && guardianFeature(config) === false ? 'user' : r;
}

/* The settings config.toml's own approval settings make: { approvalPolicy, approvalsReviewer, sandbox, sandboxMode }. */
function configSettings(config) {
  const c = obj(config) || {};
  const reviewer = configReviewer(c);
  if (c.sandbox_mode === 'danger-full-access') return { approvalPolicy: c.approval_policy || 'never', approvalsReviewer: reviewer, sandbox: { type: 'dangerFullAccess' }, sandboxMode: 'danger-full-access' };
  if (c.sandbox_mode === 'workspace-write') {
    const w = obj(c.sandbox_workspace_write) || {};
    return { approvalPolicy: c.approval_policy || 'on-request', approvalsReviewer: reviewer, sandboxMode: 'workspace-write',
      sandbox: { type: 'workspaceWrite', writableRoots: Array.isArray(w.writable_roots) ? w.writable_roots.slice() : [], excludeSlashTmp: !!w.exclude_slash_tmp,
        excludeTmpdirEnvVar: !!w.exclude_tmpdir_env_var, networkAccess: !!w.network_access } };
  }
  return { approvalPolicy: c.approval_policy || 'on-request', approvalsReviewer: reviewer, sandbox: { type: 'readOnly', networkAccess: false }, sandboxMode: 'read-only' };
}

/* The mode config.toml's own approval settings stand for, `fallback` where it sets none, null for none of the modes. */
function configMode(config, fallback = 'auto') {
  const c = obj(config) || {};
  const sandbox = c.sandbox_mode == null ? null : c.sandbox_mode;
  const policy = c.approval_policy == null ? null : c.approval_policy;
  if (sandbox == null && policy == null) return fallback;
  const asks = policy === 'on-request' || policy == null;
  if ((sandbox === 'read-only' || sandbox == null) && asks) return 'read-only';
  const w = obj(c.sandbox_workspace_write);
  const plain = !w || (!(Array.isArray(w.writable_roots) && w.writable_roots.length) && !w.network_access && !w.exclude_slash_tmp && !w.exclude_tmpdir_env_var);
  if (sandbox === 'workspace-write' && plain) {
    if (same(policy, GRANULAR)) return 'granular';
    if (asks) return 'auto';
  }
  return sandbox === 'danger-full-access' && (policy === 'never' || policy == null) ? 'full-access' : null;
}

/* Whether requirements `req` allow Codex's default sandboxed permissions, which Ask for approval runs with. */
function defaultAllowed(req) {
  if (!req) return true;
  const profile = profileAllowed(req, ':workspace') && (!Array.isArray(req.allowedSandboxModes) || req.allowedSandboxModes.includes('workspace-write'));
  const policy = !Array.isArray(req.allowedApprovalPolicies) || req.allowedApprovalPolicies.includes('on-request');
  const reviewers = req.allowedApprovalsReviewers;
  return profile && policy && (!Array.isArray(reviewers) || reviewers.includes('user') || reviewers.includes('auto_review'));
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

/*
 * The modes the menu offers, as Codex's composer works them out: those the requirements allow, with Custom while
 * config.toml sets approval settings the requirements allow, Approve for me left out where config.toml turns it off
 * (unless nothing else is left), and Custom left out where config.toml's settings are one of the modes.
 */
function offered({ requirements = null, config = null } = {}) {
  const c = obj(config) || {};
  const own = configSettings(c);
  const allowed = modesAllowed(requirements);
  const custom = (c.approval_policy != null || c.sandbox_mode != null) && !(requirements && obj(requirements.allowedPermissionProfiles))
    && allows(requirements, { sandbox: own.sandboxMode, policy: own.approvalPolicy, reviewer: own.approvalsReviewer });
  const all = custom ? [...allowed, 'custom'] : allowed;
  const others = all.filter((m) => m !== 'guardian-approvals');
  const modes = guardianFeature(c) !== false || (all.includes('guardian-approvals') && !others.length) ? all : others;
  const base = configMode(c, 'auto');
  let equivalent = modes.includes('guardian-approvals') && (base === 'auto' || (base === 'granular' && c.approval_policy == null)) && autoReviewer(configReviewer(c))
    ? 'guardian-approvals' : base;
  if (modes.includes('custom') && equivalent != null) {
    const reviewer = equivalent === 'guardian-approvals' ? 'guardian_subagent' : 'user';
    if (!(agentModeOf(own) === equivalent && sameReviewer(own.approvalsReviewer, reviewer))) equivalent = null;
  }
  return equivalent != null && modes.includes(equivalent) ? modes.filter((m) => m !== 'custom') : modes;
}

/* The permission profiles the menu lists: those Codex lists as allowed that the requirements allow too; and the one a
   new conversation runs with by default ('' for none), as Codex works it out. */
function profilesOf(profiles, requirements, config) {
  const list = (Array.isArray(profiles) ? profiles : []).filter((p) => p && typeof p.id === 'string' && p.allowed && profileAllowed(requirements, p.id));
  const map = requirements && obj(requirements.allowedPermissionProfiles);
  const named = config && typeof config.default_permissions === 'string' && list.some((p) => p.id === config.default_permissions) ? config.default_permissions : null;
  const want = (requirements && typeof requirements.defaultPermissions === 'string' ? requirements.defaultPermissions : null) ?? named
    ?? (map && map[':read-only'] === true && map[':workspace'] === true ? ':workspace' : null);
  return { list, defaultId: want != null && list.some((p) => p.id === want) ? want : '' };
}

/*
 * The menu: [{ kind: 'mode', mode ('ask', 'auto-review', 'full-access'), disabled? } | { kind: 'profile', id,
 * description ('' for none), disabled? } | { kind: 'custom', disabled? }], `disabled` why a choice is disabled
 * ('requirements', 'sandbox' or 'required'); `modes`, the Tower modes the menu lets a conversation be in ('ask',
 * 'auto-review', 'full-access', 'custom'); `defaultOk`, whether Ask for approval is listed; `required`, the mode the
 * requirements make the conversation run in, or ''; `readOnly`, whether Ask for approval runs read only, where
 * the profile a conversation runs with by default is the read-only one; and `readOnlyAllowed`, whether the
 * requirements allow Codex's Read only mode, which its composer runs a conversation in while the Windows sandbox is
 * not set up (windows-sandbox.js).
 */
function menuOf({ profiles = [], requirements = null, config = null, model = '' } = {}) {
  const required = reviewRequired(requirements, model);
  const modes = offered({ requirements, config });
  const defaultOk = defaultAllowed(requirements);
  const { list, defaultId } = profilesOf(profiles, requirements, config);
  const off = (why) => (why ? { disabled: why } : {});
  const entries = [];
  if (defaultOk) entries.push({ kind: 'mode', mode: 'ask', ...off(required && BY_REQUIRED) });
  entries.push({ kind: 'mode', mode: 'auto-review', ...off(!modes.includes('guardian-approvals') && BY_SANDBOX) });
  entries.push({ kind: 'mode', mode: 'full-access', ...off((required || !modes.includes('full-access')) && BY_REQUIREMENTS) });
  for (const p of list) if (!p.id.startsWith(':')) entries.push({ kind: 'profile', id: p.id, description: String(p.description || '').trim(), ...off(required && BY_REQUIRED) });
  if (modes.includes('custom')) entries.push({ kind: 'custom', ...off(required && BY_REQUIRED) });
  const towerModes = [...(defaultOk && modes.some((m) => m === 'read-only' || m === 'auto' || m === 'granular') ? ['ask'] : []),
    ...(modes.includes('guardian-approvals') ? ['auto-review'] : []), ...(modes.includes('full-access') ? ['full-access'] : []), ...(modes.includes('custom') ? ['custom'] : [])];
  return { entries, modes: towerModes, defaultOk, required: required ? 'auto-review' : '', readOnly: defaultId === ':read-only',
    readOnlyAllowed: modesAllowed(requirements).includes('read-only') };
}

/* Every page of permissionProfile/list for `cwd`, or null where the app-server has no such request. */
async function listProfiles(s, cwd) {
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
  const promise = listProfiles(s, key).then((profiles) => (profiles === null ? null : Promise.all([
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

module.exports = { create, menuOf, readPicks, agentModeOf, configSettings, reviewRequired, guardianFeature, PROFILE_WORDS, BY_REQUIREMENTS, BY_SANDBOX, BY_REQUIRED, FRESH_MS };
