import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { DataTable, Column } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';

interface Tutor {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  verification_status: string;
  user_status: string;
  hourly_rate_cents: number;
  subjects: string[];
  created_at: string;
}

const STATUS_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'pending_review', label: 'Pending Review' },
  { value: 'bg_check_in_progress', label: 'BG Check In Progress' },
  { value: 'active', label: 'Active' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'inactive', label: 'Inactive' },
];

export function TutorListPage() {
  const navigate = useNavigate();
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async (status: string) => {
    setLoading(true);
    setError('');
    try {
      const qs = status ? `?status=${encodeURIComponent(status)}` : '';
      const res = await api.get<{ success: boolean; data: { tutors: Tutor[] } }>(
        `/admin/tutors${qs}`,
      );
      setTutors(res.data.tutors);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(statusFilter);
  }, [statusFilter]);

  const columns: Column<Tutor>[] = [
    { key: 'full_name', header: 'Name' },
    { key: 'email', header: 'Email' },
    {
      key: 'verification_status',
      header: 'Verification',
      render: (row) => <StatusBadge status={row.verification_status} />,
    },
    {
      key: 'user_status',
      header: 'Account',
      render: (row) => <StatusBadge status={row.user_status} />,
    },
    {
      key: 'hourly_rate_cents',
      header: 'Rate/hr',
      render: (row) => `$${(row.hourly_rate_cents / 100).toFixed(2)}`,
    },
    {
      key: 'subjects',
      header: 'Subjects',
      render: (row) => (Array.isArray(row.subjects) ? row.subjects.join(', ') : ''),
    },
    {
      key: 'created_at',
      header: 'Joined',
      render: (row) => new Date(row.created_at).toLocaleDateString(),
    },
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h2 style={{ margin: 0, fontSize: '22px', color: '#111827' }}>Tutors</h2>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{
            padding: '7px 12px',
            border: '1px solid #d1d5db',
            borderRadius: '6px',
            fontSize: '14px',
          }}
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </div>

      {error && (
        <div style={{ padding: '12px', backgroundColor: '#fee2e2', color: '#991b1b', borderRadius: '6px', marginBottom: '16px' }}>
          {error}
        </div>
      )}

      {loading ? (
        <p style={{ color: '#6b7280' }}>Loading...</p>
      ) : (
        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px' }}>
          <DataTable
            columns={columns}
            data={tutors}
            keyField="id"
            emptyMessage="No tutors found."
            onRowClick={(row) => navigate(`/tutors/${row.id}`)}
          />
        </div>
      )}
    </div>
  );
}
