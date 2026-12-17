// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The information box's rows (src/host/info-rows.js), the six Claude Code Plus's box has: Session, Process, Project,
 * Transcripts, On disk and Token mode, a row with nothing to say left out. An OpenCode conversation's box also has a
 * Version row after Process, as OpenCode Agent Plus's box named the OpenCode running.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { engineRows, openCodeRows } = require('../../src/host/info-rows');

const pairs = (rows) => rows.map((r) => [r.label, r.value]);

test("a Claude Code conversation's rows, from its engine's Program, Version, Process, Transcripts and On disk", () => {
  const own = [{ label: 'Program', value: '/bin/claude (Claude Code 2.1.347)' }, { label: 'Version', value: '2.1.347' },
    { label: 'Process', value: 'pid 77316' }, { label: 'Transcripts', value: '/h/.claude/projects/-w' }, { label: 'On disk', value: '161 KB' }];
  assert.deepEqual(pairs(engineRows({ id: 's-1', cwd: '/w', own, mode: 'All features' })), [
    ['Session', 's-1'], ['Process', '77316'], ['Project', '/w'], ['Transcripts', '/h/.claude/projects/-w'], ['On disk', '161 KB'], ['Token mode', 'All features']]);
});

test("a Codex conversation's rows: its rollout is where its transcripts are kept; model, context, tokens, account and plan rows are left to their own places", () => {
  const own = [{ label: 'Process', value: '4100' }, { label: 'Rollout', value: '/h/.codex/sessions/r.jsonl' }, { label: 'On disk', value: '12 KB' },
    { label: 'Model', value: 'gpt-5.5 high' }, { label: 'Context', value: '1 of 2 (50%)' }, { label: 'Tokens', value: '3 (2 in, 1 out)' },
    { label: 'Work plan', value: 'injected 2 times' }, { label: 'Account', value: 'a@b' }];
  assert.deepEqual(pairs(engineRows({ id: 'th-1', cwd: '/w', own, mode: 'All features' })), [
    ['Session', 'th-1'], ['Process', '4100'], ['Project', '/w'], ['Transcripts', '/h/.codex/sessions/r.jsonl'], ['On disk', '12 KB'], ['Token mode', 'All features']]);
});

test('a program not running, a transcript not written yet, and no size: the process says so, the size row is left out', () => {
  const own = [{ label: 'Process', value: 'not running' }, { label: 'Transcripts', value: 'none yet' }, { label: 'On disk', value: 'nothing yet' }];
  assert.deepEqual(pairs(engineRows({ id: 's-2', cwd: '/w', own, mode: 'All features' })), [
    ['Session', 's-2'], ['Process', 'none running'], ['Project', '/w'], ['Transcripts', 'none yet'], ['Token mode', 'All features']]);
  assert.deepEqual(pairs(engineRows({ id: 's-3', cwd: '/w', own: [{ label: 'Rollout', value: 'not written yet' }], mode: 'All features' })), [
    ['Session', 's-3'], ['Process', 'unknown'], ['Project', '/w'], ['Transcripts', 'not written yet'], ['Token mode', 'All features']], 'an engine that names no process');
});

test("an engine whose info() failed keeps its Details row; no folder and no token mode leave their rows out", () => {
  assert.deepEqual(pairs(engineRows({ id: 's-4', cwd: '', own: [{ label: 'Details', value: 'unknown: gone' }], mode: '' })), [
    ['Session', 's-4'], ['Process', 'unknown'], ['Details', 'unknown: gone']]);
  assert.deepEqual(pairs(engineRows({ id: 's-5', cwd: '/w', own: null, mode: 'All features' })), [
    ['Session', 's-5'], ['Process', 'unknown'], ['Project', '/w'], ['Token mode', 'All features']]);
});

test("an OpenCode conversation's rows: the acp process and the version of the OpenCode running it, and the session database for its transcripts; no size of its own", () => {
  assert.deepEqual(pairs(openCodeRows({ id: 'ses_1', cwd: '/w', pid: 812, version: '1.14.39', db: '/h/.local/share/opencode/opencode.db', mode: 'All features' })), [
    ['Session', 'ses_1'], ['Process', '812'], ['Version', '1.14.39'], ['Project', '/w'], ['Transcripts', '/h/.local/share/opencode/opencode.db'], ['Token mode', 'All features']]);
  assert.deepEqual(pairs(openCodeRows({ id: 'ses_2', cwd: '/w', pid: 0, version: '', db: 'not named by OpenCode', mode: 'All features' })), [
    ['Session', 'ses_2'], ['Process', 'none running'], ['Project', '/w'], ['Transcripts', 'not named by OpenCode'], ['Token mode', 'All features']], 'OpenCode not running in this window: no version to name');
});

test('no Version row for Claude Code or Codex: Show Status names their program and its version', () => {
  const own = [{ label: 'Version', value: '2.1.347' }, { label: 'Process', value: 'pid 1' }];
  assert.equal(engineRows({ id: 's-6', cwd: '/w', own, mode: 'All features' }).some((r) => r.label === 'Version'), false);
});
