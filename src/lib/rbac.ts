import type { UserRole } from '@prisma/client';

/** Each sign-in tab accepts only its own kind of account. */
export const LOGIN_PORTALS = {
  student: { label: 'Student', roles: ['STUDENT'] },
  parent: { label: 'Parent', roles: ['PARENT'] },
  teacher: { label: 'Teacher', roles: ['TEACHER', 'MENTOR'] },
} as const;

export type LoginPortal = keyof typeof LOGIN_PORTALS;

export function isLoginPortal(value: unknown): value is LoginPortal {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(LOGIN_PORTALS, value);
}

export type Permission =
  | 'admin:dashboard'
  | 'users:read'
  | 'users:write'
  | 'users:role_change'
  | 'courses:read'
  | 'courses:write'
  | 'courses:publish'
  | 'subjects:write'
  | 'questions:read'
  | 'questions:write'
  | 'questions:publish'
  | 'tests:write'
  | 'exams:write'
  | 'enquiries:read'
  | 'enquiries:write'
  | 'admissions:manage'
  | 'tuitions:manage'
  | 'batches:manage'
  | 'attendance:mark'
  | 'payments:read'
  | 'payments:write'
  | 'refunds:approve'
  | 'activities:manage'
  | 'colleges:manage'
  | 'cms:manage'
  | 'testimonials:manage'
  | 'notifications:send'
  | 'reports:read'
  | 'audit:read'
  | 'settings:manage'
  | 'monitoring:read'
  | 'security:manage'
  | 'approvals:review'
  | 'teacher:portal'
  | 'parent:portal'
  | 'student:portal';

export const ADMIN_PANEL_ROLES: UserRole[] = [
  'SUPER_ADMIN',
  'ACADEMIC_ADMIN',
  'FINANCE_ADMIN',
  'CONTENT_EDITOR',
  'ADMISSION_COUNSELLOR',
];

export const TEACHER_PORTAL_ROLES: UserRole[] = [
  'TEACHER',
  'MENTOR',
  'ACADEMIC_ADMIN',
  'SUPER_ADMIN',
];

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  SUPER_ADMIN: [
    'admin:dashboard',
    'users:read',
    'users:write',
    'users:role_change',
    'courses:read',
    'courses:write',
    'courses:publish',
    'subjects:write',
    'questions:read',
    'questions:write',
    'questions:publish',
    'tests:write',
    'exams:write',
    'enquiries:read',
    'enquiries:write',
    'admissions:manage',
    'tuitions:manage',
    'batches:manage',
    'attendance:mark',
    'payments:read',
    'payments:write',
    'refunds:approve',
    'activities:manage',
    'colleges:manage',
    'cms:manage',
    'testimonials:manage',
    'notifications:send',
    'reports:read',
    'audit:read',
    'settings:manage',
    'monitoring:read',
    'security:manage',
    'approvals:review',
    'teacher:portal',
  ],
  ACADEMIC_ADMIN: [
    'admin:dashboard',
    'users:read',
    'users:write',
    'courses:read',
    'courses:write',
    'courses:publish',
    'subjects:write',
    'questions:read',
    'questions:write',
    'questions:publish',
    'tests:write',
    'exams:write',
    'enquiries:read',
    'enquiries:write',
    'admissions:manage',
    'tuitions:manage',
    'batches:manage',
    'attendance:mark',
    'activities:manage',
    'colleges:manage',
    'testimonials:manage',
    'notifications:send',
    'reports:read',
    'monitoring:read',
    'approvals:review',
    'teacher:portal',
  ],
  FINANCE_ADMIN: [
    'admin:dashboard',
    'payments:read',
    'payments:write',
    'refunds:approve',
    'enquiries:read',
    'reports:read',
    'notifications:send',
  ],
  ADMISSION_COUNSELLOR: [
    'admin:dashboard',
    'users:read',
    'enquiries:read',
    'enquiries:write',
    'admissions:manage',
    'courses:read',
    'notifications:send',
  ],
  CONTENT_EDITOR: [
    'admin:dashboard',
    'courses:read',
    'courses:write',
    'subjects:write',
    'questions:read',
    'questions:write',
    'exams:write',
    'activities:manage',
    'colleges:manage',
    'cms:manage',
    'testimonials:manage',
  ],
  TEACHER: [
    'teacher:portal',
    'courses:read',
    'questions:read',
    'questions:write',
    'tests:write',
    'attendance:mark',
  ],
  MENTOR: [
    'teacher:portal',
    'courses:read',
    'questions:read',
    'questions:write',
    'attendance:mark',
  ],
  PARENT: ['parent:portal'],
  STUDENT: ['student:portal'],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  const perms = ROLE_PERMISSIONS[role];
  return Array.isArray(perms) && perms.includes(permission);
}

export function getPortalHome(role: UserRole): string {
  switch (role) {
    case 'STUDENT':
      return '/student/dashboard';
    case 'PARENT':
      return '/parent/dashboard';
    case 'TEACHER':
    case 'MENTOR':
      return '/teacher/dashboard';
    default:
      if (ADMIN_PANEL_ROLES.includes(role)) return '/admin';
      return '/login';
  }
}

export function getPermissionsForRole(role: UserRole): Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}
