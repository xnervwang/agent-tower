// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The name a Claude Code page's model button gives a model of the program's list, as the Claude Code panel's button
 * gives it. The list's Default is named by the model the program resolves it to (its initialize answer's
 * resolvedModel), so the button reads "Opus 5.5" and not "Default", whether no model was picked or Default was picked
 * from the menu. A model whose name is its family alone ("Sonnet", "Opus (1M context)") is named the same way. Any
 * other model, and one whose resolved model is not a Claude model of a known family, keeps the name the page gives it.
 *
 *   pillName(model)        model is a row of the page's list ({ id: 'claude/<value>', name, resolvedModel }): the
 *                          button's name for it, or '' to leave the row's own name
 *   fromId(id, fallback)   a Claude model's id by its family and version, "Opus 5.5", with " Fast" for a fast model
 *                          and " (1M)" for one with the [1m] mark; `fallback` for an id that names no such model
 *   defaultFor(list, id)   the list's Default, when it resolves to the model of id `id` the conversation runs: the
 *                          row the button names that model by
 *   switchName(model, id, said)
 *                          the name the log's line on a switch of model gives the Default, as the Claude Code panel's
 *                          line gives it: the model the program's line on the switch (`said`, "Set model to
 *                          claude-opus-5-5") says it set, else the one the list resolves it to. `model` is the row
 *                          switched to, `id` the model the switch named ('default' while no row of the list names it);
 *                          '' for any other model, which keeps its row's name
 *
 * No DOM, so the tests can require it. The pages load it as window.ClaudeModelName.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeModelName = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const FAMILIES = Object.freeze(['opus', 'sonnet', 'haiku', 'fable']);
  /* The geographies a Bedrock inference profile's id may start with, before "anthropic.". */
  const GEOS = Object.freeze(['us', 'eu', 'apac', 'jp', 'au', 'us-gov', 'global']);
  const LONG = /\[1m\]$/i;
  const LONG_WORDS = /\s*\(1M context\)$/i;
  /* What may follow a model's version in its id and still name that model: a date, a version of the profile, fast. */
  const PLAIN_TAIL = /^(?:-fast|-latest)?(?:-v\d{1,3}@\d{8}|[-@]\d{8})?(?:-v\d{1,3}(?::\d{1,3})?)?$/;
  const DATED_FAST = /^[-@]\d{8}-fast$/;

  /* The family, version and what follows them in `id`, a model's id with any provider prefix and mark, or null. */
  function headOf(id) {
    let t = String(id).trim().toLowerCase();
    if (!t || /\s/.test(t)) return null;
    t = t.replace(/\[[12]m\]$/, '');
    const slash = t.lastIndexOf('/');
    if (slash >= 0) t = t.slice(slash + 1);
    const vendor = /^(?:([a-z-]+)\.)?anthropic\.(claude-.*)$/.exec(t);
    if (vendor) {
      if (vendor[1] !== undefined && !GEOS.includes(vendor[1])) return null;
      t = vendor[2];
    }
    let m = /^claude-([a-z]+)-(\d{1,2})(?!\d)(?:-(\d{1,2})(?!\d))?/.exec(t);
    let head = m ? { family: m[1], major: Number(m[2]), minor: m[3], versionFirst: false, base: m[0] } : null;
    if (!head) {
      m = /^claude-(\d{1,2})(?!\d)(?:-(\d{1,2})(?!\d))?-([a-z]+)/.exec(t);
      head = m ? { family: m[3], major: Number(m[1]), minor: m[2], versionFirst: true, base: m[0] } : null;
    }
    if (!head) return null;
    const tail = t.slice(head.base.length);
    if (tail && !/^[-@]/.test(tail)) return null;
    return { ...head, tail };
  }

  /* The family, version and whether it is fast of the Claude model `id` names, or null. An id that does not start with
     the model's name may hold it after a separator ("eu.anthropic.claude-…", a profile's ARN). */
  function modelOf(id) {
    const t = String(id || '').trim().toLowerCase();
    if (/\s/.test(t)) return null;
    let s = t, head = headOf(s);
    if (!head) {
      const at = t.indexOf('claude-');
      if (at <= 0 || /[a-z0-9]/.test(t[at - 1])) return null;
      s = t.slice(at);
      head = headOf(s);
    }
    if (!head) return null;
    const datedFast = DATED_FAST.test(head.tail);
    if ((!PLAIN_TAIL.test(head.tail) && !datedFast) || head.versionFirst || !FAMILIES.includes(head.family)) return null;
    const after = s.slice(s.lastIndexOf(head.base) + head.base.length);
    return { family: head.family, version: head.minor !== undefined ? `${head.major}.${Number(head.minor)}` : `${head.major}`,
      fast: datedFast || /-fast(?![a-z0-9])/.test(after) };
  }

  function fromId(id, fallback = '', { oneMillion = false } = {}) {
    if (!id) return fallback;
    const long = oneMillion || LONG.test(String(id));
    const m = modelOf(String(id).replace(LONG, ''));
    if (!m) return fallback;
    return `${m.family[0].toUpperCase()}${m.family.slice(1)} ${m.version}${m.fast ? ' Fast' : ''}${long ? ' (1M)' : ''}`;
  }

  /* The first family whose name `s` holds. */
  const familyIn = (s) => FAMILIES.find((f) => String(s || '').includes(f));
  /* Whether `name` is family `family`'s name with at most a version, 1m or fast after it: "Sonnet", "Opus 5.5". */
  function namesFamily(name, family) {
    const words = String(name).split(/\s+/);
    return !!words[0] && words[0].toLowerCase() === family && words.slice(1).every((w) => /^(?:[\d.]+|1m|fast)$/i.test(w));
  }
  const valueOf = (model) => String((model && model.id) || '').replace(/^claude\//, '');
  const resolvedOf = (model) => (model && typeof model.resolvedModel === 'string' ? model.resolvedModel : '');

  function pillName(model) {
    if (!model) return '';
    const value = valueOf(model), name = String(model.name || ''), resolved = resolvedOf(model);
    const family = familyIn(resolved) || familyIn(value);
    if (value !== 'default' && (!family || !namesFamily(name.replace(LONG_WORDS, ''), family))) return '';
    return fromId(resolved, '', { oneMillion: LONG_WORDS.test(name) });
  }

  function defaultFor(list, id) {
    const run = String(id || '').replace(/^claude\//, '');
    if (!run) return null;
    const bare = (s) => s.replace(/\[[^\]]*\]$/, '');
    const d = (Array.isArray(list) ? list : []).find((m) => m && valueOf(m) === 'default');
    const resolved = resolvedOf(d);
    return resolved && (resolved === run || bare(resolved) === bare(run)) ? d : null;
  }

  /* The model the program's line on a /model names, with or without its code marks: "Set model to `claude-opus-5-5`". */
  const SET_TO = /^Set model to `?([^\s`]+)/;
  function switchName(model, id, said) {
    const to = model ? valueOf(model) : String(id || '').replace(/^claude\//, '');
    if (to !== 'default') return '';
    const set = SET_TO.exec(String(said || '').trim());
    return (set && fromId(set[1], '')) || pillName(model);
  }

  return { pillName, fromId, defaultFor, switchName };
}));
