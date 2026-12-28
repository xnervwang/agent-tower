// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of the banner a Codex conversation's page shows over its message box while the model provider's
 * spend this month nears or reaches its limit, as Codex's own page shows it (chat/media/codex-composer.js draws it).
 *
 * The engine reads the provider's spend for the page's conversation (providerSpend, src/engines/codex/account.js): when
 * the page has loaded and when the page asks ('codexSpendRead', as it gets the focus); the conversation's own spend
 * anew when a turn ends and, while the limit is reached, every REACHED_POLL_MS, as Codex's page reads it again then
 * (its channel's reading then waits for the engine's own next one); and, with the channel's reading too, for Check
 * again ('codexSpendRead' { fresh: true }). bannerOf() turns it into the banner: once the provider says the limit is reached, "<provider>
 * spending limit reached" with Check again; else, of a finite limit, at 70% and at 85% used, "You’re approaching the
 * <provider> spending limit" with Dismiss.
 *
 * Dismiss ('codexSpendDismiss' { key, threshold }) puts the warning away for its channel, provider, limit and billing
 * period until a higher threshold is crossed, in every Codex page of the window, each of which is told at once; it is
 * kept while the extension runs, as Codex's page keeps it while it is open.
 *
 * The page hears 'codexSpend' { banner } (bannerOf()'s, or null) each time it changes.
 *
 * createCodexSpend({ conversation, engine, post, log }) returns { ready(), onMessage(msg), dispose() }: ready() once the
 * page has loaded, onMessage() true for a message it took.
 */
const REACHED_POLL_MS = 60e3;
/* The thresholds of the warning, the highest first, as Codex's page warns at them. */
const THRESHOLDS = Object.freeze([85, 70]);
/* How many dismissed warnings are kept. */
const DISMISSED_KEPT = 50;
const messageOf = (e) => String((e && e.message) || e || 'unknown error');
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');

/* The highest threshold dismissed for each warning's key, for every page of the window. */
const dismissed = new Map();
/* The pages open now, each as its function that sends its banner again. */
const pages = new Set();

/*
 * The banner for `spend` (providerSpend()'s), as Codex's page decides it: { kind: 'reached', name, resetsAt } once the
 * provider says the limit is reached; { kind: 'warning', name, resetsAt, threshold, key } at 70% or 85% used of a
 * finite limit, unless that threshold or a higher one was dismissed for its key (`gone`); null otherwise. The key is
 * the channel's, the provider's, the limit's and the billing period's (its reset), resetsAt is in epoch milliseconds.
 */
function bannerOf(spend, channel = '', gone = dismissed) {
  if (!spend || typeof spend !== 'object') return null;
  const name = str(spend.name) || str(spend.provider) || 'model provider';
  const resetsAt = Number.isFinite(spend.resetsAt) && spend.resetsAt > 0 ? spend.resetsAt : 0;
  if (spend.reached === true) return { kind: 'reached', name, resetsAt };
  if (spend.unlimited === true) return null;
  const used = Number(spend.usedPercent);
  const threshold = THRESHOLDS.find((t) => used >= t) || null;
  if (!threshold) return null;
  const key = JSON.stringify([String(channel || ''), str(spend.provider), str(spend.limit, 80), resetsAt]);
  const was = gone.get(key);
  if (was !== undefined && was >= threshold) return null;
  return { kind: 'warning', name, resetsAt, threshold, key };
}

function createCodexSpend({ conversation, engine, post, log = () => {} } = {}) {
  const sid = () => String((conversation && conversation.id) || '');
  const codex = () => { try { const e = engine(); return e && typeof e === 'object' ? e : null; } catch (_) { return null; } };
  const say = (msg) => { try { post(msg); } catch (_) { /* the page has gone */ } };
  let shown;
  let last = null;
  let disposed = false;
  let seq = 0;
  let poll = null;
  let offConv = null;

  function setPoll(on) {
    if (on && !poll && !disposed) {
      poll = setInterval(() => read({ fresh: true }), REACHED_POLL_MS);
      if (typeof poll.unref === 'function') poll.unref();
    } else if (!on && poll) { clearInterval(poll); poll = null; }
  }
  function show(spend, channel) {
    if (disposed) return;
    last = { spend, channel };
    const banner = bannerOf(spend, channel);
    setPoll(!!banner && banner.kind === 'reached');
    const key = JSON.stringify(banner);
    if (key === shown) return;
    shown = key;
    say({ type: 'codexSpend', banner });
  }
  /* `how` is { fresh?, channelFresh? } as providerSpend() takes them. */
  async function read(how = {}) {
    const e = codex();
    if (disposed || !e || typeof e.providerSpend !== 'function') return;
    const mine = ++seq;
    let r = null;
    try { r = await e.providerSpend({ sessionId: sid(), ...(how.fresh ? { fresh: true } : {}), ...(how.channelFresh ? { channelFresh: true } : {}) }); } catch (err) { log(`provider spend of ${sid()}: ${messageOf(err)}`); return; }
    if (mine === seq) show(r && r.spend, r && r.channel);
  }
  /* Another page dismissed a warning, which may be this page's. */
  const again = () => { if (last) show(last.spend, last.channel); };
  function follow() {
    if (offConv || !conversation || typeof conversation.on !== 'function') return;
    try {
      const o = conversation.on((ev) => { if (ev && ev.type === 'turnEnd') read({ fresh: true }); });
      offConv = typeof o === 'function' ? o : o && typeof o.dispose === 'function' ? () => o.dispose() : null;
    } catch (_) { offConv = null; }
  }
  pages.add(again);

  return {
    ready() { follow(); shown = undefined; read(); },
    onMessage(msg) {
      if (!msg || disposed) return false;
      if (msg.type === 'codexSpendRead') { read(msg.fresh === true ? { fresh: true, channelFresh: true } : {}); return true; }
      if (msg.type === 'codexSpendDismiss') {
        const key = str(msg.key, 2000);
        const threshold = Number(msg.threshold);
        if (key && THRESHOLDS.includes(threshold) && !(dismissed.get(key) >= threshold)) {
          dismissed.delete(key);
          dismissed.set(key, threshold);
          if (dismissed.size > DISMISSED_KEPT) dismissed.delete(dismissed.keys().next().value);
        }
        for (const p of [...pages]) p();
        return true;
      }
      return false;
    },
    dispose() {
      disposed = true;
      pages.delete(again);
      setPoll(false);
      if (offConv) { try { offConv(); } catch (_) { /* gone */ } offConv = null; }
    },
  };
}

module.exports = { createCodexSpend, bannerOf, THRESHOLDS, REACHED_POLL_MS };
