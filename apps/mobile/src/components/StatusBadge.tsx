import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import type { SessionStatus } from '@studyhall/shared';
import { theme } from '../theme';

interface StatusBadgeProps {
  status: SessionStatus;
  style?: ViewStyle;
}

const STATUS_CONFIG: Record<
  SessionStatus,
  { label: string; backgroundColor: string; textColor: string }
> = {
  confirmed: {
    label: 'Confirmed',
    backgroundColor: '#DCFCE7',
    textColor: theme.colors.success,
  },
  pending_tutor_confirmation: {
    label: 'Pending',
    backgroundColor: '#FEF3C7',
    textColor: theme.colors.warning,
  },
  cancelled: {
    label: 'Cancelled',
    backgroundColor: '#FEE2E2',
    textColor: theme.colors.error,
  },
  in_progress: {
    label: 'In Progress',
    backgroundColor: theme.colors.sectionBg,
    textColor: theme.colors.primary,
  },
  completed: {
    label: 'Completed',
    backgroundColor: '#F5F6F9',
    textColor: theme.colors.textSecondary,
  },
};

export function StatusBadge({ status, style }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status];

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: config.backgroundColor },
        style,
      ]}
    >
      <Text style={[styles.label, { color: config.textColor }]}>
        {config.label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.borderRadius.pill,
    alignSelf: 'flex-start',
  },
  label: {
    ...theme.typography.caption,
    fontWeight: '600',
  },
});
