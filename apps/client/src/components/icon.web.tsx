import type { IconProps } from './icon';

const paths: Record<IconProps['name'], string> = {
  flex: 'm12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6',
  bench: 'M3 9h18v5H3zM5 14v7M19 14v7M5 3v6M19 3v6',
  home: 'M3 10 12 3l9 7M5 9v12h5v-7h4v7h5V9',
  players: 'M3 5h18M3 12h18M3 19h18M8 3v4M8 10v4M8 17v4',
  notifications: 'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3M10 21h4',
  account: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a8 8 0 0 1 16 0v2',
  hockey: 'M17 3 8 18H3v3h7L20 4M15 21h6',
  basketball:
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M2 12h20M12 2v20M5 5c7 0 14 7 14 14M19 5C12 5 5 12 5 19',
  volleyball:
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 2v10l9 5M12 12l-9 5M7 3l5 9M22 12H12M7 21l5-9',
};

export function Icon({ name, color = 'currentColor', size = 20 }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
    >
      <path d={paths[name]} />
    </svg>
  );
}
