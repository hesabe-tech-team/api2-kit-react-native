// The app CI builds after installing the SDK from Git: the README's quick start, in an
// app made with the React Native Community CLI. It proves that the package installs,
// type-checks under an app's own compiler settings, renders in the app's own Jest test
// and bundles from `node_modules`.
import {
  HesabeCheckoutSheet,
  HesabeSession,
  PaymentMethod,
  ReturnURLs,
  type HesabeConfiguration,
  type PaymentResult,
} from '@hesabe-pay/react-native';
import { HesabeClient } from '@hesabe-pay/react-native/core';
import { useEffect, useState, type ReactElement } from 'react';
import { Button, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const configuration: HesabeConfiguration = {
  environment: 'sandbox',
  returnURLs: new ReturnURLs('https://example.com/hesabe/return'),
};

const client = new HesabeClient(configuration.environment);

export default function App(): ReactElement {
  const [session, setSession] = useState<HesabeSession | null>(null);
  const [result, setResult] = useState<PaymentResult['kind'] | undefined>(undefined);

  // A payment the customer never came back from is settled at the next launch.
  useEffect(() => {
    void client.recoverPayments();
  }, []);

  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <Button
          title="Pay"
          // Your server creates the session and answers with `response.data`.
          onPress={() => setSession(new HesabeSession('9e5a960d'))}
        />
        <Text>{result}</Text>
      </View>
      <HesabeCheckoutSheet
        session={session}
        configuration={configuration}
        methods={[PaymentMethod.knet, PaymentMethod.card]}
        onResult={(ended) => {
          setSession(null);
          setResult(ended.kind);
        }}
      />
    </SafeAreaProvider>
  );
}
