import { useEffect, useState } from 'react';
import { api } from '../api/client';

interface DashboardStats {
  total_users: number;
  active_tutors: number;
  pending_tutors: number;
  active_locations: number;
  total_sessions: number;
  completed_sessions: number;
  in_progress_sessions: number;
  total_revenue_cents: number;
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div
      style={{
        backgroundColor: '#fff',
        border: '1px solid #e5e7eb',
        borderRadius: '8px',
        padding: '20px 24px',
        flex: '1 1 200px',
      }}
    >
      <div style={{ fontSize: '13px', color: '#6b7280', marginBottom: '8px', fontWeight: 500 }}>
        {label}
      </div>
      <div style={{ fontSize: '28px', fontWeight: 700, color: '#111827' }}>{value}</div>
    </div>
  );
}

export function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get<{ success: boolean; data: DashboardStats }>('/admin/dashboard');
        setStats(res.data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load stats');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const formatCents = (cents: number) =>
    '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2 });

  return (
    <div>
      <h2 style={{ margin: '0 0 24px', fontSize: '22px', color: '#111827' }}>Dashboard</h2>

      {loading && <p style={{ color: '#6b7280' }}>Loading stats...</p>}
      {error && (
        <div style={{ padding: '12px', backgroundColor: '#fee2e2', color: '#991b1b', borderRadius: '6px', marginBottom: '16px' }}>
          {error}
        </div>
      )}

      {stats && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
          <StatCard label="Total Users" value={stats.total_users} />
          <StatCard label="Active Tutors" value={stats.active_tutors} />
          <StatCard label="Pending Review" value={stats.pending_tutors} />
          <StatCard label="Active Locations" value={stats.active_locations} />
          <StatCard label="Total Sessions" value={stats.total_sessions} />
          <StatCard label="Completed Sessions" value={stats.completed_sessions} />
          <StatCard label="In Progress" value={stats.in_progress_sessions} />
          <StatCard label="Total Revenue" value={formatCents(stats.total_revenue_cents)} />
        </div>
      )}
    </div>
  );
}
