import type { ReactNode } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useThemeColors } from '@/providers/theme-provider';
import { useUiStyles } from './ui';

export function TabList<Value extends string>({
  id,
  label,
  options,
  selected,
  onChange,
}: {
  id: string;
  label: string;
  options: readonly { value: Value; label: string }[];
  selected: Value;
  onChange: (value: Value) => void;
}) {
  const colors = useThemeColors();
  const ui = useUiStyles();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        marginBottom: 16,
      }}
    >
      {options.map((option) => (
        <Pressable
          key={option.value}
          id={`${id}-tab-${option.value}`}
          accessibilityRole="tab"
          aria-selected={selected === option.value}
          aria-controls={`${id}-panel`}
          accessibilityState={{ selected: selected === option.value }}
          tabIndex={Platform.OS === 'web' ? (selected === option.value ? 0 : -1) : undefined}
          onPress={() => onChange(option.value)}
          style={{
            minHeight: 48,
            paddingHorizontal: 16,
            justifyContent: 'center',
            borderBottomWidth: 3,
            borderBottomColor: selected === option.value ? colors.action : 'transparent',
          }}
        >
          <Text style={[ui.label, { fontWeight: selected === option.value ? '700' : '500' }]}>
            {option.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function TabPanel({
  id,
  selected,
  children,
}: {
  id: string;
  selected: string;
  children: ReactNode;
}) {
  return (
    <View
      id={`${id}-panel`}
      role="tabpanel"
      aria-labelledby={`${id}-tab-${selected}`}
      style={{ minWidth: 0 }}
    >
      {children}
    </View>
  );
}
