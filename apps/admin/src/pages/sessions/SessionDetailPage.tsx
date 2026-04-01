import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { StatusBadge } from '../../components/StatusBadge';

interface SessionDetail {
  id: string;
  status: string;
  tutor_id: string;
  parent_id: string;
  student_id: string;
  location_id: string;
  subject: string;
  scheduled_start: string;
  scheduled_end: string;
  tutor_rate_cents: number;
  platform_fee_cents: number;
  total_cents: number;
  stripe_payment_intent_id: string | null;
  payment_status: string | null;
  qr_check_in_at: string | null;
  qr_check_out_at: string | null;
  cancellation_reason: string | null;
  cancelled_by: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  // Joined fields
  tutor_name: string;
  parent_name: string;
  student_name: string;
  location_name: string;
}

export function SessionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    const load = async () => {
      try {
        const res = await api.get<{ success: boolean; data: { sessions: SessionDetail[] } }>(
          '/admin/sessions',
        );
        const found = res.data.sessions.find((s) => s.id === id);
        if (!found) throw new Error('Session not found');
        setSession(found);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [id]);

  const field = (label: string, value: string | null | undefined | number) => (
    <div style={{ marginBottom: '12px' }}>
      <span style={{ fontSize: '12px', fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{label}</span>
      <div style={{ fontSize: '14px', color: '#111827', marginTop: '2px' }}>{value != null ? String(value) : 'N/A'}</div>
    </div>
  );

  if (loading) return <p style={{ color: '#6b7280' }}>Loading...</p>;
  if (error) return <div style={{ color: '#991b1b' }}>{error}</div>;
  if (!session) return null;

  const timeline = [
    { label: 'Booking Created', time: session.created_at },
    ...(session.qr_check_in_at ? [{ label: 'QR Check-In', time: session.qr_check_in_at }] : []),
    ...(session.qr_check_out_at ? [{ label: 'QR Check-Out', time: session.qr_check_out_at }] : []),
    ...(session.cancelled_at ? [{ label: 'Cancelled', time: session.cancelled_at }] : []),
  ].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
        <button
          onClick={() => navigate('/sessions')}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', fontSize: '14px' }}
        >
          Back to Sessions
        </button>
        <span style={{ color: '#d1d5db' }}>/</span>
        <h2 style={{ margin: 0, fontSize: '22px', color: '#111827' }}>Session Detail</h2>
        <StatusBadge status={session.status} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '20px' }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '15px', color: '#374151' }}>Session Information</h3>
          {field('Subject', session.subject)}
          {field('Scheduled Start', new Date(session.scheduled_start).toLocaleString())}
          {field('Scheduled End', new Date(session.scheduled_end).toLocaleString())}
          {field('Location', session.location_name)}
          {field('Status', session.status)}
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '20px' }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '15px', color: '#374151' }}>Participants</h3>
          {field('Tutor', session.tutor_name)}
          {field('Parent', session.parent_name)}
          {field('Student', session.student_name)}
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '20px' }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '15px', color: '#374151' }}>Payment</h3>
          {field('Tutor Rate', `$${(session.tutor_rate_cents / 100).toFixed(2)}`)}
          {field('Platform Fee (15%)', `$${(session.platform_fee_cents / 100).toFixed(2)}`)}
          {field('Total Charged', `$${(session.total_cents / 100).toFixed(2)}`)}
          {field('Payment Status', session.payment_status)}
          {field('Stripe Payment Intent', session.stripe_payment_intent_id)}
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '20px' }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '15px', color: '#374151' }}>QR & Execution</h3>
          {field('Check-In Time', session.qr_check_in_at ? new Date(session.qr_check_in_at).toLocaleString() : null)}
          {field('Check-Out Time', session.qr_check_out_at ? new Date(session.qr_check_out_at).toLocaleString() : null)}
          {session.cancelled_at && field('Cancelled At', new Date(session.cancelled_at).toLocaleString())}
          {session.cancelled_by && field('Cancelled By', session.cancelled_by)}
          {session.cancellation_reason && field('Cancellation Reason', session.cancellation_reason)}
        </div>
      </div>

      {/* Timeline */}
      <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '20px' }}>
        <h3 style={{ margin: '0 0 16px', fontSize: '15px', color: '#374151' }}>Timeline</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {timeline.map((event, idx) => (
            <div key={idx} style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
              <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#3b82f6', marginTop: '4px', flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: '14px', fontWeight: 500, color: '#111827' }}>{event.label}</div>
                <div style={{ fontSize: '12px', color: '#9ca3af' }}>{new Date(event.time).toLocaleString()}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
