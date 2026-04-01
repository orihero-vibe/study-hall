interface PaginationProps {
  page: number;
  total: number;
  limit: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, total, limit, onPageChange }: PaginationProps) {
  const totalPages = Math.ceil(total / limit);
  if (totalPages <= 1) return null;

  const btnStyle = (active: boolean, disabled: boolean): React.CSSProperties => ({
    padding: '6px 12px',
    border: '1px solid #d1d5db',
    borderRadius: '4px',
    cursor: disabled ? 'not-allowed' : 'pointer',
    backgroundColor: active ? '#1d4ed8' : disabled ? '#f9fafb' : '#fff',
    color: active ? '#fff' : disabled ? '#9ca3af' : '#374151',
    fontSize: '14px',
  });

  return (
    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '16px' }}>
      <button
        style={btnStyle(false, page <= 1)}
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        Previous
      </button>

      {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
        const p = i + 1;
        return (
          <button
            key={p}
            style={btnStyle(p === page, false)}
            onClick={() => onPageChange(p)}
          >
            {p}
          </button>
        );
      })}

      {totalPages > 7 && <span style={{ color: '#6b7280' }}>... {totalPages}</span>}

      <button
        style={btnStyle(false, page >= totalPages)}
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </button>

      <span style={{ color: '#6b7280', fontSize: '14px' }}>
        {total} total
      </span>
    </div>
  );
}
