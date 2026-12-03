import test from 'node:test';
import assert from 'node:assert/strict';
import { createFormJobs } from '../server/services/forms/formJobs.js';

function harness(generate) {
  const calls = { reserved: 0, committed: 0, released: 0 };
  const jobs = createFormJobs({
    generate,
    reserve: () => { calls.reserved += 1; return { ok: true, reservationId: 'r' }; },
    commit: () => { calls.committed += 1; },
    release: () => { calls.released += 1; },
    maxConcurrent: 1, maxDurationMs: 250,
  });
  return { calls, jobs };
}
const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 10));

test('job ownership, completion and quota commitment', async () => {
  const { jobs, calls } = harness(async () => ({ title: 'Demo', questions: [] }));
  const opened = jobs.start({ request: {}, visitorId: 'user1', ip: '127.0.0.1' });
  assert.equal(opened.ok, true);
  assert.equal(jobs.get({ id: opened.job.jobId, visitorId: 'stranger' }), null);
  assert.equal(jobs.cancel({ id: opened.job.jobId, visitorId: 'stranger' }), false);
  await nextTurn();
  const result = jobs.get({ id: opened.job.jobId, visitorId: 'user1' });
  assert.equal(result.status, 'completed');
  assert.equal(result.form.title, 'Demo');
  assert.equal(calls.committed, 1);
  assert.equal(calls.released, 0);
});

test('cancelling releases quota and does not commit it', async () => {
  const { jobs, calls } = harness(() => new Promise(() => {}));
  const opened = jobs.start({ request: {}, visitorId: 'owner', ip: '127.0.0.1' });
  assert.equal(jobs.cancel({ id: opened.job.jobId, visitorId: 'owner' }), true);
  await nextTurn();
  const result = jobs.get({ id: opened.job.jobId, visitorId: 'owner' });
  assert.equal(result.status, 'cancelled');
  assert.equal(calls.released, 1);
  assert.equal(calls.committed, 0);
});

test('rate limiting and concurrency prevent excess jobs', () => {
  const { jobs } = harness(() => new Promise(() => {}));
  const first = jobs.start({ request: {}, visitorId: 'owner', ip: '127.0.0.1' });
  assert.equal(first.ok, true);
  assert.equal(jobs.start({ request: {}, visitorId: 'owner', ip: '127.0.0.1' }).status, 409);
  assert.equal(jobs.start({ request: {}, visitorId: 'another', ip: '127.0.0.1' }).status, 503);
  jobs.cancel({ id: first.job.jobId, visitorId: 'owner' });
});
