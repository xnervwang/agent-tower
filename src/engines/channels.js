// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Channels: the ways one engine's program can be started, from the setting `<section>.<engine id>.channels`. Each is
 * { name, program, args, env }: the program to start (empty for the one the engine finds itself), arguments put
 * before the engine's own, and environment variables over the extension's. A
 * channel can be a program an organization provides, the same program with an argument that picks an AWS profile,
 * the official program with Amazon Bedrock variables (CLAUDE_CODE_USE_BEDROCK, AWS_PROFILE, AWS_REGION), or the
 * official program signed in to its own account. The first channel is the default for new conversations.
 */

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/*
 * The channels a setting's value gives, each { name, program, args, env }, and the entries it left out with why
 * (`skipped`). A value that gives none yields one channel named `label` that starts the engine's own program.
 */
function normalizeChannels(value, label) {
  const out = [];
  const skipped = [];
  const seen = new Set();
  for (const [i, c] of (Array.isArray(value) ? value : []).entries()) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) { skipped.push(`entry ${i + 1} is not an object`); continue; }
    const name = typeof c.name === 'string' ? c.name.trim() : '';
    if (!name) { skipped.push(`entry ${i + 1} has no name`); continue; }
    if (seen.has(name)) { skipped.push(`${name} is named twice`); continue; }
    if (c.program !== undefined && typeof c.program !== 'string') { skipped.push(`${name}: program is not a string`); continue; }
    if (c.args !== undefined && !(Array.isArray(c.args) && c.args.every((a) => typeof a === 'string'))) { skipped.push(`${name}: args is not a list of strings`); continue; }
    const env = {};
    let bad = '';
    if (c.env !== undefined) {
      if (!c.env || typeof c.env !== 'object' || Array.isArray(c.env)) bad = 'env is not an object';
      else for (const [k, v] of Object.entries(c.env)) { if (NAME.test(k) && typeof v === 'string') env[k] = v; else bad = `env has ${k}, whose name or value is not usable`; }
    }
    if (bad) { skipped.push(`${name}: ${bad}`); continue; }
    seen.add(name);
    out.push({ name, program: (c.program || '').trim(), args: (c.args || []).slice(), env });
  }
  if (!out.length) out.push({ name: label, program: '', args: [], env: {} });
  return { channels: out, skipped };
}

/* The channel called `name`, or the default one. */
function pick(channels, name) {
  return (name && channels.find((c) => c.name === name)) || channels[0];
}

/*
 * What to start for a channel: { command, args, env }. `program` is the engine's own program, used when the channel
 * names none; `args` the engine's arguments, which come after the channel's; `baseEnv` the extension's environment.
 */
function launchOf(channel, { program, args = [], baseEnv = process.env } = {}) {
  const command = channel.program || program;
  if (!command) return null;
  return { command, args: [...channel.args, ...args], env: { ...baseEnv, ...channel.env } };
}

/*
 * deps: vscode, section (the settings prefix), engine ({ id, label }), log(line). Reads the setting
 * `<section>.<engine id>.channels` each time.
 */
function createChannels({ vscode, section, engine, log = () => {} }) {
  let said = '';
  const key = `${engine.id}.channels`;
  const read = () => {
    const { channels, skipped } = normalizeChannels(vscode.workspace.getConfiguration(section).get(key), engine.label);
    const note = skipped.join('; ');
    if (note && note !== said) log(`${section}.${key}: left out ${note}`);
    said = note;
    return channels;
  };
  return {
    channels: read,
    onDidChangeChannels(fn) {
      return vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(`${section}.${key}`)) fn(); });
    },
  };
}

module.exports = { normalizeChannels, pick, launchOf, createChannels };
