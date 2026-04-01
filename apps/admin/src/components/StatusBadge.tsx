interface StatusBadgeProps {
  status: string;
}

const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  active: { bg: '#d1fae5', color: '#065f46' },
  inactive: { bg: '#f3f4f6', color: '#374151' },
  suspended: { bg: '#fee2e2', color: '#991b1b' },
  pending_review: { bg: '#fef3c7', color: '#92400e' },
  bg_check_in_progress: { bg: '#dbeafe', color: '#1e40af' },
  rejected: { bg: '#fee2e2', color: '#991b1b' },
  pending_tutor_confirmation: { bg: '#fef3c7', color: '#92400e' },
  confirmed: { bg: '#d1fae5', color: '#065f46' },
  in_progress: { bg: '#dbeafe', color: '#1e40af' },
  completed: { bg: '#e0e7ff', color: '#3730a3' },
  cancelled: { bg: '#f3f4f6', color: '#6b7280' },
  paid: { bg: '#d1fae5', color: '#065f46' },
  pending: { bg: '#fef3c7', color: '#92400e' },
  failed: { bg: '#fee2e2', color: '#991b1b' },
  platform: { bg: '#e0e7ff', color: '#3730a3' },
  split: { bg: '#d1fae5', color: '#065f46' },
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const colors = STATUS_COLORS[status] ?? { bg: '#f3f4f6', color: '#374151' };
  const label = status.replace(/_/g, ' ');

  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 10px',
        borderRadius: '12px',
        fontSize: '12px',
        fontWeight: 600,
        textTransform: 'capitalize',
        backgroundColor: colors.bg,
        color: colors.color,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </span>
  );
}
