import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { StatusBadge } from '../../components/StatusBadge';
import { ConfirmDialog } from '../../components/ConfirmDialog';

interface Credential {
  id: string;
  type: string;
  file_url: string;
  download_url: string;
  uploaded_at: string;
}

interface PendingTutor {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  verification_status: string;
  bio: string;
  hourly_rate_cents: number;
  subjects: string[];
  credentials: Credential[];
  created_at: string;
}

export function TutorPendingPage() {
  const navigate = useNavigate();
  const [tutors, setTutors] = useState<PendingTutor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const [rejectTarget, setRejectTarget] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [bgCheckTarget, setBgCheckTarget] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<{ success: boolean; data: { tutors: PendingTutor[] } }>(
        '/admin/tutors/pending',
      );
      setTutors(res.data.tutors);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const approve = async (id: string) => {
    setActionLoading(id + '-approve');
    try {
      await api.post(`/admin/tutors/${id}/approve`);
      setFeedback({ type: 'success', msg: 'Tutor approved.' });
      void load();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Failed' });
    } finally {
      setActionLoading(null);
    }
  };

  const reject = async () => {
    if (!rejectTarget || !rejectReason.trim()) return;
    setActionLoading(rejectTarget + '-reject');
    try {
      await api.post(`/admin/tutors/${rejectTarget}/reject`, { reason: rejectReason });
      setFeedback({ type: 'success', msg: 'Tutor rejected.' });
      setRejectTarget(null);
      setRejectReason('');
      void load();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Failed' });
    } finally {
      setActionLoading(null);
    }
  };

  const initiateBgCheck = async () => {
    if (!bgCheckTarget) return;
    setActionLoading(bgCheckTarget + '-bg');
    try {
      await api.post(`/admin/tutors/${bgCheckTarget}/initiate-bg-check`);
      setFeedback({ type: 'success', msg: 'Background check initiated.' });
      setBgCheckTarget(null);
      void load();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Failed' });
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div>
      <h2 style={{ margin: '0 0 20px', fontSize: '22px', color: '#111827' }}>
        Pending Tutor Review ({tutors.length})
      </h2>

      {feedback && (
        <div
          style={{
            padding: '12px',
            backgroundColor: feedback.type === 'success' ? '#d1fae5' : '#fee2e2',
            color: feedback.type === 'success' ? '#065f46' : '#991b1b',
            borderRadius: '6px',
            marginBottom: '16px',
            fontSize: '14px',
          }}
        >
          {feedback.msg}
          <button
            onClick={() => setFeedback(null)}
            style={{ float: 'right', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700 }}
          >
            x
          </button>
        </div>
      )}

      {error && (
        <div style={{ padding: '12px', backgroundColor: '#fee2e2', color: '#991b1b', borderRadius: '6px', marginBottom: '16px' }}>
          {error}
        </div>
      )}

      {loading && <p style={{ color: '#6b7280' }}>Loading...</p>}

      {!loading && tutors.length === 0 && (
        <div style={{ padding: '32px', textAlign: 'center', color: '#9ca3af', backgroundColor: '#fff', borderRadius: '8px', border: '1px solid #e5e7eb' }}>
          No tutors pending review.
        </div>
      )}

      {tutors.map((tutor) => (
        <div
          key={tutor.id}
          style={{
            backgroundColor: '#fff',
            border: '1px solid #e5e7eb',
            borderRadius: '8px',
            padding: '20px',
            marginBottom: '16px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
                <h3
                  style={{ margin: 0, fontSize: '17px', color: '#111827', cursor: 'pointer', textDecoration: 'underline' }}
                  onClick={() => navigate(`/tutors/${tutor.id}`)}
                >
                  {tutor.full_name}
                </h3>
                <StatusBadge status={tutor.verification_status} />
              </div>
              <div style={{ fontSize: '13px', color: '#6b7280', marginBottom: '4px' }}>{tutor.email} | {tutor.phone}</div>
              <div style={{ fontSize: '13px', color: '#6b7280', marginBottom: '4px' }}>
                Rate: ${(tutor.hourly_rate_cents / 100).toFixed(2)}/hr | Subjects: {Array.isArray(tutor.subjects) ? tutor.subjects.join(', ') : ''}
              </div>
              {tutor.bio && (
                <div style={{ fontSize: '13px', color: '#374151', marginTop: '8px', maxWidth: '600px' }}>
                  {tutor.bio}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                onClick={() => setBgCheckTarget(tutor.id)}
                disabled={actionLoading === tutor.id + '-bg'}
                style={{
                  padding: '7px 14px',
                  borderRadius: '6px',
                  border: '1px solid #6b7280',
                  backgroundColor: '#fff',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: 500,
                }}
              >
                Initiate BG Check
              </button>
              <button
                onClick={() => void approve(tutor.id)}
                disabled={actionLoading === tutor.id + '-approve'}
                style={{
                  padding: '7px 14px',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: '#16a34a',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: 600,
                }}
              >
                Approve
              </button>
              <button
                onClick={() => { setRejectTarget(tutor.id); setRejectReason(''); }}
                disabled={actionLoading === tutor.id + '-reject'}
                style={{
                  padding: '7px 14px',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: '#dc2626',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: 600,
                }}
              >
                Reject
              </button>
            </div>
          </div>

          {tutor.credentials.length > 0 && (
            <div style={{ marginTop: '14px', borderTop: '1px solid #f3f4f6', paddingTop: '12px' }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#6b7280', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Credentials ({tutor.credentials.length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {tutor.credentials.map((cred) => (
                  <a
                    key={cred.id}
                    href={cred.download_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '5px 12px',
                      border: '1px solid #3b82f6',
                      borderRadius: '5px',
                      color: '#1d4ed8',
                      textDecoration: 'none',
                      fontSize: '12px',
                      fontWeight: 500,
                      backgroundColor: '#eff6ff',
                    }}
                  >
                    {cred.type.replace(/_/g, ' ')} - Download
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      ))}

      {/* Reject Modal */}
      {rejectTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
          onClick={() => setRejectTarget(null)}
        >
          <div
            style={{
              backgroundColor: '#fff',
              borderRadius: '8px',
              padding: '24px',
              maxWidth: '440px',
              width: '100%',
              margin: '0 16px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: '18px' }}>Reject Tutor</h3>
            <p style={{ margin: '0 0 16px', color: '#6b7280', fontSize: '14px' }}>
              Provide a reason that will be sent to the tutor by email.
            </p>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={4}
              placeholder="e.g. Credentials could not be verified..."
              style={{
                width: '100%',
                padding: '8px 12px',
                border: '1px solid #d1d5db',
                borderRadius: '6px',
                fontSize: '14px',
                boxSizing: 'border-box',
                resize: 'vertical',
              }}
            />
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '16px' }}>
              <button
                onClick={() => setRejectTarget(null)}
                style={{ padding: '8px 16px', border: '1px solid #d1d5db', borderRadius: '6px', cursor: 'pointer', backgroundColor: '#fff', fontSize: '14px' }}
              >
                Cancel
              </button>
              <button
                onClick={() => void reject()}
                disabled={!rejectReason.trim()}
                style={{
                  padding: '8px 16px',
                  border: 'none',
                  borderRadius: '6px',
                  backgroundColor: rejectReason.trim() ? '#dc2626' : '#fca5a5',
                  color: '#fff',
                  cursor: rejectReason.trim() ? 'pointer' : 'not-allowed',
                  fontSize: '14px',
                  fontWeight: 600,
                }}
              >
                Reject Tutor
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={bgCheckTarget !== null}
        title="Initiate Background Check"
        message="This will create a Checkr candidate and send an invitation email to the tutor. This action incurs a cost. Proceed?"
        confirmLabel="Initiate"
        onConfirm={() => void initiateBgCheck()}
        onCancel={() => setBgCheckTarget(null)}
      />
    </div>
  );
}
