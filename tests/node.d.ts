// The few pieces of Node the tests use to read fixtures. Node's own type package is
// left out: its `fetch` and `AbortSignal` disagree with React Native's.
declare module 'fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
}

declare module 'path' {
  export function join(...parts: string[]): string;
}

declare const __dirname: string;

declare const Buffer: {
  from(text: string, encoding: 'utf8'): { toString(encoding: 'base64'): string };
};
