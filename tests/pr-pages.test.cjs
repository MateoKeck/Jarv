'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readPulls, joinPullPage } = require('../ui/pulls.js');

const repo = 'example/review';
function page(first, count, total, cursor) {
  const nodes = Array.from({ length: count }, (_, i) => ({
    number: first + i,
    title: 'Example ' + (first + i),
    headRefOid: (first + i).toString(16).padStart(40, '0'),
  }));
  const pageInfo = { hasNextPage: cursor !== null, endCursor: cursor };
  const pullRequests = { totalCount: total, nodes, pageInfo };
  return { data: { repository: { nameWithOwner: repo, pullRequests } } };
}
function begin(total) {
  return { repo, expanded: true, at: 1234, ...readPulls(page(1, 60, total, 'A+/_='), repo, true) };
}

test('an older page adds distinct PRs without changing prior commits or their check time', () => {
  const newest = page(1, 60, 63, 'A');
  const pr = newest.data.repository.pullRequests.nodes[0];
  const bot = {
    name: 'CodeRabbit',
    status: 'COMPLETED',
    conclusion: 'SUCCESS',
    title: 'Finished',
    checkSuite: { app: { slug: 'coderabbitai' } },
  };
  const statusCheckRollup = { state: 'SUCCESS', contexts: { totalCount: 1, nodes: [bot] } };
  pr.commits = { nodes: [{ commit: { oid: pr.headRefOid, statusCheckRollup } }] };
  const first = { repo, expanded: true, at: 1234, ...readPulls(newest, repo, true) };
  const before = { ...first.rows[0], checks: first.rows[0].checks.map((check) => ({ ...check })) };
  assert.equal(before.head, pr.headRefOid);
  assert.deepEqual(before.checks, [{ name: 'CodeRabbit', result: 'success' }]);
  assert.equal(before.review, 'Finished');
  const last = joinPullPage(first, page(61, 3, 63, null));
  assert.equal(last.rows.length, 63);
  assert.equal(last.rows[0], first.rows[0]);
  assert.deepEqual(last.rows[0], before);
  assert.equal(last.rows.at(-1).number, 63);
  assert.equal(last.rows.at(-1).review, 'No verified bot check');
  assert.equal(first.rows.length, 60);
  assert.equal({ ...first, ...last }.at, 1234);
  assert.equal(last.next, null);
});

test('inconsistent pages fail without replacing any displayed checks', () => {
  const first = begin(124);
  const foreign = page(61, 60, 124, 'B');
  foreign.data.repository.nameWithOwner = 'other/repo';
  const incomplete = page(61, 60, 124, 'B');
  delete incomplete.data.repository.pullRequests.pageInfo;
  const repeated = page(61, 60, 124, 'B');
  repeated.data.repository.pullRequests.nodes[2].number = 61;
  const before = JSON.stringify(first);
  for (const response of [
    foreign,
    incomplete,
    repeated,
    page(60, 60, 124, 'B'),
    page(61, 61, 124, 'B'),
    page(61, 0, 124, 'B'),
    page(61, 60, 125, 'B'),
    page(61, 60, 124, first.next),
    page(61, 60, 124, null),
  ]) {
    assert.throws(() => joinPullPage(first, response));
  }
  assert.equal(JSON.stringify(first), before);
});

test('extra pages require explicit expansion, bounded cursors and room in the list', () => {
  const state = begin(250);
  for (const invalid of ['', 'x'.repeat(1025), 'a b', 'cursor\n', 'ÿ', undefined, 123])
    assert.throws(() => joinPullPage(state, page(61, 60, 250, invalid)));
  const next = page(61, 60, 250, 'B');
  assert.throws(() => joinPullPage({ ...state, expanded: false }, next));
  assert.throws(() => joinPullPage({ ...state, next: null }, next));
  for (const start of [61, 121, 181])
    Object.assign(state, joinPullPage(state, page(start, 60, 250, 'page' + start)));
  assert.equal(state.rows.length, 240);
  assert.throws(() => joinPullPage(state, page(241, 10, 250, null)));
});
