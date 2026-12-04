/**
 * Which Hesabe gateway a session belongs to. A session only works on the gateway
 * that created it.
 */
export type HesabeEnvironment = 'sandbox' | 'production';

export const HesabeEnvironment = {
  sandbox: 'sandbox',
  production: 'production',

  /** The gateway's base URL. */
  baseURL(environment: HesabeEnvironment): string {
    return environment === 'production' ? 'https://api.hesabe.com' : 'https://sandbox.hesabe.com';
  },
} as const;
