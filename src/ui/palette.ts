import { useColorScheme } from 'react-native';

/** The colours the sheet draws with, for light and dark mode. */
export interface Palette {
  readonly background: string;
  readonly groupedBackground: string;
  readonly cell: string;
  readonly label: string;
  readonly secondaryLabel: string;
  readonly separator: string;
  readonly tint: string;
  readonly fill: string;
  readonly success: string;
  readonly warning: string;
}

const light: Palette = {
  background: '#FFFFFF',
  groupedBackground: '#F2F2F7',
  cell: '#FFFFFF',
  label: '#000000',
  secondaryLabel: 'rgba(60, 60, 67, 0.6)',
  separator: 'rgba(60, 60, 67, 0.29)',
  tint: '#007AFF',
  fill: 'rgba(120, 120, 128, 0.16)',
  success: '#34C759',
  warning: '#FF9500',
};

const dark: Palette = {
  background: '#1C1C1E',
  groupedBackground: '#1C1C1E',
  cell: '#2C2C2E',
  label: '#FFFFFF',
  secondaryLabel: 'rgba(235, 235, 245, 0.6)',
  separator: 'rgba(84, 84, 88, 0.6)',
  tint: '#0A84FF',
  fill: 'rgba(120, 120, 128, 0.32)',
  success: '#30D158',
  warning: '#FF9F0A',
};

/** The palette for the device's current appearance. */
export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}
