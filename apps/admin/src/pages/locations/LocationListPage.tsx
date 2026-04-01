import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { DataTable, Column } from '../../components/DataTable';
import { StatusBadge } from '../../components/StatusBadge';

interface Location {
  id: string;
  name: string;
  address: string;
  capacity: number;
  status: string;
  revenue_share_type: string;
  created_at: string;
}

export function LocationListPage() {
  const navigate = useNavigate();
  const [locations, setLocations] = useState<Location[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ success: boolean; data: { locations: Location[] } }>('/locations?admin=true');
      setLocations(res.data.locations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const toggleStatus = async (loc: Location) => {
    const newStatus = loc.status === 'active' ? 'inactive' : 'active';
    try {
      await api.patch(`/locations/${loc.id}`, { status: newStatus });
      setFeedback({ type: 'success', msg: `Location ${newStatus}.` });
      void load();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Failed' });
    }
  };

  const columns: Column<Location>[] = [
    { key: 'name', header: 'Name' },
    { key: 'address', header: 'Address' },
    { key: 'capacity', header: 'Capacity', width: '80px' },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'revenue_share_type',
      header: 'Revenue Share',
      render: (row) => <StatusBadge status={row.revenue_share_type} />,
    },
    {
      key: 'created_at',
      header: 'Created',
      render: (row) => new Date(row.created_at).toLocaleDateString(),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div style={{ display: 'flex', gap: '8px' }} onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => navigate(`/locations/${row.id}/edit`)}
            style={{ padding: '4px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', cursor: 'pointer', backgroundColor: '#fff' }}
          >
            Edit
          </button>
          <button
            onClick={() => void toggleStatus(row)}
            style={{
              padding: '4px 10px',
              fontSize: '12px',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              backgroundColor: row.status === 'active' ? '#fee2e2' : '#d1fae5',
              color: row.status === 'active' ? '#991b1b' : '#065f46',
              fontWeight: 600,
            }}
          >
            {row.status === 'active' ? 'Deactivate' : 'Activate'}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h2 style={{ margin: 0, fontSize: '22px', color: '#111827' }}>Locations</h2>
        <button
          onClick={() => navigate('/locations/new')}
          style={{ padding: '8px 16px', backgroundColor: '#1d4ed8', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', fontWeight: 600 }}
        >
          + Add Location
        </button>
      </div>

      {feedback && (
        <div style={{ padding: '12px', backgroundColor: feedback.type === 'success' ? '#d1fae5' : '#fee2e2', color: feedback.type === 'success' ? '#065f46' : '#991b1b', borderRadius: '6px', marginBottom: '16px', fontSize: '14px' }}>
          {feedback.msg}
          <button onClick={() => setFeedback(null)} style={{ float: 'right', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700 }}>x</button>
        </div>
      )}

      {error && (
        <div style={{ padding: '12px', backgroundColor: '#fee2e2', color: '#991b1b', borderRadius: '6px', marginBottom: '16px' }}>{error}</div>
      )}

      {loading ? (
        <p style={{ color: '#6b7280' }}>Loading...</p>
      ) : (
        <div style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px' }}>
          <DataTable
            columns={columns}
            data={locations}
            keyField="id"
            emptyMessage="No locations found."
          />
        </div>
      )}
    </div>
  );
}
