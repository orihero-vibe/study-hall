import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { AdminLayout } from './layouts/AdminLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { TutorListPage } from './pages/tutors/TutorListPage';
import { TutorPendingPage } from './pages/tutors/TutorPendingPage';
import { TutorDetailPage } from './pages/tutors/TutorDetailPage';
import { LocationListPage } from './pages/locations/LocationListPage';
import { LocationFormPage } from './pages/locations/LocationFormPage';
import { UserListPage } from './pages/users/UserListPage';
import { UserDetailPage } from './pages/users/UserDetailPage';
import { SessionListPage } from './pages/sessions/SessionListPage';
import { SessionDetailPage } from './pages/sessions/SessionDetailPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<AdminLayout />}>
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/tutors" element={<TutorListPage />} />
            <Route path="/tutors/pending" element={<TutorPendingPage />} />
            <Route path="/tutors/:id" element={<TutorDetailPage />} />
            <Route path="/locations" element={<LocationListPage />} />
            <Route path="/locations/new" element={<LocationFormPage mode="new" />} />
            <Route path="/locations/:id/edit" element={<LocationFormPage mode="edit" />} />
            <Route path="/users" element={<UserListPage />} />
            <Route path="/users/:id" element={<UserDetailPage />} />
            <Route path="/sessions" element={<SessionListPage />} />
            <Route path="/sessions/:id" element={<SessionDetailPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
