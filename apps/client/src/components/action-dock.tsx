import type { ReactNode } from 'react';
import { View } from 'react-native';

export function ActionDockProvider({ children }: { children: ReactNode }) {
  return children;
}

export function ActionDockHost() {
  return null;
}

export function ActionDock({ children }: { children: ReactNode }) {
  return <View>{children}</View>;
}
