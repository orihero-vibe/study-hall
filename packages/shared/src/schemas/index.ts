import { z } from 'zod';
import { USER_ROLES } from '../constants/index.js';

// ============================================================
// AUTH SCHEMAS
// ============================================================

export const registerSchema = z.object({
  email: z
    .string()
    .min(1, 'Email is required')
    .email('Invalid email address')
    .toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters'),
  full_name: z
    .string()
    .min(1, 'Full name is required')
    .max(100, 'Full name must be 100 characters or fewer')
    .trim(),
  phone: z
    .string()
    .min(1, 'Phone is required')
    .regex(/^\+?[1-9]\d{1,14}$/, 'Invalid phone number'),
  role: z.enum(USER_ROLES as [string, ...string[]]) as z.ZodEnum<['parent', 'tutor', 'admin']>,
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z
    .string()
    .min(1, 'Email is required')
    .email('Invalid email address')
    .toLowerCase(),
  password: z
    .string()
    .min(1, 'Password is required'),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const otpVerifySchema = z.object({
  phone: z
    .string()
    .min(1, 'Phone is required')
    .regex(/^\+?[1-9]\d{1,14}$/, 'Invalid phone number'),
  code: z
    .string()
    .length(6, 'OTP code must be exactly 6 digits')
    .regex(/^\d{6}$/, 'OTP code must contain only digits'),
});

export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;

export const otpSendSchema = z.object({
  phone: z
    .string()
    .min(1, 'Phone is required')
    .regex(/^\+?[1-9]\d{1,14}$/, 'Invalid phone number'),
});

export type OtpSendInput = z.infer<typeof otpSendSchema>;

export const refreshTokenSchema = z.object({
  refresh_token: z.string().min(1, 'Refresh token is required'),
});

export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().email('Invalid email address'),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Token is required'),
  newPassword: z.string().min(8, 'Password must be at least 8 characters'),
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

// ============================================================
// PROFILE SCHEMAS
// ============================================================

export const updateUserSchema = z.object({
  full_name: z
    .string()
    .min(1)
    .max(100)
    .trim()
    .optional(),
  phone: z
    .string()
    .regex(/^\+?[1-9]\d{1,14}$/, 'Invalid phone number')
    .optional(),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const createStudentSchema = z.object({
  full_name: z
    .string()
    .min(1, 'Full name is required')
    .max(100)
    .trim(),
  grade: z
    .string()
    .regex(/^(K|[1-9]|1[0-2])$/, 'Grade must be K or 1-12'),
  subjects: z
    .array(z.string().min(1).max(50))
    .min(1, 'At least one subject is required')
    .max(10, 'Maximum 10 subjects allowed'),
});

export type CreateStudentInput = z.infer<typeof createStudentSchema>;

export const updateStudentSchema = createStudentSchema.partial();

export type UpdateStudentInput = z.infer<typeof updateStudentSchema>;

export const updateTutorProfileSchema = z.object({
  full_name: z.string().min(1).max(100).trim().optional(),
  bio: z.string().max(500).trim().optional(),
  subjects: z
    .array(z.string().min(1).max(50))
    .min(1)
    .max(20)
    .optional(),
  hourly_rate_cents: z
    .number()
    .int('Rate must be a whole number of cents')
    .min(2000, 'Minimum rate is $20.00')
    .optional(),
  photo_url: z.string().url().optional(),
});

export type UpdateTutorProfileInput = z.infer<typeof updateTutorProfileSchema>;

// ============================================================
// LOCATION SCHEMAS
// ============================================================

export const createLocationSchema = z.object({
  name: z.string().min(1).max(100).trim(),
  address: z.string().min(1).max(300).trim(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  description: z.string().max(300).trim().optional(),
  house_rules: z.string().max(500).trim().optional(),
  seating_capacity: z.number().int().min(1).max(500),
  revenue_share_type: z.enum(['platform', 'split']).default('platform'),
});

export type CreateLocationInput = z.infer<typeof createLocationSchema>;

export const updateLocationSchema = createLocationSchema.partial();

export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;

// ============================================================
// SESSION SCHEMAS
// ============================================================

export const createSessionSchema = z.object({
  tutor_id: z.string().uuid(),
  student_id: z.string().uuid(),
  location_id: z.string().uuid(),
  subject: z.string().min(1).max(100),
  scheduled_start: z.string().datetime({ message: 'scheduled_start must be ISO-8601' }),
});

export type CreateSessionInput = z.infer<typeof createSessionSchema>;

export const cancelSessionSchema = z.object({
  cancellation_reason: z.string().max(500).optional(),
});

export type CancelSessionInput = z.infer<typeof cancelSessionSchema>;

// ============================================================
// AVAILABILITY SCHEMAS
// ============================================================

export const availabilitySlotSchema = z.object({
  day_of_week: z.number().int().min(0).max(6),
  start_time: z.string().regex(/^\d{2}:\d{2}$/, "Time must be in HH:MM format"),
  end_time: z.string().regex(/^\d{2}:\d{2}$/, "Time must be in HH:MM format"),
});

export type AvailabilitySlotInput = z.infer<typeof availabilitySlotSchema>;

export const availabilityOverrideSchema = z.object({
  override_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  is_available: z.number().int().min(0).max(1),
  start_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Time must be in HH:MM format")
    .optional(),
  end_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Time must be in HH:MM format")
    .optional(),
});

export type AvailabilityOverrideInput = z.infer<typeof availabilityOverrideSchema>;

// ============================================================
// CREDENTIAL / TUTOR ADMIN SCHEMAS
// ============================================================

export const credentialUploadSchema = z.object({
  type: z.enum(['degree', 'teaching_license', 'state_id']),
});

export type CredentialUploadInput = z.infer<typeof credentialUploadSchema>;

export const rejectTutorSchema = z.object({
  reason: z.string().min(1, 'Reason is required').max(500),
});

export type RejectTutorInput = z.infer<typeof rejectTutorSchema>;

// ============================================================
// MESSAGE SCHEMAS
// ============================================================

export const sendMessageSchema = z.object({
  content: z
    .string()
    .min(1, 'Message content is required')
    .max(1000, 'Message must be 1000 characters or fewer'),
});

export type SendMessageInput = z.infer<typeof sendMessageSchema>;
