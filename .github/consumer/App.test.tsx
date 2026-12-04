// The consumer app's Jest test: a screen with the SDK's sheet in it renders under the
// app's own Jest, with the additions in `jest.config.js` and `jest.setup.js`.
import { HesabeCheckoutSheet } from '@hesabe-pay/react-native';
import ReactTestRenderer from 'react-test-renderer';

import App from '../App';

test('the app renders with the checkout sheet in it', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(<App />);
  });
  expect(renderer?.root.findAllByType(HesabeCheckoutSheet)).toHaveLength(1);
  expect(JSON.stringify(renderer?.toJSON())).toContain('Pay');
});
