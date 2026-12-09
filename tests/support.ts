import { readFileSync } from 'fs';
import { join } from 'path';

import { HesabeClient, type HesabeStore } from '../src/core';

/** The hex `data` of a session, as the Checkout API answers it. */
export const hex = '9e5a960de9a5c9abb43fad522fab51d1567a51fae68b520666a373cf417c7591';

/** An answer Hesabe gave on the sandbox, as the bytes it sent. */
export function fixture(name: string): string {
  return readFileSync(join(__dirname, 'Fixtures', `${name}.json`), 'utf8');
}

/** One answer: the HTTP status and the body. */
export type Answer = readonly [status: number, body: string];

/**
 * A client whose every request is answered from `answers`, in order. The last answer
 * repeats. The address of each request is added to `log`.
 */
export function client(answers: readonly Answer[], log: string[] = []): HesabeClient {
  return new HesabeClient('sandbox', {
    transport: (request) => {
      log.push(request.url);
      const answer = answers[Math.min(log.length - 1, answers.length - 1)];
      if (!answer) return Promise.reject(new Error('the test gave no answer'));
      return Promise.resolve({ status: answer[0], body: answer[1] });
    },
    pause: () => Promise.resolve(),
  });
}

/** A store that lives as long as the test. */
export function memoryStore(): HesabeStore {
  const items = new Map<string, string>();
  return {
    getItem: (key) => Promise.resolve(items.get(key) ?? null),
    setItem: (key, value) => {
      items.set(key, value);
      return Promise.resolve();
    },
  };
}
