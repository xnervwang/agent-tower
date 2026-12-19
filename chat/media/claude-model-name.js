// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The name a Claude Code page's model button gives a model of the program's list, as the Claude Code panel's button
 * gives it, and the words its model menu gives each row. The list's Default is named by the model the program
 * resolves it to (its initialize answer's
 * resolvedModel), so the button reads "Opus 5.5" and not "Default", whether no model was picked or Default was picked
 * from the menu. A model whose name is its family alone ("Sonnet", "Opus (1M context)") is named the same way. Any
 * other model, and one whose resolved model is not a Claude model of a known family, keeps the name the page gives it.
 * buttonName() gives the button's full words, with those cases handled as in the panel.
 *
 *   pillName(model)        model is a row of the page's list ({ id: 'claude/<value>', name, resolvedModel }): the
 *                          button's name for it, or '' to leave the row's own name
 *   servedName(model, list, served, current)
 *                          the button's name for row `model` of `list` (null for a model the list has no row of)
 *                          once a reply came from another model, as the Claude Code panel's button names it then:
 *                          `served` is { model, on, n }, the model the newest reply came from (its message's model),
 *                          the one the conversation was on then and the reply's count (view-model head().served),
 *                          `current` the one it is on now; '' where the reply leaves the name
 *                          pillName() gives, and once the conversation is on another model than `on`
 *   buttonName(model, list, served, current)
 *                          the button's words for row `model` of `list` (null for a model the list has no row of) while
 *                          the conversation is on model `current`, `served` as servedName takes it: { name, address }.
 *                          `name` is the name servedName() or pillName() gives, else the row's own name ("Default" for
 *                          a Default that resolves to a model of no known family), else, for a model the list has no row
 *                          of, its name by its id or "Other model"; '' while the list has no rows. A row whose model and
 *                          name are a Bedrock profile's ARN is named by the profile's id, or by its family ("Opus") for
 *                          a family's own row; `address` is then the name the button would give it otherwise, which its
 *                          tooltip shows, else ''
 *   cardName(model, list, served, current)
 *                          the name the Agent map's card of the conversation gives row `model` of `list`, as in the
 *                          panel's card: the button's name for the row with no reply counted, except that a profile's
 *                          ARN is named as on the button; '' for no row
 *   menuName(model, list, served, current)
 *                          the name Claude Code's command menu writes beside its Switch model row, as the panel writes
 *                          it: the name of row `model` of `list`, the one the model menu checks (null where it checks
 *                          none), as the menu lists it ("Default"); after a reply from a model of another family than
 *                          the row's (`served` and `current` as servedName takes them), the name of that model; with no
 *                          row, the name of the model the conversation is on by its id, '' for an id that names no
 *                          Claude model
 *   menuRow(model)         the name, line and tooltip ({ name, description, address }) the model menu gives row
 *                          `model`, before menuWords() splits them, as the panel's menu gives them: a row whose model
 *                          is a Bedrock profile's ARN gets the name the button would give it with no other row and no
 *                          reply counted (its family, "Opus", for a family's own row whose name is the ARN, else the
 *                          profile's id), its line has the profile's id for the ARN, or the id after it in brackets
 *                          when a row so named by its family has no ARN in its line, and `address` is its model in
 *                          full; any other row keeps its name and line with '' for `address`, and so does a profile's
 *                          row that none of this changes
 *   menuWords(value, name, description, { shared, promo })
 *                          the row's name and line as the panel's menu splits a line "<head> · <details>": { name, head,
 *                          parts }. A head that is the name, with at most a version after it, goes into the name
 *                          ("Sonnet 5.5"), leaving the details; Default's line, when another row has the same line
 *                          (`shared`), is its head alone; any other head is `head`, which the menu draws in its ink
 *                          before the rest, its " select opus for opus …" said once ("select opus …"). A line with no
 *                          head, or one whose head has a price, is the line as it is. `parts` are strings, with the list
 *                          price `promo` the program gives the row, where there is one, as { struck } before the price
 *                          per million tokens
 *   unlisted(list, id)     whether the conversation runs model `id` (a page list's id) that no row of `list` names, by
 *                          its value or the model it resolves to, the same model by another id included, once the list
 *                          is the program's (its Default resolves to a model): the panel's model menu then checks no
 *                          row. Not for an id with a family's name in it that names no model of that family
 *   servedKey(served)      `served` as one string, '' for none, for the page to tell when it changed and which reply a
 *                          pick left out: a pick, of the row in use too, leaves the reply before it out of the name
 *                          until the next one, as the panel's pick does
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
 *   setName(said)          the name of the model the program's line on a switch (`said`) says it set, by the model's id:
 *                          "Set model to `sonnet (claude-sonnet-5-5)`" and "Set model to us.anthropic.claude-sonnet-5-5"
 *                          are both Sonnet 5.5; '' for a line that names no Claude model of a known family. The page
 *                          names a switch to a model the list has no row of by it, as on a page that drew its log before
 *                          the list came
 *
 * A reply's message names its model the way the provider answered it ("claude-opus-5-5" for a Default that resolves
 * to "us.anthropic.claude-opus-5-5"): a reply from the model the row resolves to keeps the row's name, one from another
 * model names that model, by a row of the list that has its name where there is one.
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

  /* What Claude Code's panel calls a model whose id it cannot read. */
  const UNREAD = 'The previous model';
  /* An id that gives a model's name and its version as "<name>-v<version>", with words after them. */
  const VERSIONED = /^(?:claude-)?([a-z]+)-v(\d+)((?:-[a-z]+)*)/;
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  /* Such a name shown by its first letters only, the rest as stars. */
  const masked = (s) => { const t = cap(s), keep = s.length <= 3 ? 1 : 3; return t.length <= keep ? t : t.slice(0, keep) + '*'.repeat(s.length - keep); };
  const unmarked = (id) => String(id).replace(LONG, '');
  /* Whether ids `a` and `b` name the same Claude model: family, version and fast alike. */
  function sameModel(a, b) {
    const x = modelOf(a), y = modelOf(b);
    return !!x && !!y && x.family === y.family && x.version === y.version && x.fast === y.fast;
  }
  /* A model's id as words: "Opus 4.8", "Opus 4.8 Fast 1M". */
  function idWords(id) {
    const s = String(id || '');
    const long = /\[1m\]/i.test(s) ? '1M' : '';
    const m = modelOf(s);
    if (m) return [`${cap(m.family)} ${m.version}`, m.fast ? 'Fast' : '', long].filter(Boolean).join(' ');
    const v = VERSIONED.exec(s);
    if (v) {
      const words = (v[3] || '').split('-').filter((w) => w && w !== 'prod').map(cap).join(' ');
      return [`${masked(v[1])} ${v[2]}`, words, long].filter(Boolean).join(' ');
    }
    return UNREAD;
  }
  /* The name of model `id` by `rows`: the row listed by that id, else its id as words, else the row of its family
     ("sonnet") when that row has a name of its own. */
  function nameIn(id, rows) {
    const exact = rows.find((r) => r.value === id);
    if (exact && exact.displayName !== undefined) return exact.displayName;
    const own = idWords(id);
    const family = familyIn(id);
    const row = family ? rows.find((r) => r.value === family) : undefined;
    const name = row ? row.displayName.trim() : '';
    if (!row || !name) return own;
    if (own === UNREAD) return name;
    return namesFamily(name, row.value) ? own : name;
  }
  /* The name the panel looks the button's row up by: the picked row's own, unless the reply came from a model of
     another family, when it is the name of that model (or of the row the pick resolves to, where that row is the
     same model under a name of its own). */
  function pickedName(value, served, rows) {
    const row = rows.find((r) => r.value === value);
    const of = familyIn(served), was = familyIn(value);
    if (served && of && !(row && value !== 'default' && was === undefined) && of !== was) {
      const to = row ? rows.find((r) => r.value === row.resolvedModel) : undefined;
      return to && sameModel(to.value, served) && !namesFamily(to.displayName, of) && !to.value.includes(to.displayName) ? to.displayName : nameIn(served, rows);
    }
    const named = served ? nameIn(served, rows) : undefined;
    if (row || named === UNREAD) return row ? row.displayName : undefined;
    return named && idWords(value || '') === `${named} 1M` ? `${named} (1M)` : named;
  }
  /* Whether the reply came from another model of the family `row` resolves to than the one it resolves to, one the
     program does not merely run under another id. */
  function servedOther(row, served, ran) {
    const family = familyIn(row.resolvedModel) || familyIn(row.value);
    return !!served && !!family && familyIn(served) === family && unmarked(served) !== unmarked(row.resolvedModel || '')
      && !(ran === row.resolvedModel && sameModel(served, ran));
  }
  /* The button's name for row `row` of the panel's own rules, with its name in place of any it cannot give. */
  function rowName(row, served, ran) {
    const family = familyIn(row.resolvedModel) || familyIn(row.value);
    if (row.value !== 'default' && (!family || !namesFamily(row.displayName.replace(LONG_WORDS, ''), family))) return row.displayName;
    if (servedOther(row, served, ran)) return fromId(served, row.displayName);
    return fromId(row.resolvedModel, row.displayName, { oneMillion: LONG_WORDS.test(row.displayName) });
  }
  const rowOf = (m) => ({ value: valueOf(m), displayName: String((m && m.name) || ''), resolvedModel: resolvedOf(m) || undefined });

  function servedName(model, list, served, current) {
    /* The page gets the model with the provider's prefix, as a turn names its model. */
    const reply = served && typeof served.model === 'string' ? served.model.trim().replace(/^claude\//, '') : '';
    const now = String(current || '').replace(/^claude\//, '');
    const bare = (id) => String(id || '').replace(/^claude\//, '').replace(/\[[^\]]*\]$/, '');
    /* A reply counts while the conversation is on the model it was on then: a pick since leaves it out. */
    if (!reply || !now || bare(served.on) !== bare(now)) return '';
    const rows = (Array.isArray(list) ? list : []).filter((m) => m && typeof m.id === 'string').map(rowOf);
    /* The model the program runs: the one the conversation is on, the one its Default resolves to for the Default. */
    const def = rows.find((r) => r.value === 'default');
    const run = now === 'default' ? (def && def.resolvedModel) || '' : now;
    /* A model the list has no row of is looked up by its id. */
    if (!model) {
      const looked = pickedName(now, reply, rows);
      const by = looked === undefined ? undefined : rows.find((r) => r.displayName === looked);
      return by ? rowName(by, reply, run) : looked || '';
    }
    const row = rowOf(model);
    const family = familyIn(row.resolvedModel) || familyIn(row.value);
    /* A row of a name of its own keeps it, whatever model replied. */
    if (row.value !== 'default' && family && !namesFamily(row.displayName.replace(LONG_WORDS, ''), family)) return '';
    const looked = pickedName(row.value, reply, rows);
    if (looked === undefined) return '';
    const by = row.displayName === looked ? row : rows.find((r) => r.displayName === looked);
    if (by === row) return servedOther(row, reply, run) ? fromId(reply, row.displayName) : '';
    return by ? rowName(by, reply, run) : looked;
  }

  function menuName(model, list, served, current) {
    const reply = served && typeof served.model === 'string' ? served.model.trim().replace(/^claude\//, '') : '';
    const now = String(current || '').replace(/^claude\//, '');
    const bare = (id) => String(id || '').replace(/^claude\//, '').replace(/\[[^\]]*\]$/, '');
    /* A reply counts only while the conversation is still on the model it was on at that reply, as for the button
       (servedName). */
    const counted = reply && now && bare(served.on) === bare(now) ? reply : '';
    const rows = (Array.isArray(list) ? list : []).filter((m) => m && typeof m.id === 'string').map(rowOf);
    const value = model ? valueOf(model) : now;
    if (!value) return '';
    const named = pickedName(value, counted, rows);
    return named !== undefined ? named : fromId(value, '');
  }

  /* What the panel's button calls a model the program runs that the list has no row of, when its id names no Claude
     model of a known family. */
  const OTHER = 'Other model';
  /* A Bedrock application inference profile's or provisioned model's ARN, up to the profile's own id. */
  const PROFILE_ARN = /^arn:aws[a-z-]*:bedrock:[a-z0-9-]+:\d{12}:(?:application-inference-profile|provisioned-model)\/(?=[a-z0-9]{1,64}(?:\[1[mM]\])?$)/;
  /* For row `row` of `rows`, when its model and its name are both such an ARN, the name the panel gives it: its family
     ("Opus") for a family alias's row whose ARN no other row shares, while no reply came from a model of another family
     (`reply`); else the profile's id. Undefined for any other row. */
  function profileName(row, rows, reply) {
    const model = row.resolvedModel || row.value, own = model.replace(PROFILE_ARN, '');
    if (own === model || unmarked(row.displayName) !== unmarked(model)) return undefined;
    const shared = rows.some((r) => r.value !== row.value && r.value !== 'default' && unmarked(r.resolvedModel || r.value) === unmarked(model));
    return familyIn(row.value) === row.value && (familyIn(reply) || row.value) === row.value && !shared ? cap(row.value) : own;
  }
  /* The newest reply's model when it counts for the name, as in servedName; else ''. */
  function countedReply(served, current) {
    const reply = served && typeof served.model === 'string' ? served.model.trim().replace(/^claude\//, '') : '';
    const bare = (id) => String(id || '').replace(/^claude\//, '').replace(/\[[^\]]*\]$/, '');
    return reply && current && bare(served.on) === bare(current) ? reply : '';
  }
  /* Whether row `row` (rowOf) is of a known family yet named otherwise ("Research profile"), a name the panel keeps
     whatever model replied. */
  function ownName(row) {
    const family = familyIn(row.resolvedModel) || familyIn(row.value);
    return row.value !== 'default' && !!family && !namesFamily(row.displayName.replace(LONG_WORDS, ''), family);
  }

  function buttonName(model, list, served, current) {
    const rows = (Array.isArray(list) ? list : []).filter((m) => m && typeof m.id === 'string').map(rowOf);
    const now = String(current || '').replace(/^claude\//, '');
    const row = model ? rowOf(model) : null;
    const value = row ? row.value : now;
    if (!value || !rows.length) return { name: '', address: '' };
    const named = servedName(model, list, served, current) || pillName(model) || (row ? row.displayName : fromId(now, OTHER));
    /* The row whose name the panel shows: the row itself when it has a name of its own, else the row whose name
       pickedName looks up, which a reply from another model can change. */
    const reply = countedReply(served, current);
    const looked = row && ownName(row) ? row.displayName : pickedName(value, reply, rows);
    const by = looked === undefined ? undefined : row && row.displayName === looked ? row : rows.find((r) => r.displayName === looked);
    const profile = by ? profileName(by, rows, reply) : undefined;
    return profile === undefined ? { name: named, address: '' } : { name: profile, address: named };
  }

  function cardName(model, list, served, current) {
    if (!model) return '';
    const rows = (Array.isArray(list) ? list : []).filter((m) => m && typeof m.id === 'string').map(rowOf);
    const row = rowOf(model);
    const profile = profileName(row, rows, countedReply(served, current));
    return profile === undefined ? rowName(row, '', '') : profile;
  }

  /* A model's id with a profile's ARN cut to the profile's own id. */
  const profileId = (s) => s.replace(PROFILE_ARN, '');
  function menuRow(model) {
    const row = rowOf(model), description = String((model && model.description) || '');
    const plain = { name: row.displayName, description, address: '' };
    const to = row.resolvedModel || row.value;
    if (profileId(to) === to) return plain;
    /* Named as the button names the row with no other row and no reply counted. */
    const name = profileName(row, [], '');
    const arn = unmarked(to);
    const line = description.split(arn).join(profileId(arn));
    const said = name === cap(row.value) && line === description ? `${line} (${profileId(arn)})`.trim() : line;
    if (name === undefined && said === description) return plain;
    return { name: name === undefined ? row.displayName : name, description: said, address: to };
  }

  /* A price per million tokens in a row's line, the one a list price goes before. */
  const PRICE = /\$[\d.]+\/\$[\d.]+ per Mtok/;
  /* Line `text` as parts, with the list price `promo` struck out before its price: strings and { struck }. */
  function priced(text, promo) {
    const t = String(text);
    const m = promo ? PRICE.exec(t) : null;
    return m ? [t.slice(0, m.index), { struck: String(promo) }, ` ${m[0]}${t.slice(m.index + m[0].length)}`] : [t];
  }
  const LONG_TAIL = / (?:\(1M context\)|with 1M context)$/;
  function menuWords(value, name, description, { shared = false, promo } = {}) {
    const n = String(name || ''), d = String(description || '');
    const at = d.indexOf(' \u00b7 ');
    if (at < 0 || d.slice(0, at).includes('$')) return { name: n, head: '', parts: priced(d, promo) };
    const head = d.slice(0, at), rest = d.slice(at), base = n.replace(LONG_TAIL, ''), h = head.replace(LONG_TAIL, '');
    if (h.startsWith(base) && /^(?: [\d.]+)?$/.test(h.slice(base.length))) return { name: n.replace(base, () => h), head: '', parts: priced(rest.slice(3), promo) };
    if (value === 'default' && shared) return { name: n, head: '', parts: priced(head, promo) };
    return { name: n, head, parts: priced(rest.replace(/ select (\S+) for (?=\1 )/, ' select '), promo) };
  }

  function unlisted(list, id) {
    const now = String(id || '').replace(/^claude\//, '');
    const rows = (Array.isArray(list) ? list : []).filter((m) => m && typeof m.id === 'string').map(rowOf);
    const def = rows.find((r) => r.value === 'default');
    /* Not until the list is the program's (its Default resolves), and not for an id with a family's name that names
       none of its models. */
    if (!now || !def || !def.resolvedModel || (familyIn(now) && !headOf(now))) return false;
    const names = (s) => !!s && (unmarked(s) === unmarked(now) || sameModel(s, now));
    return !rows.some((r) => names(r.value) || names(r.resolvedModel));
  }

  /* `served` of servedName() as one string, to tell when it changed: another reply (its count `n`) changes it. */
  const servedKey = (served) => (served && typeof served.model === 'string' && served.model ? `${served.model}\n${served.on || ''}\n${served.n || 0}` : '');

  /* The model the program's line on a /model names, with or without its code marks: "Set model to `claude-opus-5-5`". */
  const SET_TO = /^Set model to `?([^\s`]+)/;
  function switchName(model, id, said) {
    const to = model ? valueOf(model) : String(id || '').replace(/^claude\//, '');
    if (to !== 'default') return '';
    const set = SET_TO.exec(String(said || '').trim());
    return (set && fromId(set[1], '')) || pillName(model);
  }

  /* The model the program's line on a /model names, and the model it runs for it where the line gives that after the
     name it was given: "Set model to `sonnet (claude-sonnet-5-5)`". */
  const SET_AS = /^Set model to `?([^\s`()]+)(?: \(([^\s`()]+)\))?/;
  function setName(said) {
    const set = SET_AS.exec(String(said || '').trim());
    return set ? fromId(set[2] || '', '') || fromId(set[1], '') : '';
  }

  return { pillName, servedName, buttonName, cardName, menuName, menuRow, menuWords, unlisted, servedKey, fromId, defaultFor, switchName, setName, OTHER };
}));
