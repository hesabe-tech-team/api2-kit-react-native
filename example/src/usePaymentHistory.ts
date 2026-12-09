import { useCallback, useEffect, useRef, useState } from 'react';

import { PaymentHistory, type PaymentRecord } from './PaymentRecord';

/** The payment history as a screen uses it: the records, and the ways to change them. */
export interface History {
  readonly records: readonly PaymentRecord[];
  /** The record as it is now, which a step that waited on a server must read again. */
  readonly find: (id: string) => PaymentRecord | undefined;
  readonly add: (record: PaymentRecord) => void;
  /** Changes one record in place. Nothing happens when it is no longer kept. */
  readonly update: (id: string, change: (record: PaymentRecord) => PaymentRecord) => void;
  readonly clear: () => void;
}

/** Keeps the payment history on screen and on the device. */
export function usePaymentHistory(): History {
  const [records, setRecords] = useState<readonly PaymentRecord[]>([]);
  // The newest list, for steps that finish after the render that started them.
  const newest = useRef(records);

  const change = useCallback(
    (next: (records: readonly PaymentRecord[]) => readonly PaymentRecord[]) => {
      newest.current = next(newest.current).slice(0, PaymentHistory.limit);
      setRecords(newest.current);
      void PaymentHistory.save(newest.current);
    },
    [],
  );

  useEffect(() => {
    // A result can arrive before the stored list has been read. It stays first.
    void PaymentHistory.load().then((stored) => {
      change((shown) => [
        ...shown,
        ...stored.filter((record) => !shown.some((one) => one.id === record.id)),
      ]);
    });
  }, [change]);

  const find = useCallback((id: string) => newest.current.find((record) => record.id === id), []);
  const add = useCallback(
    (record: PaymentRecord) => change((shown) => [record, ...shown]),
    [change],
  );
  const update = useCallback(
    (id: string, alter: (record: PaymentRecord) => PaymentRecord) =>
      change((shown) => shown.map((record) => (record.id === id ? alter(record) : record))),
    [change],
  );
  const clear = useCallback(() => change(() => []), [change]);

  return { records, find, add, update, clear };
}
