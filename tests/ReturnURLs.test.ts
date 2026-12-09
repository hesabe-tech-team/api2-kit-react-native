import { ReturnURLs } from '../src/core';

// What counts as a return URL: scheme, host, port and path, as the iOS SDK compares
// them. These go past the ported test in HesabeTests.test.ts.

test('a custom scheme matches with an authority', () => {
  const urls = new ReturnURLs('myapp://hesabe/return');
  expect(urls.matches('myapp://hesabe/return')).toBe(true);
  expect(urls.matches('myapp://hesabe/return?data=9e5a')).toBe(true);
  expect(urls.matches('myapp://hesabe/returned')).toBe(false);
  expect(urls.matches('otherapp://hesabe/return')).toBe(false);
});

test('a custom scheme matches without an authority', () => {
  const urls = new ReturnURLs('myapp:/return');
  expect(urls.matches('myapp:/return?data=9e5a')).toBe(true);
  expect(urls.matches('myapp:/return#done')).toBe(true);
  // After `//` the same word is a host, and the path is empty.
  expect(urls.matches('myapp://return')).toBe(false);
  expect(urls.matches('myapp:/returned')).toBe(false);
});

test('the scheme and the host are compared without their case', () => {
  const urls = new ReturnURLs('https://Example.com/hesabe/return');
  expect(urls.matches('HTTPS://EXAMPLE.COM/hesabe/return')).toBe(true);
  // A path keeps its case.
  expect(urls.matches('https://example.com/Hesabe/Return')).toBe(false);
});

test('a percent-encoded path matches its decoded form', () => {
  const urls = new ReturnURLs('https://example.com/hesabe/return page');
  expect(urls.matches('https://example.com/hesabe/return%20page?data=9e5a')).toBe(true);
  expect(
    new ReturnURLs('https://example.com/hesabe/%72eturn').matches(
      'https://example.com/hesabe/return',
    ),
  ).toBe(true);
});

test('a trailing slash changes nothing', () => {
  const urls = new ReturnURLs('https://example.com/hesabe/return');
  expect(urls.matches('https://example.com/hesabe/return/')).toBe(true);
  expect(new ReturnURLs('https://example.com').matches('https://example.com/')).toBe(true);
  expect(new ReturnURLs('https://example.com/').matches('https://example.com?data=9e5a')).toBe(
    true,
  );
});

test('a look-alike host does not match', () => {
  const urls = new ReturnURLs('https://example.com/hesabe/return');
  expect(urls.matches('https://example.com.evil.example/hesabe/return')).toBe(false);
  expect(urls.matches('https://evil-example.com/hesabe/return')).toBe(false);
  expect(urls.matches('https://example.com@evil.example/hesabe/return')).toBe(false);
  expect(urls.matches('https://evil.example/hesabe/return?https://example.com/hesabe/return')).toBe(
    false,
  );
  expect(urls.matches('https://example.com:8443/hesabe/return')).toBe(false);
  expect(urls.matches('http://example.com/hesabe/return')).toBe(false);
});
