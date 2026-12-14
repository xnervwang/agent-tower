// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the chat page draws what is an agent's own (the view model's `other` items, src/ui/view-model.js), the asides it
 * folds to a line (a hook's feedback, a notice Agent Tower sent), and the answers a permission request offers beyond the
 * common three. Logic only, no DOM: the tests require it, and the page loads it as window.ChatOwn before chat.js.
 *
 * An other row is drawn as a tool call is: a name, then the rest of its line in grey, a dot for its state, and a body
 * that opens to its text and its detail. Two kinds are drawn as Codex's own page draws them (otherStyle): a plan Codex
 * proposes is a card of its Markdown, and the start of a code review is a line across the log, with the prompt Codex
 * wrote for the review folded under it when the event carries it as its text. The kinds below are Codex's names
 * (src/engines/codex/native.js). commandEnd() says how a finished command's row ends.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatOwn = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* Kinds whose title is a message of its own, with no name in front: the row's name says what it is. */
  const NAMED = Object.freeze({
    warning: 'Warning',
    guardianWarning: 'Warning',
    'modelProvider/authRecoveryStarted': 'Signing in',
    'modelProvider/authRecoveryCompleted': 'Signing in',
  });
  /* Kinds drawn with the warning colour. */
  const WARN = new Set(['warning', 'guardianWarning', 'autoApprovalReview/strictReviewRequired', 'model/rerouted']);
  /* Kinds whose text is Markdown the agent wrote for the user: a proposed plan, questions in a reply. */
  const MARKDOWN = new Set(['plan', 'agentMessage']);
  /* Kinds open from the start, as they ask something of the user or are read at once. */
  const OPEN = new Set(['plan', 'agentMessage']);
  /* A name in front of ': ' is the row's name when it is no longer than this. */
  const NAME_MAX = 48;
  /* Keys 1 to 9 answer a request, so it offers at most nine. */
  const MAX_CHOICES = 9;

  const line = (s) => String(s == null ? '' : s).split('\n').map((l) => l.trim()).find(Boolean) || '';

  /* { name, summary, warn } of an other row: `name` in the tool name's place and `summary` after it. A whole turn's diff
     leaves its counts to the change label, which colours them. */
  function otherHead(item) {
    const it = item && typeof item === 'object' ? item : {};
    const kind = String(it.otherKind || '');
    const title = line(it.title) || kind || 'Event';
    const warn = WARN.has(kind);
    if (NAMED[kind]) return { name: NAMED[kind], summary: title, warn };
    if (kind === 'turn/diff/updated' && it.change) return { name: title.replace(/\s*\(\+\d+ -\d+\)$/, ''), summary: '', warn };
    const cut = title.indexOf(': ');
    if (cut > 0 && cut <= NAME_MAX) return { name: title.slice(0, cut), summary: title.slice(cut + 2), warn };
    return { name: title, summary: '', warn };
  }

  /* Whether the row's text is drawn as Markdown rather than as it is. */
  const otherMarkdown = (item) => !!item && MARKDOWN.has(String(item.otherKind || ''));
  /* Whether the row starts open. */
  const otherOpens = (item) => !!item && OPEN.has(String(item.otherKind || '')) && !!otherText(item);
  /* The text opening the row shows: none when it only repeats the title, as a warning's does. */
  const otherText = (item) => {
    const text = item && typeof item.text === 'string' ? item.text : '';
    return text.trim() && text.trim() !== String((item && item.title) || '').trim() ? text : '';
  };
  /* Whether opening the row shows anything. A whole turn's diff shows its change, which names its files, so its
     detail (the same files with their counts) is left out. */
  const otherDetail = (item) => (item && item.detail && !item.change ? String(item.detail) : '');
  const otherHasBody = (item) => !!item && !!(otherText(item) || otherDetail(item) || item.change);

  /* The answers a request offers in the agent's order, [{ id, label, description }], or null for the common three. */
  function choicesOf(req) {
    const list = req && Array.isArray(req.choices) ? req.choices : null;
    if (!list) return null;
    const out = [];
    for (const c of list) {
      if (!c || typeof c.id !== 'string' || !c.id || out.some((x) => x.id === c.id)) continue;
      const label = line(c.label) || c.id;
      out.push({ id: c.id, label, description: typeof c.description === 'string' ? line(c.description) : '' });
      if (out.length === MAX_CHOICES) break;
    }
    return out.length ? out : null;
  }

  /* How an other row is drawn: 'raw' for raw reasoning, folded as Thinking is; 'plan' for a plan Codex proposes, a card
     of its Markdown; 'review' for the start of a code review, which its end replaces, a line across the log; 'row' for
     any other, a row as a tool call's. */
  const STYLES = Object.freeze({ reasoning: 'raw', plan: 'plan', enteredReviewMode: 'review', exitedReviewMode: 'review' });
  const otherStyle = (item) => STYLES[String((item && item.otherKind) || '')] || 'row';

  /* The words of a plan's card: its title, and a word while Codex still writes it. */
  function planHead(item) {
    return { title: 'Plan', state: item && item.state === 'running' ? 'Writing…' : item && item.state === 'aborted' ? 'Stopped' : '' };
  }

  /* The words of a review's line: what is reviewed, as the title Codex's start of a review gives it ("Code review:
     current changes"), and `prompt`, the review's instructions when the event carries them as its text. */
  function reviewLine(item) {
    const title = line(item && item.title);
    const m = /^Code review(?::\s*(.*))?$/.exec(title);
    const target = m ? (m[1] || '').trim() : title;
    const state = item && item.state;
    const label = state === 'error' ? 'Code review failed' : state === 'aborted' ? 'Code review stopped' : 'Code review';
    const prompt = item && typeof item.text === 'string' && item.text.trim() ? item.text.trim() : '';
    return { label: target ? `${label}: ${target}` : label, prompt, promptLine: prompt ? `Review prompt: ${line(prompt)}` : '' };
  }

  /* The label of the answer a settled request took, '' when it took one of the common three. */
  function choiceWords(req, choice) {
    const list = choicesOf(req);
    const c = list && typeof choice === 'string' ? list.find((x) => x.id === choice) : null;
    return c ? c.label : '';
  }

  /* The line a folded aside shows: its label, then its first line. */
  function asideLine(item) {
    const first = line(item && item.text);
    const label = String((item && item.label) || 'Note');
    return first ? `${label}: ${first.length > 200 ? `${first.slice(0, 200)}…` : first}` : label;
  }

  /* What a command's row says when it has ended, as Codex's own page closes its command card: `noOutput` for one that
     printed nothing, whose OUT box then says so, and `success` for one that ended well. `agent` is the page's agent
     label, `shell` whether the call runs a command; the other agents' panels say neither, so their pages do not. */
  const COMMAND_END_AGENTS = new Set(['Codex']);
  function commandEnd(agent, shell, state, result) {
    const own = COMMAND_END_AGENTS.has(String(agent || '')) && shell === true;
    const ended = state === 'done' || state === 'error';
    return { noOutput: own && ended && !String(result || '').trim(), success: own && state === 'done' };
  }

  /* The image a call made, by the path its result gives first: Codex's image generation saves the image and names its
     path ('' for any other call, one still running or failed, or a result that names no image file). */
  const IMAGE_FILE = /^(?:\/|[A-Za-z]:[\\/]|file:\/\/).+\.(?:png|jpe?g|gif|webp)$/i;
  function generatedImage(name, state, result) {
    if (String(name || '') !== 'imageGeneration' || state !== 'done') return '';
    const first = String(result || '').split('\n').map((l) => l.trim()).find(Boolean) || '';
    return IMAGE_FILE.test(first) ? first : '';
  }

  return { otherHead, otherMarkdown, otherOpens, otherHasBody, otherText, otherDetail, choicesOf, choiceWords, asideLine, commandEnd, generatedImage, otherStyle, planHead, reviewLine, MAX_CHOICES };
}));
