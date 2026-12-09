import { StatusBar } from 'expo-status-bar';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CheckoutView } from './src/CheckoutView';

export default function App(): ReactElement {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <CheckoutView />
    </SafeAreaProvider>
  );
}
