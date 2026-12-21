import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { View } from 'react-native';
import { AppShell } from './ui';

const EmbeddedWorkspace = createContext(false);
export const useWorkspaceEmbedded = () => useContext(EmbeddedWorkspace);
export function WorkspacePanel({ children }: { children: ReactNode }) {
  return <EmbeddedWorkspace.Provider value={true}>{children}</EmbeddedWorkspace.Provider>;
}
export function WorkspaceFrame(props: ComponentProps<typeof AppShell>) {
  const embedded = useContext(EmbeddedWorkspace);
  return embedded ? (
    <View style={{ gap: 16, minWidth: 0 }}>{props.children}</View>
  ) : (
    <AppShell {...props} />
  );
}
