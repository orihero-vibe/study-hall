import { useEffect, useState, FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client';

interface LocationFormData {
  name: string;
  address: string;
  latitude: string;
  longitude: string;
  description: string;
  house_rules: string;
  seating_capacity: string;
  revenue_share_type: 'platform' | 'split';
  status: string;
}

const EMPTY: LocationFormData = {
  name: '',
  address: '',
  latitude: '',
  longitude: '',
  description: '',
  house_rules: '',
  seating_capacity: '',
  revenue_share_type: 'platform',
  status: 'active',
};

interface LocationDetailRaw {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  description: string | null;
  house_rules: string | null;
  seating_capacity: number;
  revenue_share_type: 'platform' | 'split';
  status: string;
}

export function LocationFormPage({ mode }: { mode: 'new' | 'edit' }) {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [form, setForm] = useState<LocationFormData>(EMPTY);
  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (mode === 'edit' && id) {
      const loadLocation = async () => {
        try {
          const res = await api.get<{ success: boolean; data: { location: LocationDetailRaw } }>(
            `/locations/${id}`,
          );
          const loc = res.data.location;
          setForm({
            name: loc.name,
            address: loc.address,
            latitude: String(loc.latitude),
            longitude: String(loc.longitude),
            description: loc.description ?? '',
            house_rules: loc.house_rules ?? '',
            seating_capacity: String(loc.seating_capacity),
            revenue_share_type: loc.revenue_share_type,
            status: loc.status,
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to load location');
        } finally {
          setLoading(false);
        }
      };
      void loadLocation();
    }
  }, [mode, id]);

  const set = (field: keyof LocationFormData, value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');

    const lat = parseFloat(form.latitude);
    const lng = parseFloat(form.longitude);
    const cap = parseInt(form.seating_capacity, 10);

    if (isNaN(lat) || isNaN(lng)) {
      setError('Latitude and longitude must be valid numbers.');
      setSaving(false);
      return;
    }
    if (isNaN(cap) || cap < 1) {
      setError('Seating capacity must be a positive integer.');
      setSaving(false);
      return;
    }

    const payload: Record<string, unknown> = {
      name: form.name,
      address: form.address,
      latitude: lat,
      longitude: lng,
      seating_capacity: cap,
      revenue_share_type: form.revenue_share_type,
      ...(form.description && { description: form.description }),
      ...(form.house_rules && { house_rules: form.house_rules }),
    };

    try {
      if (mode === 'new') {
        await api.post('/locations', payload);
      } else {
        await api.patch(`/locations/${id}`, { ...payload, status: form.status });
      }
      navigate('/locations');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 12px',
    border: '1px solid #d1d5db',
    borderRadius: '6px',
    fontSize: '14px',
    boxSizing: 'border-box',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    marginBottom: '6px',
    fontSize: '14px',
    fontWeight: 500,
    color: '#374151',
  };

  const fieldStyle: React.CSSProperties = { marginBottom: '16px' };

  if (loading) return <p style={{ color: '#6b7280' }}>Loading...</p>;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
        <button
          onClick={() => navigate('/locations')}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', fontSize: '14px' }}
        >
          Back to Locations
        </button>
        <span style={{ color: '#d1d5db' }}>/</span>
        <h2 style={{ margin: 0, fontSize: '22px', color: '#111827' }}>
          {mode === 'new' ? 'Add Location' : 'Edit Location'}
        </h2>
      </div>

      {error && (
        <div style={{ padding: '12px', backgroundColor: '#fee2e2', color: '#991b1b', borderRadius: '6px', marginBottom: '16px', fontSize: '14px' }}>
          {error}
        </div>
      )}

      <form onSubmit={(e) => { void handleSubmit(e); }}>
        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '24px', marginBottom: '16px' }}>
          <h3 style={{ margin: '0 0 20px', fontSize: '15px', color: '#374151' }}>Basic Information</h3>

          <div style={fieldStyle}>
            <label style={labelStyle}>Name *</label>
            <input type="text" required value={form.name} onChange={(e) => set('name', e.target.value)} style={inputStyle} placeholder="e.g. Richmond Public Library - Main Branch" />
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Address *</label>
            <input type="text" required value={form.address} onChange={(e) => set('address', e.target.value)} style={inputStyle} placeholder="101 E Franklin St, Richmond, VA 23219" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
            <div>
              <label style={labelStyle}>Latitude *</label>
              <input type="number" required step="any" value={form.latitude} onChange={(e) => set('latitude', e.target.value)} style={inputStyle} placeholder="37.5407" />
            </div>
            <div>
              <label style={labelStyle}>Longitude *</label>
              <input type="number" required step="any" value={form.longitude} onChange={(e) => set('longitude', e.target.value)} style={inputStyle} placeholder="-77.4360" />
            </div>
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Seating Capacity *</label>
            <input type="number" required min={1} max={500} value={form.seating_capacity} onChange={(e) => set('seating_capacity', e.target.value)} style={inputStyle} placeholder="20" />
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>Description</label>
            <textarea rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} style={{ ...inputStyle, resize: 'vertical' }} placeholder="Brief description of the location..." />
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle}>House Rules</label>
            <textarea rows={4} value={form.house_rules} onChange={(e) => set('house_rules', e.target.value)} style={{ ...inputStyle, resize: 'vertical' }} placeholder="No food in the study areas. Quiet zone enforced after 5pm." />
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '24px', marginBottom: '16px' }}>
          <h3 style={{ margin: '0 0 20px', fontSize: '15px', color: '#374151' }}>Revenue Share & Status</h3>

          <div style={fieldStyle}>
            <label style={labelStyle}>Revenue Share Type *</label>
            <select
              value={form.revenue_share_type}
              onChange={(e) => set('revenue_share_type', e.target.value)}
              style={inputStyle}
            >
              <option value="platform">Platform (location gets no share)</option>
              <option value="split">Split (location gets 5% of platform fee)</option>
            </select>
          </div>

          {mode === 'edit' && (
            <div style={fieldStyle}>
              <label style={labelStyle}>Status</label>
              <select
                value={form.status}
                onChange={(e) => set('status', e.target.value)}
                style={inputStyle}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          )}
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
            {saving ? 'Saving...' : mode === 'new' ? 'Create Location' : 'Save Changes'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/locations')}
            style={{ padding: '10px 24px', border: '1px solid #d1d5db', borderRadius: '6px', cursor: 'pointer', fontSize: '15px', backgroundColor: '#fff' }}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
