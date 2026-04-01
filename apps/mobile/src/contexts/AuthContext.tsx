import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import * as SecureStore from 'expo-secure-store';
import type { PublicUser, UserRole } from '@studyhall/shared';
import { authEndpoints } from '../api/endpoints/auth';
import { api } from '../api/client';

interface AuthState {
  user: PublicUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
}

interface AuthActions {
  login: (email: string, password: string) => Promise<void>;
  register: (params: {
    email: string;
    password: string;
    full_name: string;
    phone: string;
    role: UserRole;
  }) => Promise<{ user_id: string }>;
  verifyOtp: (phone: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (token: string, password: string) => Promise<void>;
}

type AuthContextValue = AuthState & AuthActions;

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // On app start: try to restore session via refresh token
  useEffect(() => {
    const restoreSession = async () => {
      try {
        const refreshToken = await SecureStore.getItemAsync('refreshToken');
        if (!refreshToken) {
          setIsLoading(false);
          return;
        }

        const refreshed = await api.refreshToken();
        if (!refreshed) {
          await api.clearTokens();
          setIsLoading(false);
          return;
        }

        // Fetch user profile after successful refresh
        const res = await api.get<{ success: boolean; data: PublicUser }>(
          '/users/me'
        );
        if (res.success) {
          setUser(res.data);
        }
      } catch {
        await api.clearTokens();
      } finally {
        setIsLoading(false);
      }
    };

    restoreSession();
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await authEndpoints.login({ email, password });
    if (res.success) {
      await api.setTokens(res.data.access_token, res.data.refresh_token);
      setUser(res.data.user);
    }
  }, []);

  const register = useCallback(
    async (params: {
      email: string;
      password: string;
      full_name: string;
      phone: string;
      role: UserRole;
    }) => {
      const res = await authEndpoints.register(params);
      if (res.success) {
        return { user_id: res.data.user_id };
      }
      throw new Error('Registration failed');
    },
    []
  );

  const verifyOtp = useCallback(async (phone: string, code: string) => {
    await authEndpoints.verifyOtp({ phone, code });
  }, []);

  const logout = useCallback(async () => {
    try {
      await authEndpoints.logout();
    } catch {
      // Best effort — clear local state regardless
    }
    await api.clearTokens();
    setUser(null);
  }, []);

  const forgotPassword = useCallback(async (email: string) => {
    await authEndpoints.forgotPassword(email);
  }, []);

  const resetPassword = useCallback(
    async (token: string, password: string) => {
      await authEndpoints.resetPassword(token, password);
    },
    []
  );

  const value: AuthContextValue = {
    user,
    isLoading,
    isAuthenticated: user !== null,
    login,
    register,
    verifyOtp,
    logout,
    forgotPassword,
    resetPassword,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
