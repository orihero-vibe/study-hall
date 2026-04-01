import { useEffect, useState, FormEvent } from 'react';
import { api } from '../api/client';

interface ConfigMap {
  session_duration_minutes?: string;
  platform_fee_percent?: string;
  tutor_payout_min_cents?: string;
  location_payout_min_cents?: string;
  location_revenue_share_percent?: string;
  [key: string]: string | undefined;
}

export function SettingsPage() {
  const [config, setConfig] = useState<ConfigMap>({});
  const [draft, setDraft] = useState<ConfigMap>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ success: boolean; data: { config: ConfigMap } }>('/admin/config');
      setConfig(res.data.config);
      setDraft(res.data.config);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load config');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const set = (key: string, value: string) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');

    // Only send changed values
    const updates: ConfigMap = {};
    for (const key of Object.keys(draft)) {
      if (draft[key] !== config[key]) {
        updates[key] = draft[key];
      }
    }

    if (Object.keys(updates).length === 0) {
      setSuccess('No changes to save.');
      setSaving(false);
      return;
    }

    try {
      const res = await api.patch<{ success: boolean; data: { config: ConfigMap } }>(
        '/admin/config',
        updates,
      );
      setConfig(res.data.config);
      setDraft(res.data.config);
      setSuccess('Settings saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    padding: '8px 12px',
    border: '1px solid #d1d5db',
    borderRadius: '6px',
    fontSize: '14px',
    width: '200px',
  };

  const labelStyle: React.CSSProperties = {
    fontSize: '14px',
    fontWeight: 500,
    color: '#374151',
    minWidth: '280px',
  };

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
    padding: '14px 0',
    borderBottom: '1px solid #f3f4f6',
  };

  const hintStyle: React.CSSProperties = {
    fontSize: '12px',
    color: '#9ca3af',
    marginTop: '2px',
  };

  if (loading) return <p style={{ color: '#6b7280' }}>Loading settings...</p>;

  return (
    <div>
      <h2 style={{ margin: '0 0 24px', fontSize: '22px', color: '#111827' }}>Platform Settings</h2>

      {error && (
        <div style={{ padding: '12px', backgroundColor: '#fee2e2', color: '#991b1b', borderRadius: '6px', marginBottom: '16px', fontSize: '14px' }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ padding: '12px', backgroundColor: '#d1fae5', color: '#065f46', borderRadius: '6px', marginBottom: '16px', fontSize: '14px' }}>
          {success}
        </div>
      )}

      <form onSubmit={(e) => { void handleSubmit(e); }}>
        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '24px', marginBottom: '16px' }}>
          <h3 style={{ margin: '0 0 4px', fontSize: '15px', color: '#374151' }}>Session Settings</h3>
          <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#9ca3af' }}>Core session configuration values.</p>

          <div style={rowStyle}>
            <div style={{ flex: 1 }}>
              <div style={labelStyle}>Session Duration (minutes)</div>
              <div style={hintStyle}>Default length of a tutoring session</div>
            </div>
            <input
              type="number"
              min={15}
              max={240}
              step={15}
              value={draft.session_duration_minutes ?? '60'}
              onChange={(e) => set('session_duration_minutes', e.target.value)}
              style={inputStyle}
            />
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '24px', marginBottom: '16px' }}>
          <h3 style={{ margin: '0 0 4px', fontSize: '15px', color: '#374151' }}>Fee Configuration</h3>
          <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#9ca3af' }}>Platform fee rates. Changes take effect on new bookings only.</p>

          <div style={rowStyle}>
            <div style={{ flex: 1 }}>
              <div style={labelStyle}>Platform Fee (%)</div>
              <div style={hintStyle}>Added on top of tutor rate. Paid by parent. Currently locked at 15% per business rules.</div>
            </div>
            <input
              type="number"
              min={0}
              max={50}
              step={1}
              value={draft.platform_fee_percent ?? '15'}
              onChange={(e) => set('platform_fee_percent', e.target.value)}
              style={inputStyle}
            />
          </div>

          <div style={rowStyle}>
            <div style={{ flex: 1 }}>
              <div style={labelStyle}>Location Revenue Share (%)</div>
              <div style={hintStyle}>Percentage of platform fee paid to locations with "split" revenue type.</div>
            </div>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={draft.location_revenue_share_percent ?? '5'}
              onChange={(e) => set('location_revenue_share_percent', e.target.value)}
              style={inputStyle}
            />
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '24px', marginBottom: '24px' }}>
          <h3 style={{ margin: '0 0 4px', fontSize: '15px', color: '#374151' }}>Payout Thresholds</h3>
          <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#9ca3af' }}>Minimum balances (in cents) before a payout is triggered. Amounts below threshold roll over.</p>

          <div style={rowStyle}>
            <div style={{ flex: 1 }}>
              <div style={labelStyle}>Tutor Minimum Payout (cents)</div>
              <div style={hintStyle}>e.g. 2500 = $25.00. Weekly payout run on Mondays.</div>
            </div>
            <input
              type="number"
              min={0}
              step={100}
              value={draft.tutor_payout_min_cents ?? '2500'}
              onChange={(e) => set('tutor_payout_min_cents', e.target.value)}
              style={inputStyle}
            />
          </div>

          <div style={{ ...rowStyle, borderBottom: 'none' }}>
            <div style={{ flex: 1 }}>
              <div style={labelStyle}>Location Minimum Payout (cents)</div>
              <div style={hintStyle}>e.g. 2500 = $25.00. Monthly payout run on 1st of month.</div>
            </div>
            <input
              type="number"
              min={0}
              step={100}
              value={draft.location_payout_min_cents ?? '2500'}
              onChange={(e) => set('location_payout_min_cents', e.target.value)}
              style={inputStyle}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px' }}>
          <button
            type="submit"
            disabled={saving}
            style={{
              padding: '10px 24px',
              backgroundColor: saving ? '#93c5fd' : '#1d4ed8',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              cursor: saving ? 'not-allowed' : 'pointer',
              fontSize: '15px',
              fontWeight: 600,
            }}
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
          <button
            type="button"
            onClick={() => setDraft(config)}
            style={{ padding: '10px 24px', border: '1px solid #d1d5db', borderRadius: '6px', cursor: 'pointer', fontSize: '15px', backgroundColor: '#fff' }}
          >
            Reset
          </button>
        </div>
      </form>
    </div>
  );
}
