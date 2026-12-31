import type { TextStyle } from 'react-native';
import { Platform } from 'react-native';

export type ThemeMode = 'light' | 'dark';

export const palettes = {
  light: {
    canvas: '#FFFFFF',
    canvasSoft: '#F5F6F9',
    panel: '#FFFFFF',
    panelStrong: '#1C2D5D',
    border: '#D8DBE3',
    controlBorder: '#6C768B',
    brand: '#1C2D5D',
    brandStrong: '#F20014',
    accent: '#C60012',
    text: '#1C2D5D',
    muted: '#53607B',
    link: '#355A9A',
    danger: '#AF0010',
    success: '#17643A',
    successSoft: '#E7F3EB',
    warning: '#795000',
    warningSoft: '#FFF3D6',
    info: '#1C2D5D',
    white: '#FFFFFF',
    black: '#000000',
    navy: '#1C2D5D',
    red: '#F20014',
    action: '#C60012',
    gray: '#C8C9CB',
    topbar: '#FFFFFF',
  },
  dark: {
    canvas: '#000000',
    canvasSoft: '#0C1224',
    panel: '#101A33',
    panelStrong: '#1C2D5D',
    border: '#33405B',
    controlBorder: '#7887A6',
    brand: '#F20014',
    brandStrong: '#F20014',
    accent: '#FF6977',
    text: '#FFFFFF',
    muted: '#C8C9CB',
    link: '#C8D6FF',
    danger: '#FF6977',
    success: '#9CE5B5',
    successSoft: '#142D23',
    warning: '#F5D48A',
    warningSoft: '#302817',
    info: '#FFFFFF',
    white: '#FFFFFF',
    black: '#000000',
    navy: '#1C2D5D',
    red: '#F20014',
    action: '#C60012',
    gray: '#C8C9CB',
    topbar: '#0C1224',
  },
} as const;

type ColorToken = keyof (typeof palettes)['light'];

const token = (name: ColorToken): string =>
  Platform.OS === 'web'
    ? `var(--bf-${name.replace(/[A-Z]/gu, (value) => `-${value.toLowerCase()}`)}, ${palettes.dark[name]})`
    : palettes.dark[name];

// - Resolve web tokens at paint time so existing style sheets follow the theme
export const colors = Object.fromEntries(
  (Object.keys(palettes.light) as ColorToken[]).map((name) => [name, token(name)]),
) as { readonly [Name in ColorToken]: string };

export const radii = { sm: 4, md: 8, lg: 12, pill: 999 } as const;
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const controls = {
  compact: { minHeight: 44, fontSize: 14, paddingHorizontal: 12 },
  default: { minHeight: 48, fontSize: 16, paddingHorizontal: 16 },
} as const;
export const fonts = { body: 'Inter', display: 'BarlowCondensed' } as const;
export const motion = { feedback: 150, content: 200, panel: 250 } as const;

export const heading: TextStyle = {
  color: colors.text,
  fontFamily: fonts.display,
  fontWeight: '700',
  letterSpacing: 0.2,
};
