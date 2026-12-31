import { View } from 'react-native';

export interface IconProps {
  name:
    | 'home'
    | 'players'
    | 'notifications'
    | 'account'
    | 'hockey'
    | 'basketball'
    | 'volleyball'
    | 'flex'
    | 'bench';
  color?: string;
  size?: number;
}

// - Native navigation retains its visible text labels without a web SVG dependency
export function Icon({ size = 20 }: IconProps) {
  return <View accessible={false} style={{ width: size, height: size }} />;
}
