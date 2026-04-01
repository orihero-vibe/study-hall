import { useAuth } from '../contexts/AuthContext';

export function Header() {
  const { user, logout } = useAuth();

  return (
    <header
      style={{
        height: '56px',
        backgroundColor: '#fff',
        borderBottom: '1px solid #e5e7eb',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 24px',
        flexShrink: 0,
      }}
    >
      <div style={{ fontSize: '14px', color: '#6b7280' }}>StudyHall Administration</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        {user && (
          <span style={{ fontSize: '14px', color: '#374151', fontWeight: 500 }}>
            {user.full_name}
          </span>
        )}
        <button
          onClick={logout}
          style={{
            padding: '6px 14px',
            borderRadius: '6px',
            border: '1px solid #d1d5db',
            backgroundColor: '#fff',
            cursor: 'pointer',
            fontSize: '13px',
            color: '#374151',
          }}
        >
          Logout
        </button>
      </div>
    </header>
  );
}
