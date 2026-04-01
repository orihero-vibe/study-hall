import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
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

interface TutorDetail {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  verification_status: string;
  user_status: string;
  bio: string;
  hourly_rate_cents: number;
  subjects: string[];
  checkr_candidate_id: string | null;
  checkr_report_id: string | null;
  rejection_reason: string | null;
  stripe_account_id: string | null;
  created_at: string;
  updated_at: string;
}

interface AuditEntry {
  id: string;
  action: string;
  target_type: string;
  created_at: string;
}

export function TutorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [tutor, setTutor] = useState<TutorDetail | null>(null);
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showBgCheck, setShowBgCheck] = useState(false);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [tutorRes, auditRes] = await Promise.all([
        api.get<{ success: boolean; data: { tutor: TutorDetail; credentials: Credential[] } }>(
          `/admin/tutors/${id}`,
        ),
        api.get<{ success: boolean; data: { logs: AuditEntry[] } }>(
          `/admin/audit-log?target_type=tutor_profile&limit=20`,
        ),
      ]);
      setTutor(tutorRes.data.tutor);
      setCredentials(tutorRes.data.credentials);
      setAuditLog(auditRes.data.logs.filter((l) => l.target_type === 'tutor_profile'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [id]);

  const approve = async () => {
    if (!id) return;
    setActionLoading('approve');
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
    if (!id || !rejectReason.trim()) return;
    setActionLoading('reject');
    try {
      await api.post(`/admin/tutors/${id}/reject`, { reason: rejectReason });
      setFeedback({ type: 'success', msg: 'Tutor rejected.' });
      setShowRejectModal(false);
      void load();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Failed' });
    } finally {
      setActionLoading(null);
    }
  };

  const initiateBgCheck = async () => {
    if (!id) return;
    setActionLoading('bg');
    setShowBgCheck(false);
    try {
      await api.post(`/admin/tutors/${id}/initiate-bg-check`);
      setFeedback({ type: 'success', msg: 'Background check initiated.' });
      void load();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Failed' });
    } finally {
      setActionLoading(null);
    }
  };

  const field = (label: string, value: string | null | undefined) => (
    <div style={{ marginBottom: '12px' }}>
      <span style={{ fontSize: '12px', fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
        {label}
      </span>
      <div style={{ fontSize: '14px', color: '#111827', marginTop: '2px' }}>{value ?? 'N/A'}</div>
    </div>
  );

  if (loading) return <p style={{ color: '#6b7280' }}>Loading...</p>;
  if (error) return <div style={{ color: '#991b1b' }}>{error}</div>;
  if (!tutor) return null;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
        <button
          onClick={() => navigate('/tutors')}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', fontSize: '14px' }}
        >
          Back to Tutors
        </button>
        <span style={{ color: '#d1d5db' }}>/</span>
        <h2 style={{ margin: 0, fontSize: '22px', color: '#111827' }}>{tutor.full_name}</h2>
        <StatusBadge status={tutor.verification_status} />
      </div>

      {feedback && (
        <div style={{ padding: '12px', backgroundColor: feedback.type === 'success' ? '#d1fae5' : '#fee2e2', color: feedback.type === 'success' ? '#065f46' : '#991b1b', borderRadius: '6px', marginBottom: '16px', fontSize: '14px' }}>
          {feedback.msg}
          <button onClick={() => setFeedback(null)} style={{ float: 'right', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700 }}>x</button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '20px' }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '15px', color: '#374151' }}>Profile Information</h3>
          {field('Email', tutor.email)}
          {field('Phone', tutor.phone)}
          {field('Account Status', tutor.user_status)}
          {field('Hourly Rate', `$${(tutor.hourly_rate_cents / 100).toFixed(2)}/hr`)}
          {field('Subjects', Array.isArray(tutor.subjects) ? tutor.subjects.join(', ') : '')}
          {field('Bio', tutor.bio)}
          {field('Joined', new Date(tutor.created_at).toLocaleString())}
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '20px' }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '15px', color: '#374151' }}>Verification & Payments</h3>
          {field('Verification Status', tutor.verification_status)}
          {field('Checkr Candidate ID', tutor.checkr_candidate_id)}
          {field('Checkr Report ID', tutor.checkr_report_id)}
          {field('Stripe Account ID', tutor.stripe_account_id)}
          {tutor.rejection_reason && field('Rejection Reason', tutor.rejection_reason)}

          <div style={{ marginTop: '20px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              onClick={() => setShowBgCheck(true)}
              disabled={actionLoading === 'bg'}
              style={{ padding: '7px 14px', borderRadius: '6px', border: '1px solid #6b7280', backgroundColor: '#fff', cursor: 'pointer', fontSize: '13px' }}
            >
              Initiate BG Check
            </button>
            <button
              onClick={() => void approve()}
              disabled={actionLoading === 'approve'}
              style={{ padding: '7px 14px', borderRadius: '6px', border: 'none', backgroundColor: '#16a34a', color: '#fff', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}
            >
              Approve
            </button>
            <button
              onClick={() => { setShowRejectModal(true); setRejectReason(''); }}
              style={{ padding: '7px 14px', borderRadius: '6px', border: 'none', backgroundColor: '#dc2626', color: '#fff', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}
            >
              Reject
            </button>
          </div>
        </div>
      </div>

      {/* Credentials */}
      <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '20px', marginBottom: '16px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: '15px', color: '#374151' }}>
          Credentials ({credentials.length})
        </h3>
        {credentials.length === 0 ? (
          <p style={{ color: '#9ca3af', fontSize: '14px' }}>No credentials uploaded.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {credentials.map((cred) => (
              <div key={cred.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', backgroundColor: '#f8fafc', borderRadius: '6px', border: '1px solid #e5e7eb' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '14px', color: '#111827' }}>{cred.type.replace(/_/g, ' ')}</div>
                  <div style={{ fontSize: '12px', color: '#6b7280' }}>Uploaded {new Date(cred.uploaded_at).toLocaleDateString()}</div>
                </div>
                <a
                  href={cred.download_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ padding: '6px 14px', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #3b82f6', borderRadius: '5px', textDecoration: 'none', fontSize: '13px', fontWeight: 500 }}
                >
                  Download
                </a>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Audit Log */}
      <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '20px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: '15px', color: '#374151' }}>Recent Admin Actions</h3>
        {auditLog.length === 0 ? (
          <p style={{ color: '#9ca3af', fontSize: '14px' }}>No admin actions recorded.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {auditLog.slice(0, 10).map((entry) => (
              <div key={entry.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', padding: '6px 0', borderBottom: '1px solid #f3f4f6' }}>
                <span style={{ color: '#374151', fontWeight: 500 }}>{entry.action}</span>
                <span style={{ color: '#9ca3af' }}>{new Date(entry.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reject Modal */}
      {showRejectModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }} onClick={() => setShowRejectModal(false)}>
          <div style={{ backgroundColor: '#fff', borderRadius: '8px', padding: '24px', maxWidth: '440px', width: '100%', margin: '0 16px' }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: '18px' }}>Reject Tutor</h3>
            <p style={{ margin: '0 0 16px', color: '#6b7280', fontSize: '14px' }}>Reason will be emailed to the tutor.</p>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={4}
              placeholder="Reason for rejection..."
              style={{ width: '100%', padding: '8px 12px', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '14px', boxSizing: 'border-box', resize: 'vertical' }}
            />
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '16px' }}>
              <button onClick={() => setShowRejectModal(false)} style={{ padding: '8px 16px', border: '1px solid #d1d5db', borderRadius: '6px', cursor: 'pointer', backgroundColor: '#fff', fontSize: '14px' }}>Cancel</button>
              <button onClick={() => void reject()} disabled={!rejectReason.trim() || actionLoading === 'reject'} style={{ padding: '8px 16px', border: 'none', borderRadius: '6px', backgroundColor: rejectReason.trim() ? '#dc2626' : '#fca5a5', color: '#fff', cursor: rejectReason.trim() ? 'pointer' : 'not-allowed', fontSize: '14px', fontWeight: 600 }}>
                {actionLoading === 'reject' ? 'Rejecting...' : 'Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={showBgCheck}
        title="Initiate Background Check"
        message="This will create a Checkr candidate and send an invitation. This incurs a cost. Proceed?"
        confirmLabel="Initiate"
        onConfirm={() => void initiateBgCheck()}
        onCancel={() => setShowBgCheck(false)}
      />
    </div>
  );
}
