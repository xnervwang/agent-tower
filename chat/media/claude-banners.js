// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code page shows over its message box of what the program says beside the conversation, as the Claude
 * Code panel's new look shows it, from the host's side (chat/src/host/claude-extras.js) of the Claude Code engine's
 * events (src/engines/claude/program-notes.js):
 *
 *   - the sign-in command the program runs (awsAuthRefresh), claudeAuth { status }: a box over the message box with a
 *     spinner, "Authenticating…", the command's output as it comes and its error with Troubleshooting, from 300 ms after
 *     the program says it started on it until it says it stopped; one that stopped with an error leaves a box that says
 *     "Sign-in command failed: <error>" until the model streams again;
 *   - a usage window near or at its limit, claudeLimit { info, windows, signIn, plan }: a warning banner on top of the
 *     message box, "You've used 82% of your 5-hour limit · resets at 3:00 PM · View usage", with Get more usage for a
 *     claude.ai plan its usage credits do not cover, and × (Dismiss warning), which keeps that warning away until the
 *     window, its state or its reset time changes; it goes once the program says the window is allowed again, or the
 *     windows say it was reset well after that time;
 *   - the model refused and the program answers on a fallback model, claudeRefusal { id, headline, why }: a band on top
 *     of the message box, "Switched to <model>" with Why?, which opens what the band's words say of it, and ×; the next
 *     message sent, a model picked and × take it away, and it waits, unseen, while the usage banner shows.
 *
 * Messages in: claudeAuth, claudeLimit, claudeRefusal. Out, through deps: openLink (Troubleshooting, Get more usage)
 * and openUsage (View usage, the Account and usage dialog). The page loads it as window.ClaudeBanners, after
 * claude-extras.js, whose resetText says when a window resets; chat.js creates it for a Claude Code page only.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./claude-extras.js') : root.ClaudeExtras);
  if (node) module.exports = api;
  else root.ClaudeBanners = api;
}(typeof self !== 'undefined' ? self : this, (Extras) => {
  const TYPES = Object.freeze(['claudeAuth', 'claudeLimit', 'claudeRefusal']);
  const WORDS = Object.freeze({
    authenticating: 'Authenticating\u2026',
    signInFailed: 'Sign-in command failed: ',
    troubleshooting: 'Troubleshooting',
    viewUsage: 'View usage',
    moreUsage: 'Get more usage',
    dismissWarning: 'Dismiss warning',
    dismiss: 'Dismiss',
    why: 'Why?',
    hide: 'Hide',
    paused: 'Usage is paused for your organization. For help, please contact support.',
  });
  const TROUBLESHOOTING = 'https://code.claude.com/docs/en/vs-code#troubleshooting';
  /* Where Get more usage goes: a free plan's upgrade, else the plan's usage settings, as the panel's banner links them. */
  const UPGRADE = 'https://claude.ai/upgrade?utm_source=claude_code&utm_medium=vscode&utm_campaign=limit_banner';
  const USAGE_SETTINGS = 'https://claude.ai/settings/usage?from=cc_vscode_limit_banner';
  /* How long after the program says it started its sign-in command the box shows, so that a quick one shows nothing. */
  const AUTH_SHOW_MS = 300;
  /* A window the windows say resets this much later than the warning says is one that was reset since. */
  const RESET_SINCE_S = 1800;

  /* What each window is called in the banner's words, as the panel calls it; the weekly Sonnet window of a Pro or
     Enterprise plan is its weekly one once reached. */
  const LIMIT_NAMES = Object.freeze({ five_hour: '5-hour limit', seven_day: 'weekly limit', seven_day_opus: 'weekly Opus limit', seven_day_sonnet: 'weekly Sonnet limit',
    seven_day_overage_included: 'Fable limit', overage: 'usage credit limit' });
  const namesFor = (rejected, plan) => (rejected && (plan === 'pro' || plan === 'enterprise') ? { ...LIMIT_NAMES, seven_day_sonnet: LIMIT_NAMES.seven_day } : LIMIT_NAMES);
  const share = (x) => Math.round(Number(x) * 1000) / 10;
  const creditsCover = (i) => i.overageStatus === 'allowed' || i.overageStatus === 'allowed_warning';

  /* When a window resets, as the panel says it: soon, at 3:00 PM, or with its day for a window longer than five hours;
     '' when the program gives no time. */
  function resetWhen(info, now) {
    if (!(Number(info.resetsAt) > 0)) return '';
    return Extras && typeof Extras.resetText === 'function' ? Extras.resetText(Number(info.resetsAt) * 1000, info.rateLimitType !== 'five_hour', now) : '';
  }

  /*
   * The banner's words for the window the program warns of, `info` (program-notes.js rateLimitOf()), at `now` (epoch
   * ms), the plan being `plan` ('pro', 'max'...): '' while the window is allowed, as Claude Code's panel words them.
   */
  function limitWords(info, now, plan = '') {
    const i = info && typeof info === 'object' ? info : null;
    if (!i || i.status === 'allowed' || (i.status !== 'allowed_warning' && i.status !== 'rejected')) return '';
    const rejected = i.status === 'rejected';
    const names = namesFor(rejected, String(plan || '').toLowerCase());
    const name = i.rateLimitType ? names[i.rateLimitType] || 'usage limit' : 'usage limit';
    const when = resetWhen(i, now);
    const reset = when ? ` \u00b7 resets ${when}` : '';
    if (rejected) {
      if (i.dailyCapPaused === true) return WORDS.paused;
      if (!i.rateLimitType) return '';
      if (i.isUsingOverage === true && i.overageInUse === true && i.rateLimitGraceActive !== true && i.rateLimitType !== 'overage' && i.rateLimitType !== 'seven_day_overage_included') {
        return `You're now using usage credits${when ? ` \u00b7 Your ${name} resets ${when}` : ''}`;
      }
      const credits = i.rateLimitType === 'seven_day_overage_included' && creditsCover(i) ? ' \u00b7 continue with usage credits' : '';
      return `You've hit your ${name}${reset}${credits}`;
    }
    const credits = i.rateLimitType === 'seven_day_overage_included' && i.overageStatus !== 'rejected' ? ' \u00b7 continue with usage credits' : '';
    const used = Number(i.utilization) > 0 ? Math.floor(i.rateLimitType === 'overage' ? share(i.utilization) : Math.min(share(i.utilization), 100)) : 0;
    if (used) return `You've used ${used}% of your ${name}${reset}${credits}`;
    const p = Number(i.surpassedThreshold);
    if (p > 0 && p < 1) return `Over ${Math.floor(share(p))}% of your ${name} used${reset}${credits}`;
    return `Approaching ${name}${reset}${credits}`;
  }

  /* The warning's key: × keeps that one away, and a new state, window or reset time is another. */
  const limitKey = (info) => (info ? `${info.status}:${info.rateLimitType || ''}:${info.resetsAt || ''}` : '');

  /* Whether the windows `windows` (merged from the events so far) say the warned window was reset well after the reset
     time the warning names, so that the warning no longer holds, as the panel drops it then. */
  function resetSince(info, windows) {
    if (!info || !windows || !(Number(info.resetsAt) > 0)) return false;
    const w = ['five_hour', 'seven_day', 'seven_day_overage_included'].includes(info.rateLimitType) ? windows[info.rateLimitType] : null;
    return !!w && Number(w.resetsAt) > 0 && Number(w.resetsAt) - Number(info.resetsAt) >= RESET_SINCE_S;
  }

  /* The windows of `next` (an event's) put over `held`, as the panel keeps them: a window gone leaves, one left out stays. */
  function mergedWindows(held, next) {
    if (!next || typeof next !== 'object') return held || null;
    const out = { ...(held || {}) };
    for (const k of ['five_hour', 'seven_day', 'seven_day_overage_included']) {
      if (!(k in next)) continue;
      if (next[k] === null) delete out[k];
      else if (next[k] && !(next[k].resetsAt === undefined && out[k] && out[k].resetsAt !== undefined)) out[k] = next[k];
    }
    if (next.meter) out.meter = next.meter;
    return out;
  }

  /* Where Get more usage goes for a claude.ai sign-in on a free, Pro or Max plan its credits do not cover; '' otherwise. */
  function moreUsageUrl(info, signIn, plan) {
    const p = String(plan || '').toLowerCase();
    if (!info || signIn !== 'claudeAi' || !['free', 'pro', 'max'].includes(p) || creditsCover(info)) return '';
    return p === 'free' ? UPGRADE : USAGE_SETTINGS;
  }

  /* The box of the sign-in command `status` (program-notes.js authStatusOf()), as the panel's new look draws it: null
     for none; { kind: 'running', output, error } or { kind: 'failed', words }. */
  function authView(status) {
    const s = status && typeof status === 'object' ? status : null;
    if (!s) return null;
    if (s.state === 'running') return { kind: 'running', output: Array.isArray(s.output) ? s.output.filter((l) => typeof l === 'string') : [], error: typeof s.error === 'string' ? s.error : '' };
    if (s.state === 'failed' && typeof s.error === 'string' && s.error) return { kind: 'failed', words: `${s.source === 'apiKeyHelper' ? '' : WORDS.signInFailed}${s.error}` };
    return null;
  }

  /*
   * deps: el(tag, cls, text), icon(name), dock and form (the boxes go in the dock before the form, the banner and the
   * band on top of the form, inside it), render(target, markdown) for the command's output, openLink(href),
   * openUsage(), now() (epoch ms).
   */
  function create(deps) {
    const { el, icon } = deps;
    const now = () => (typeof deps.now === 'function' ? deps.now() : Date.now());
    const placeBefore = (node) => {
      if (deps.dock && deps.form && deps.form.parentNode === deps.dock) deps.dock.insertBefore(node, deps.form);
      else if (deps.dock) deps.dock.append(node);
    };
    const onTop = (node) => { if (deps.form) deps.form.prepend(node); };
    const link = (cls, words, href) => {
      const a = el('a', cls, words);
      a.href = '#';
      a.addEventListener('click', (e) => { e.preventDefault(); if (typeof deps.openLink === 'function') deps.openLink(href); });
      return a;
    };
    const closeButton = (label, onClick) => {
      const x = el('button', 'cl-banner-close');
      x.type = 'button';
      x.title = label;
      x.setAttribute('aria-label', label);
      x.append(icon('close'));
      x.addEventListener('click', onClick);
      return x;
    };

    /* ---------- the sign-in command ---------- */
    let auth = null;
    let authBox = null;
    let authTimer = 0;
    let authShown = false;
    function paintAuth() {
      const v = authView(auth);
      const show = !!v && (v.kind === 'failed' || authShown);
      if (!show) { if (authBox) { authBox.remove(); authBox = null; } return; }
      if (!authBox) {
        authBox = el('div', 'cl-auth-box');
        authBox.setAttribute('role', 'status');
        authBox.setAttribute('aria-live', 'polite');
        placeBefore(authBox);
      }
      authBox.classList.toggle('cl-auth-failed', v.kind === 'failed');
      if (v.kind === 'failed') {
        const words = el('div', 'cl-auth-error cl-auth-alone');
        words.append(icon('error'), el('span', 'cl-auth-error-words', v.words));
        authBox.replaceChildren(words);
        return;
      }
      const head = el('div', 'cl-auth-head');
      head.append(el('span', 'cl-auth-spin'), el('span', 'cl-auth-title', WORDS.authenticating));
      const parts = [head];
      if (v.output.length) {
        const out = el('div', 'cl-auth-output');
        if (typeof deps.render === 'function') deps.render(out, v.output.join('\n\n'));
        else out.textContent = v.output.join('\n\n');
        parts.push(out);
      }
      if (v.error) {
        const err = el('div', 'cl-auth-error');
        const words = el('span', 'cl-auth-error-words', v.error);
        err.append(icon('error'), words, el('br'), link('cl-auth-help', WORDS.troubleshooting, TROUBLESHOOTING));
        parts.push(err);
      }
      authBox.replaceChildren(...parts);
      /* The output keeps its newest lines in sight as they come, unless an error says why it stopped. */
      const out = authBox.querySelector('.cl-auth-output');
      if (out && !v.error) out.scrollTop = out.scrollHeight;
    }
    function takeAuth(status) {
      const was = auth;
      auth = status && typeof status === 'object' && status.state ? status : null;
      const running = !!auth && auth.state === 'running';
      if (!running) { clearTimeout(authTimer); authTimer = 0; authShown = false; }
      else if (!(was && was.state === 'running') && !authShown && !authTimer) {
        authTimer = setTimeout(() => { authTimer = 0; authShown = true; paintAuth(); }, AUTH_SHOW_MS);
      }
      paintAuth();
    }

    /* ---------- the usage window the program warns of ---------- */
    let limit = null;
    let windows = null;
    let plan = '';
    let signIn = '';
    const dismissed = new Set();
    let banner = null;
    function limitShown() {
      if (!limit || limit.status === 'allowed' || dismissed.has(limitKey(limit)) || resetSince(limit, windows)) return '';
      return limitWords(limit, now(), plan);
    }
    function paintLimit() {
      const words = limitShown();
      if (!words) { if (banner) { banner.remove(); banner = null; } paintBand(); return; }
      if (!banner) {
        banner = el('div', 'cl-limit-banner');
        banner.setAttribute('role', 'status');
        onTop(banner);
      }
      const text = el('span', 'cl-limit-words');
      text.append(document.createTextNode(`${words} \u00b7 `));
      const more = moreUsageUrl(limit, signIn, plan);
      if (more) {
        const b = el('button', 'cl-usage-link', WORDS.moreUsage);
        b.type = 'button';
        b.addEventListener('click', () => { if (typeof deps.openLink === 'function') deps.openLink(more); });
        text.append(b, document.createTextNode(' \u00b7 '));
      }
      const view = el('button', 'cl-usage-link', WORDS.viewUsage);
      view.type = 'button';
      view.addEventListener('click', () => { if (typeof deps.openUsage === 'function') deps.openUsage(); });
      text.append(view);
      banner.replaceChildren(icon('warning'), text, closeButton(WORDS.dismissWarning, () => { dismissed.add(limitKey(limit)); paintLimit(); }));
      paintBand();
    }
    function takeLimit(m) {
      windows = mergedWindows(windows, m.windows);
      if (typeof m.plan === 'string') plan = m.plan;
      if (typeof m.signIn === 'string') signIn = m.signIn;
      if (m.info && typeof m.info === 'object') limit = m.info;
      paintLimit();
    }

    /* ---------- the model that answers after a refusal ---------- */
    let refusal = null;
    let whyOpen = false;
    let band = null;
    let bandSeq = 0;
    function paintBand() {
      if (!refusal) { if (band) { band.remove(); band = null; } return; }
      if (!band) {
        band = el('div', 'cl-refusal-band');
        band.dataset.testid = 'refusal-fallback-band';
        onTop(band);
      }
      /* It waits under the usage banner, as the panel shows it only while no other banner shows. */
      band.hidden = !!banner;
      const row = el('div', 'cl-refusal-row');
      const lead = el('span', 'cl-refusal-lead');
      const bodyId = `cl-refusal-why-${bandSeq}`;
      const toggle = el('button', 'cl-refusal-why', whyOpen ? WORDS.hide : WORDS.why);
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', whyOpen ? 'true' : 'false');
      toggle.setAttribute('aria-controls', bodyId);
      toggle.addEventListener('click', () => { whyOpen = !whyOpen; paintBand(); const t = band && band.querySelector('.cl-refusal-why'); if (t) t.focus(); });
      lead.append(el('span', 'cl-refusal-headline', refusal.headline), toggle);
      row.append(icon('info'), lead, closeButton(WORDS.dismiss, () => { refusal = null; paintBand(); }));
      const parts = [row];
      if (whyOpen && refusal.why) {
        const body = el('p', 'cl-refusal-body', refusal.why);
        body.id = bodyId;
        parts.push(body);
      }
      band.replaceChildren(...parts);
    }
    function takeRefusal(m) {
      if (typeof m.headline !== 'string' || !m.headline) return;
      refusal = { id: String(m.id || ''), headline: m.headline, why: typeof m.why === 'string' ? m.why : '' };
      whyOpen = false;
      bandSeq += 1;
      paintBand();
    }

    return {
      handles: (type) => TYPES.includes(type),
      onMessage(m) {
        if (!m || typeof m.type !== 'string') return;
        if (m.type === 'claudeAuth') takeAuth(m.status);
        else if (m.type === 'claudeLimit') takeLimit(m);
        else if (m.type === 'claudeRefusal') takeRefusal(m);
      },
      /* A message went: the band goes, as the panel takes it away when a message is sent. */
      sent() { if (refusal) { refusal = null; paintBand(); } },
      /* A model was picked: the band goes too. */
      modelPicked() { if (refusal) { refusal = null; paintBand(); } },
      /* A reset time said "at 3:00 PM" may have to say it again later (soon): the banner is drawn again. */
      repaint() { paintLimit(); },
    };
  }

  return { create, limitWords, limitKey, resetSince, mergedWindows, moreUsageUrl, authView, WORDS, TYPES, TROUBLESHOOTING, UPGRADE, USAGE_SETTINGS, AUTH_SHOW_MS, LIMIT_NAMES };
}));
