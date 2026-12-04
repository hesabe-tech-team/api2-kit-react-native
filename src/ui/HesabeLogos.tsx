import { useEffect, useState, type ReactElement } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { PaymentMethod } from '../core';

const fetched = new Set<PaymentMethod>();
const downloads = new Map<PaymentMethod, Promise<boolean>>();

/**
 * Hesabe's logos for payment methods, each on a white badge so it reads the same in
 * light and dark mode. The method list shows them, and your own screens can too, with
 * `HesabeMethodLogo`.
 *
 * A logo is fetched once from `PaymentMethod.logoURL` and kept by React Native's image
 * cache. The request carries nothing about the payment or the customer.
 */
export const HesabeLogos = {
  /** The size of a badge, in points. */
  badgeSize: { width: 46, height: 30 },

  /**
   * Fetches the method's logo. `false` when Hesabe has no logo for the method or it
   * could not be fetched: show the method's name alone. A fetch that failed is tried
   * again the next time the logo is asked for.
   */
  fetch(method: PaymentMethod): Promise<boolean> {
    if (fetched.has(method)) return Promise.resolve(true);

    // Two rows asking for the same logo share one download.
    let download = downloads.get(method);
    if (!download) {
      download = Image.prefetch(PaymentMethod.logoURL(method)).then(
        (found) => {
          if (found) fetched.add(method);
          return found;
        },
        () => false,
      );
      downloads.set(method, download);
      void download.then(() => downloads.delete(method));
    }
    return download;
  },

  /** True when the logo has already been fetched. */
  isFetched(method: PaymentMethod): boolean {
    return fetched.has(method);
  },

  /** Starts fetching the logos of `methods`, so they are there when a list shows them. */
  prefetch(methods: readonly PaymentMethod[]): void {
    for (const method of methods) void HesabeLogos.fetch(method);
  },
} as const;

/**
 * A payment method's logo for your own buttons and rows: the badge the method list
 * shows. It keeps the badge's room while the logo is fetched, and when Hesabe has none.
 */
export function HesabeMethodLogo(props: { readonly method: PaymentMethod }): ReactElement {
  const { method } = props;
  const [shown, setShown] = useState<PaymentMethod | undefined>(
    HesabeLogos.isFetched(method) ? method : undefined,
  );

  useEffect(() => {
    let current = true;
    void HesabeLogos.fetch(method).then((found) => {
      if (current) setShown(found ? method : undefined);
    });
    return () => {
      current = false;
    };
  }, [method]);

  // The method's name is beside it, so a screen reader skips the picture.
  return (
    <View
      style={styles.room}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {shown === method ? (
        // A white rounded tile with the logo fitted inside it. Hesabe's logos come in
        // every size and shape, and several are dark artwork on a clear background.
        <View style={styles.tile}>
          <Image
            source={{ uri: PaymentMethod.logoURL(method) }}
            resizeMode="contain"
            style={styles.logo}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  room: {
    width: HesabeLogos.badgeSize.width,
    height: HesabeLogos.badgeSize.height,
  },
  tile: {
    flex: 1,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: 'rgba(0, 0, 0, 0.15)',
    backgroundColor: '#FFFFFF',
    padding: 4,
  },
  logo: {
    flex: 1,
  },
});
