import type {
  ApiSuccessResponse,
  StudentProfile,
  ParentProfile,
} from '@studyhall/shared';
import { api } from '../client';

export interface CreateStudentRequest {
  full_name: string;
  grade: string;
  subjects: string[];
}

export interface UpdateStudentRequest {
  full_name?: string;
  grade?: string;
  subjects?: string[];
}

export const parentEndpoints = {
  getProfile: () =>
    api.get<ApiSuccessResponse<ParentProfile>>('/parents/me'),

  updateProfile: (body: Partial<ParentProfile>) =>
    api.patch<ApiSuccessResponse<ParentProfile>>('/parents/me', body),

  getStudents: () =>
    api.get<ApiSuccessResponse<StudentProfile[]>>('/parents/me/students'),

  createStudent: (body: CreateStudentRequest) =>
    api.post<ApiSuccessResponse<StudentProfile>>('/parents/me/students', body),

  updateStudent: (studentId: string, body: UpdateStudentRequest) =>
    api.patch<ApiSuccessResponse<StudentProfile>>(
      `/parents/me/students/${studentId}`,
      body
    ),

  deleteStudent: (studentId: string) =>
    api.delete<ApiSuccessResponse<{ message: string }>>(
      `/parents/me/students/${studentId}`
    ),
};
