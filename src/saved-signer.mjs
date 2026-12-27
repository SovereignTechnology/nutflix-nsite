// Sign through a SAVED signer connection instead of a fresh bunker:// link (`--signer <alias>`).
//
// Two commands of a program called `nostr-signer` on PATH, which holds the connection:
//   nostr-signer pubkey <alias> --json      prints {"pubkey":"<64 hex>", ...}
//   nostr-signer sign <alias> --lines       one unsigned event per line in, one signed event per line out
// This process never sees the connection's credential. What comes back is checked by publish.mjs
// exactly as a bunker's answer is (template, key, signature), so the program is not trusted.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { clearTimeout, setTimeout } from 'node:timers';

import { ConfigError } from './config.mjs';
import { clean } from './util.mjs';

export const SAVED_TIMEOUT_MS = 90_000;
const ALIAS = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const MAX_STDERR = 2000;

export const isAlias = (s) => ALIAS.test(String(s ?? ''));

/** A running `nostr-signer …`: next() gives its next stdout line, write() sends it one. */
function start(program, args, timeoutMs) {
  const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  let ended = false;
  let failure;
  const lines = [];
  const waiting = [];
  const why = () => {
    if (failure !== undefined) return `cannot run ${program} (${failure})`;
    const last = stderr.trim().split('\n').at(-1) ?? '';
    return last === '' ? `${program} stopped without an answer` : clean(last, 300);
  };
  const finish = () => {
    ended = true;
    for (const w of waiting.splice(0)) w.reject(new ConfigError(`the saved signer failed: ${why()}`));
  };
  child.on('error', (e) => {
    failure = clean(e.code ?? 'error', 40);
    finish();
  });
  child.stdin.on('error', () => undefined); // it exited: the reader reports why
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (c) => {
    stderr = (stderr + c).slice(-MAX_STDERR);
  });
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (l) => {
    const w = waiting.shift();
    if (w === undefined) lines.push(l);
    else w.resolve(l);
  });
  child.on('close', finish);
  return {
    write: (text) => child.stdin.write(text),
    end: () => child.stdin.end(),
    kill: () => {
      if (!ended) child.kill('SIGKILL');
    },
    next: () =>
      new Promise((resolve, reject) => {
        if (lines.length > 0) return resolve(lines.shift());
        if (ended) return reject(new ConfigError(`the saved signer failed: ${why()}`));
        const entry = {};
        const timer = setTimeout(() => {
          waiting.splice(waiting.indexOf(entry), 1);
          reject(new ConfigError(`the saved signer gave no answer in ${String(timeoutMs / 1000)} s`));
        }, timeoutMs);
        entry.resolve = (l) => (clearTimeout(timer), resolve(l));
        entry.reject = (e) => (clearTimeout(timer), reject(e));
        waiting.push(entry);
        return undefined;
      }),
    stop: () =>
      new Promise((resolve) => {
        if (ended) return resolve();
        const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
        child.once('close', () => (clearTimeout(timer), resolve()));
        child.stdin.end();
        return undefined;
      }),
  };
}

const parse = (line, what) => {
  try {
    return JSON.parse(line);
  } catch {
    throw new ConfigError(`the saved signer's ${what} is not JSON`);
  }
};

/** As connectBunker: { getPublicKey, signEvent, close }, over the saved connection `alias`. */
export function connectSaved(alias, { program = 'nostr-signer', timeoutMs = SAVED_TIMEOUT_MS } = {}) {
  if (!isAlias(alias)) throw new ConfigError('--signer takes the name of a saved connection');
  let session;
  return {
    getPublicKey: async () => {
      const p = start(program, ['pubkey', alias, '--json'], timeoutMs);
      try {
        p.end();
        const pk = parse(await p.next(), 'answer')?.pubkey;
        if (typeof pk !== 'string' || !/^[0-9a-f]{64}$/.test(pk)) throw new ConfigError('the saved signer named no public key');
        return pk;
      } finally {
        await p.stop();
      }
    },
    signEvent: async (template) => {
      session ??= start(program, ['sign', alias, '--lines'], timeoutMs);
      try {
        session.write(`${JSON.stringify(template)}\n`);
        return parse(await session.next(), 'event');
      } catch (e) {
        // A timed-out/desynced child may still answer the old request after we stop waiting.
        // Poison the session: kill it and let the next signEvent start a fresh one.
        session.kill();
        await session.stop();
        session = undefined;
        throw e;
      }
    },
    close: async () => {
      await session?.stop();
    },
  };
}
