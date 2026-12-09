import type { ReactElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { ReturnURLs, type HesabeConfiguration } from '../src/core';
import { fixture, type Answer } from './support';
import { WebView } from './stubs/WebView';

// What the tests of the sheet and of the Apple Pay button share: Hesabe answered from
// fixtures, a clock the test moves, and the stand-in web view's props.

export const configuration: HesabeConfiguration = {
  environment: 'sandbox',
  returnURLs: new ReturnURLs('https://example.com/hesabe/return'),
  applePayPageURL: 'https://example.com/apple-pay.html',
};

/** The token of the session in the `checkout-details` fixture. */
export const token = '84221700000000000000000000002';

export const paid: Answer = [200, fixture('enquiry-paid')];
export const notFound: Answer = [404, fixture('enquiry-not-found')];

/** Hesabe as the tests answer it. Change `details` and `lookups` at any time. */
export interface FakeHesabe {
  /** The answer to `checkout-details`. */
  details: Answer;
  /** The answers to the lookups, in order. The last one repeats. */
  lookups: Answer[];
  /** Every address asked for, in order. */
  readonly requests: string[];
  /** How many times each kind of request was made. */
  count(path: 'checkout-details' | 'transaction/enquire'): number;
}

/** Replaces `fetch` with Hesabe answered from fixtures. */
export function fakeHesabe(): FakeHesabe {
  const hesabe: FakeHesabe = {
    details: [200, fixture('checkout-details')],
    lookups: [notFound],
    requests: [],
    count: (path) => hesabe.requests.filter((url) => url.includes(`/api/${path}`)).length,
  };
  let lookups = 0;
  globalThis.fetch = ((url: string) => {
    hesabe.requests.push(url);
    let answer = hesabe.details;
    if (url.includes('/api/transaction/enquire/')) {
      answer = hesabe.lookups[Math.min(lookups, hesabe.lookups.length - 1)] ?? notFound;
      lookups += 1;
    }
    const [status, body] = answer;
    return Promise.resolve({ status, text: () => Promise.resolve(body) });
  }) as unknown as typeof fetch;
  return hesabe;
}

/**
 * Timers the test moves. `setImmediate` stays real: React's `act` waits on it, and
 * would wait for ever on a faked one.
 */
export function withTestClock(): void {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  });
  afterEach(() => {
    jest.useRealTimers();
  });
}

/** Lets `milliseconds` pass, with every effect and promise that follows from it. */
export async function wait(milliseconds = 0): Promise<void> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(milliseconds);
  });
}

/** Renders `element` and lets its first effects and requests finish. */
export async function mount(element: ReactElement): Promise<ReactTestRenderer> {
  let renderer: ReactTestRenderer | undefined;
  act(() => {
    renderer = create(element);
  });
  await wait();
  if (!renderer) throw new Error('nothing was rendered');
  return renderer;
}

/** Renders the same tree again with other props. */
export async function update(renderer: ReactTestRenderer, element: ReactElement): Promise<void> {
  act(() => {
    renderer.update(element);
  });
  await wait();
}

/** The props the SDK gave the web view: the test calls them as the page would. */
export interface PageProps {
  readonly source: { readonly uri: string };
  readonly [name: string]: unknown;
  onShouldStartLoadWithRequest(request: { url: string; isTopFrame?: boolean }): boolean;
  onLoadStart(event: PageEvent): void;
  onLoadProgress(event: { nativeEvent: { url: string; progress: number } }): void;
  onLoad(event: PageEvent): void;
  onError(event: {
    preventDefault(): void;
    nativeEvent: { url: string; description: string };
  }): void;
  onHttpError(event: { nativeEvent: { url: string; statusCode: number } }): void;
}

interface PageEvent {
  nativeEvent: { url: string };
}

/** The web view on screen, or `undefined` when there is none. */
export function page(renderer: ReactTestRenderer): PageProps | undefined {
  return renderer.root.findAllByType(WebView)[0]?.props as PageProps | undefined;
}

/** The web view on screen. */
export function openPage(renderer: ReactTestRenderer): PageProps {
  const props = page(renderer);
  if (!props) throw new Error('no web view is on screen');
  return props;
}

/** Plays a page that finished loading, and lets the sheet lift its loader. */
export async function load(renderer: ReactTestRenderer, url: string): Promise<void> {
  act(() => {
    openPage(renderer).onLoad({ nativeEvent: { url } });
  });
  await wait(50);
}

/** Every piece of text on screen, in order. */
export function texts(renderer: ReactTestRenderer): string[] {
  const found: string[] = [];
  const visit = (node: unknown): void => {
    if (typeof node === 'string') found.push(node);
    else if (Array.isArray(node)) node.forEach(visit);
    else if (node !== null && typeof node === 'object' && 'children' in node) visit(node.children);
  };
  visit(renderer.toJSON());
  return found;
}
