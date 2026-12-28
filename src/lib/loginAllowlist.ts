import prisma from '@/lib/db';

/**
 * Who may sign in: the listed accounts, and accounts an administrator created.
 * There is no self-registration. Passwords are still checked against the database.
 * LOGIN_ALLOWED_EMAILS replaces the list (comma separated); "*" lets every account sign in.
 */
const DEFAULT_ALLOWED = ['globalminds@gmail.com', 'student@demo.com', 'parent@demo.com', 'teacher@demo.com'];

/** Audit actions that only the admin panel writes. */
const ADMIN_CREATED = ['CREATE_STUDENT_ACCOUNT', 'CREATE_TEACHER_ACCOUNT', 'CREATE_PARENT_ACCOUNT', 'CREATE_ACADEMIC_ADMIN_ACCOUNT'];

export async function isLoginAllowed(user: { id: string; email: string }): Promise<boolean> {
  const configured = (process.env.LOGIN_ALLOWED_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const list = configured.length ? configured : DEFAULT_ALLOWED;
  if (list.includes('*') || list.includes(user.email.toLowerCase())) return true;
  return (await prisma.auditLog.count({ where: { entity: 'User', entityId: user.id, action: { in: ADMIN_CREATED } } })) > 0;
}
