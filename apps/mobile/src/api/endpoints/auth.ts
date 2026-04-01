import type {
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  RegisterResponse,
  OtpVerifyRequest,
  OtpSendRequest,
  RefreshTokenResponse,
  ApiSuccessResponse,
} from '@studyhall/shared';
import { api } from '../client';

export const authEndpoints = {
  login: (body: LoginRequest) =>
    api.post<ApiSuccessResponse<LoginResponse>>('/auth/login', body),

  register: (body: RegisterRequest) =>
    api.post<ApiSuccessResponse<RegisterResponse>>('/auth/register', body),

  verifyOtp: (body: OtpVerifyRequest) =>
    api.post<ApiSuccessResponse<{ message: string }>>('/auth/verify-otp', body),

  sendOtp: (body: OtpSendRequest) =>
    api.post<ApiSuccessResponse<{ message: string }>>('/auth/send-otp', body),

  refresh: (refreshToken: string) =>
    api.post<ApiSuccessResponse<RefreshTokenResponse>>('/auth/refresh', {
      refresh_token: refreshToken,
    }),

  logout: () =>
    api.post<ApiSuccessResponse<{ message: string }>>('/auth/logout'),

  forgotPassword: (email: string) =>
    api.post<ApiSuccessResponse<{ message: string }>>('/auth/forgot-password', {
      email,
    }),

  resetPassword: (token: string, password: string) =>
    api.post<ApiSuccessResponse<{ message: string }>>('/auth/reset-password', {
      token,
      password,
    }),
};
