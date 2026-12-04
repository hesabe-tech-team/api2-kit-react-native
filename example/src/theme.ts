import { useColorScheme } from 'react-native';

/** The demo's colours, for light and dark mode. */
export interface Theme {
  readonly background: string;
  readonly cell: string;
  readonly label: string;
  readonly secondaryLabel: string;
  readonly separator: string;
  readonly tint: string;
  readonly destructive: string;
  readonly fill: string;
}

const light: Theme = {
  background: '#F2F2F7',
  cell: '#FFFFFF',
  label: '#000000',
  secondaryLabel: 'rgba(60, 60, 67, 0.6)',
  separator: 'rgba(60, 60, 67, 0.29)',
  tint: '#007AFF',
  destructive: '#FF3B30',
  fill: 'rgba(120, 120, 128, 0.16)',
};

const dark: Theme = {
  background: '#000000',
  cell: '#1C1C1E',
  label: '#FFFFFF',
  secondaryLabel: 'rgba(235, 235, 245, 0.6)',
  separator: 'rgba(84, 84, 88, 0.6)',
  tint: '#0A84FF',
  destructive: '#FF453A',
  fill: 'rgba(120, 120, 128, 0.32)',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}
