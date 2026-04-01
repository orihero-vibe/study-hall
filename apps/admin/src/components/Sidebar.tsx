import { NavLink } from 'react-router-dom';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/tutors', label: 'Tutors' },
  { to: '/tutors/pending', label: 'Pending Review' },
  { to: '/locations', label: 'Locations' },
  { to: '/users', label: 'Users' },
  { to: '/sessions', label: 'Sessions' },
  { to: '/settings', label: 'Settings' },
];

export function Sidebar() {
  return (
    <nav
      style={{
        width: '220px',
        flexShrink: 0,
        backgroundColor: '#1e293b',
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div
        style={{
          padding: '20px 16px',
          borderBottom: '1px solid #334155',
          color: '#f1f5f9',
          fontWeight: 700,
          fontSize: '18px',
          letterSpacing: '-0.3px',
        }}
      >
        StudyHall Admin
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: '8px 0', flex: 1 }}>
        {NAV_ITEMS.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.to === '/tutors' || item.to === '/tutors/pending'}
              style={({ isActive }) => ({
                display: 'block',
                padding: '10px 20px',
                color: isActive ? '#f1f5f9' : '#94a3b8',
                textDecoration: 'none',
                fontSize: '14px',
                fontWeight: isActive ? 600 : 400,
                backgroundColor: isActive ? '#334155' : 'transparent',
                borderLeft: isActive ? '3px solid #3b82f6' : '3px solid transparent',
                transition: 'all 0.1s',
              })}
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
