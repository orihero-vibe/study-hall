import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { DataTable, Column } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';

interface Session {
  id: string;
  status: string;
  tutor_name: string;
  parent_name: string;
  student_name: string;
  location_name: string;
  subject: string;
  scheduled_start: string;
  scheduled_end: string;
  total_cents: number;
}

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'pending_tutor_confirmation', label: 'Pending Confirmation' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function SessionListPage() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async (status: string, date: string) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (date) params.set('date', date);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await api.get<{ success: boolean; data: { sessions: Session[] } }>(
        `/admin/sessions${qs}`,
      );
      setSessions(res.data.sessions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(statusFilter, dateFilter);
  }, [statusFilter, dateFilter]);

  const columns: Column<Session>[] = [
    {
      key: 'scheduled_start',
      header: 'Date',
      render: (row) => new Date(row.scheduled_start).toLocaleDateString(),
    },
    {
      key: 'scheduled_start_time',
      header: 'Time',
      render: (row) => new Date(row.scheduled_start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
    { key: 'tutor_name', header: 'Tutor' },
    { key: 'parent_name', header: 'Parent' },
    { key: 'student_name', header: 'Student' },
    { key: 'subject', header: 'Subject' },
    { key: 'location_name', header: 'Location' },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'total_cents',
      header: 'Total',
      render: (row) => `$${(row.total_cents / 100).toFixed(2)}`,
    },
  ];

  return (
    <div>
      <h2 style={{ margin: '0 0 20px', fontSize: '22px', color: '#111827' }}>Sessions</h2>

      <div style={{ display: 'flex', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' }}>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{ padding: '7px 12px', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '14px' }}
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          style={{ padding: '7px 12px', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '14px' }}
        />
        {dateFilter && (
          <button
            onClick={() => setDateFilter('')}
            style={{ padding: '7px 12px', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '14px', cursor: 'pointer', backgroundColor: '#fff' }}
          >
            Clear Date
          </button>
        )}
      </div>

      {error && (
        <div style={{ padding: '12px', backgroundColor: '#fee2e2', color: '#991b1b', borderRadius: '6px', marginBottom: '16px' }}>{error}</div>
      )}

      {loading ? (
        <p style={{ color: '#6b7280' }}>Loading...</p>
      ) : (
        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px' }}>
          <DataTable
            columns={columns}
            data={sessions}
            keyField="id"
            emptyMessage="No sessions found."
            onRowClick={(row) => navigate(`/sessions/${row.id}`)}
          />
        </div>
      )}
    </div>
  );
}
