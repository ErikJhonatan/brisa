import { heroui } from '@heroui/react';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}', './node_modules/@heroui/**/theme/dist/**/*.{js,ts,jsx,tsx}'],
  theme: { extend: {} },
  plugins: [heroui({ themes: {
    light: { colors: {
      background: '#FFF8F3', foreground: '#382B43',
      primary: { DEFAULT: '#755896', foreground: '#FFFFFF' },
      secondary: { DEFAULT: '#F0E5F8', foreground: '#755896' },
      focus: '#755896',
    } },
    dark: { colors: {
      background: '#211925', foreground: '#F4EBF4',
      primary: { DEFAULT: '#CBB0E6', foreground: '#2C2038' },
      secondary: { DEFAULT: '#372A45', foreground: '#CBB0E6' },
      focus: '#CBB0E6',
    } },
  } })],
};
