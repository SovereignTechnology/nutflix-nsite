import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { connectSaved, isAlias } from '../src/saved-signer.mjs';
import { run } from '../src/publish.mjs';

/** A stand-in `nostr-signer`: `body` is its program, with argv in `a` and a line reader `each`. */
function program(body) {
  const f = join(mkdtempSync(join(tmpdir(), 'saved-')), 'nostr-signer');
  writeFileSync(
    f,
    `#!${process.execPath}
const a = process.argv.slice(2);
const each = (fn) => require('node:readline').createInterface({ input: process.stdin }).on('line', fn);
${body}
`,
  );
  chmodSync(f, 0o755);
  return f;
}
const PK = 'ab'.repeat(32);
const good = program(`
if (a.join(' ') === 'pubkey nutflix-nsite --json') console.log(JSON.stringify({ pubkey: '${PK}' }));
else if (a.join(' ') === 'sign nutflix-nsite --lines') { let n = 0; each((l) => console.log(JSON.stringify({ ...JSON.parse(l), n: ++n, pid: process.pid }))); }
else process.exit(3);
`);

test('one key lookup, then every event over one process, in order', async (t) => {
  const s = connectSaved('nutflix-nsite', { program: good, timeoutMs: 10_000 });
  t.after(() => s.close()); // also when an assertion below fails: the child would keep the run alive
  assert.equal(await s.getPublicKey(), PK);
  const one = await s.signEvent({ kind: 24242, content: 'a\nb' });
  const [two, three] = await Promise.all([s.signEvent({ kind: 15128 }), s.signEvent({ kind: 10063 })]);
  assert.deepEqual([one.n, two.n, three.n], [1, 2, 3]);
  assert.equal(one.content, 'a\nb');
  assert.deepEqual([two.kind, three.kind], [15128, 10063]);
  assert.equal(one.pid, three.pid);
  await s.close();
  await s.close();
});

test('its last error line is the reason, cleaned', async (t) => {
  const bad = program("process.stderr.write('noise\\n\\u001b[31mnostr-signer: no usable login\\n'); process.exit(1);");
  const s = connectSaved('x', { program: bad, timeoutMs: 10_000 });
  t.after(() => s.close());
  await assert.rejects(s.getPublicKey(), (e) => /no usable login/.test(e.message) && !e.message.includes('\u001b'));
  await assert.rejects(s.signEvent({ kind: 1 }), /saved signer failed/);
  await assert.rejects(s.signEvent({ kind: 1 }), /saved signer failed/);
  await s.close();
});

test('a missing program, a wrong answer and a silent one are refused', async (t) => {
  await assert.rejects(connectSaved('x', { program: '/nonexistent/nostr-signer', timeoutMs: 5000 }).getPublicKey(), /cannot run/);
  await assert.rejects(connectSaved('x', { program: program("console.log('{}')"), timeoutMs: 10_000 }).getPublicKey(), /no public key/);
  await assert.rejects(connectSaved('x', { program: program("console.log('hi')"), timeoutMs: 10_000 }).getPublicKey(), /not JSON/);
  const mute = connectSaved('x', { program: program('each(() => undefined);'), timeoutMs: 600 });
  t.after(() => mute.close());
  await assert.rejects(mute.signEvent({ kind: 1 }), /no answer/);
});

test('a timed-out signEvent poisons the session: late answer cannot become the next event', async (t) => {
  // First answer lands after the timeout; a restarted child answers the second request at once.
  const slow = program(`
if (a.join(' ') === 'sign nutflix-nsite --lines') {
  each((l) => {
    const ev = JSON.parse(l);
    if (ev.content === 'first') {
      setTimeout(() => console.log(JSON.stringify({ ...ev, late: true, pid: process.pid })), 250);
    } else {
      console.log(JSON.stringify({ ...ev, fresh: true, pid: process.pid }));
    }
  });
}
`);
  const s = connectSaved('nutflix-nsite', { program: slow, timeoutMs: 400 });
  t.after(() => s.close());
  await assert.rejects(s.signEvent({ kind: 1, content: 'first' }), /no answer/);
  await new Promise((r) => setTimeout(r, 300)); // let the old child's late line arrive if it were still alive
  const ev = await s.signEvent({ kind: 15128, content: 'second' });
  assert.equal(ev.kind, 15128);
  assert.equal(ev.content, 'second');
  assert.equal(ev.fresh, true);
  assert.equal(ev.late, undefined);
  await s.close();
});

test('--signer takes a plain name', async () => {
  for (const a of ['', '-x', '--lines', 'a b', 'bunker://x', '../x']) assert.equal(isAlias(a), false);
  assert.equal(isAlias('nutflix-nsite'), true);
  assert.throws(() => connectSaved('--json'), /name of a saved connection/);
  await assert.rejects(run(['--site-tar', 't', '--signer', 'bunker://abc']), (e) => /SECRET/.test(e.message) && !e.message.includes('abc'));
  await assert.rejects(run(['--site-tar', 't', '--signer']), /usage/);
});
