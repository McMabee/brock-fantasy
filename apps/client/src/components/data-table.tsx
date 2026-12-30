import type { ReactNode } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { useThemeColors } from '@/providers/theme-provider';
import { useUiStyles } from './ui';

export function DataTable({
  label,
  columns,
  rows,
  centered = false,
}: {
  label: string;
  columns: readonly { label: string; width?: number; align?: 'left' | 'center' | 'right' }[];
  rows: readonly { id: string; cells: readonly ReactNode[] }[];
  centered?: boolean;
}) {
  const colors = useThemeColors();
  const ui = useUiStyles();
  const tableWidth = columns.reduce((sum, col) => sum + (col.width ?? 130), 0);
  if (Platform.OS === 'web')
    return (
      <div
        role="region"
        tabIndex={0}
        aria-label={label}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '100%',
          minWidth: 0,
          overflowX: 'auto',
          overscrollBehaviorX: 'contain',
        }}
      >
        <table
          aria-label={label}
          style={{
            marginInline: 'auto',
            width: centered ? tableWidth : '100%',
            minWidth: tableWidth,
            borderCollapse: 'collapse',
            color: colors.text,
            fontFamily: 'Inter',
            fontSize: 15,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <caption
            style={{
              position: 'absolute',
              width: 1,
              height: 1,
              overflow: 'hidden',
              clipPath: 'inset(50%)',
            }}
          >
            {label}
          </caption>
          <thead>
            <tr>
              {columns.map((col) => (
                <th
                  key={col.label}
                  scope="col"
                  style={{
                    minWidth: col.width ?? 130,
                    padding: '12px 10px',
                    textAlign: col.align ?? 'left',
                    whiteSpace: 'nowrap',
                    fontSize: 13,
                    borderBottom: `1px solid ${colors.border}`,
                  }}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                {row.cells.map((cell, index) => (
                  <td
                    key={index}
                    style={{
                      padding: '14px 10px',
                      verticalAlign: 'top',
                      textAlign: columns[index]?.align ?? 'left',
                      borderBottom: `1px solid ${colors.border}`,
                    }}
                  >
                    {typeof cell === 'string' || typeof cell === 'number' ? cell : (cell ?? '—')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <ScrollView
      horizontal
      accessibilityLabel={label}
      style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}
    >
      <View>
        <View style={{ flexDirection: 'row' }}>
          {columns.map((col) => (
            <Text key={col.label} style={[ui.label, { width: col.width ?? 130, padding: 10 }]}>
              {col.label}
            </Text>
          ))}
        </View>
        {rows.map((row) => (
          <View key={row.id} style={{ flexDirection: 'row' }}>
            {row.cells.map((cell, index) => (
              <View key={index} style={{ width: columns[index]?.width ?? 130, padding: 10 }}>
                {typeof cell === 'string' || typeof cell === 'number' ? (
                  <Text style={ui.body}>{cell}</Text>
                ) : (
                  cell
                )}
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
