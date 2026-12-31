import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useThemeColors } from '@/providers/theme-provider';
import { ActionButton, Card, useUiStyles } from './ui';

export interface MessageActionsProps {
  label: string;
  onAction: (action: 'report' | 'mute') => void;
}

export function MessageActions({ label, onAction }: MessageActionsProps) {
  const [open, setOpen] = useState(false);
  const colors = useThemeColors();
  const ui = useUiStyles();
  const choose = (action: 'report' | 'mute') => {
    setOpen(false);
    onAction(action);
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text accessible={false} style={{ color: colors.muted, fontSize: 24 }}>
          ⋯
        </Text>
      </Pressable>
      <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#0006' }}>
          <Pressable
            accessible={false}
            onPress={() => setOpen(false)}
            style={{ position: 'absolute', inset: 0 }}
          />
          <Card style={{ gap: 12, width: '100%', maxWidth: 320, alignSelf: 'center' }}>
            <Text accessibilityRole="header" style={ui.label}>
              {label}
            </Text>
            <ActionButton label="Report" variant="secondary" onPress={() => choose('report')} />
            <ActionButton label="Mute" variant="secondary" onPress={() => choose('mute')} />
            <ActionButton label="Cancel" variant="ghost" onPress={() => setOpen(false)} />
          </Card>
        </View>
      </Modal>
    </>
  );
}
