import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { StatusBadge } from '../../components/StatusBadge';
import { ConfirmDialog } from '../../components/ConfirmDialog';

interface UserDetail {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  role: string;
  status: string;
  phone_verified: number;
  created_at: string;
  updated_at: string;
}

export function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [user, setUser] = useState<UserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'suspend' | 'activate' | null>(null);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    try {
      // Fetch all users and find the specific one (the API doesn't have GET /admin/users/:id)
      const res = await api.get<{ success: boolean; data: { users: UserDetail[] } }>(
        '/admin/users',
      );
      const found = res.data.users.find((u) => u.id === id);
      if (!found) throw new Error('User not found');
      setUser(found);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [id]);

  const performAction = async (action: 'suspend' | 'activate') => {
    if (!id) return;
    setActionLoading(true);
    setConfirmAction(null);
    try {
      await api.patch(`/admin/users/${id}/${action}`);
      setFeedback({ type: 'success', msg: `User ${action === 'suspend' ? 'suspended' : 'activated'}.` });
      void load();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Failed' });
    } finally {
      setActionLoading(false);
    }
  };

  const field = (label: string, value: string | null | undefined | number) => (
    <div style={{ marginBottom: '12px' }}>
      <span style={{ fontSize: '12px', fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{label}</span>
      <div style={{ fontSize: '14px', color: '#111827', marginTop: '2px' }}>{String(value ?? 'N/A')}</div>
    </div>
  );

  if (loading) return <p style={{ color: '#6b7280' }}>Loading...</p>;
  if (error) return <div style={{ color: '#991b1b' }}>{error}</div>;
  if (!user) return null;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
        <button
          onClick={() => navigate('/users')}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', fontSize: '14px' }}
        >
          Back to Users
        </button>
        <span style={{ color: '#d1d5db' }}>/</span>
        <h2 style={{ margin: 0, fontSize: '22px', color: '#111827' }}>{user.full_name}</h2>
        <StatusBadge status={user.status} />
        <span style={{ textTransform: 'capitalize', fontSize: '13px', color: '#6b7280', fontWeight: 500 }}>({user.role})</span>
      </div>

      {feedback && (
        <div style={{ padding: '12px', backgroundColor: feedback.type === 'success' ? '#d1fae5' : '#fee2e2', color: feedback.type === 'success' ? '#065f46' : '#991b1b', borderRadius: '6px', marginBottom: '16px', fontSize: '14px' }}>
          {feedback.msg}
          <button onClick={() => setFeedback(null)} style={{ float: 'right', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700 }}>x</button>
        </div>
      )}

      <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '24px', marginBottom: '16px' }}>
        <h3 style={{ margin: '0 0 16px', fontSize: '15px', color: '#374151' }}>Account Details</h3>
        {field('Full Name', user.full_name)}
        {field('Email', user.email)}
        {field('Phone', user.phone)}
        {field('Role', user.role)}
        {field('Phone Verified', user.phone_verified ? 'Yes' : 'No')}
        {field('Joined', new Date(user.created_at).toLocaleString())}
        {field('Last Updated', new Date(user.updated_at).toLocaleString())}
      </div>

      <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '24px' }}>
        <h3 style={{ margin: '0 0 16px', fontSize: '15px', color: '#374151' }}>Actions</h3>
        <div style={{ display: 'flex', gap: '12px' }}>
          {user.status !== 'suspended' ? (
            <button
              onClick={() => setConfirmAction('suspend')}
              disabled={actionLoading}
              style={{ padding: '8px 16px', backgroundColor: '#dc2626', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', fontWeight: 600 }}
            >
              Suspend Account
            </button>
          ) : (
            <button
              onClick={() => setConfirmAction('activate')}
              disabled={actionLoading}
              style={{ padding: '8px 16px', backgroundColor: '#16a34a', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', fontWeight: 600 }}
            >
              Activate Account
            </button>
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmAction === 'suspend'}
        title="Suspend User"
        message={`Are you sure you want to suspend ${user.full_name}? They will not be able to log in.`}
        confirmLabel="Suspend"
        danger
        onConfirm={() => void performAction('suspend')}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        isOpen={confirmAction === 'activate'}
        title="Activate User"
        message={`Are you sure you want to reactivate ${user.full_name}?`}
        confirmLabel="Activate"
        onConfirm={() => void performAction('activate')}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
