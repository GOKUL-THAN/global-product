'use client';

import { useState } from 'react';
import { CheckCircle, Copy, Loader2, UserPlus } from 'lucide-react';

type CourseOption = {
  id: string;
  title: string;
};

type CreatedStudent = {
  student: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    status: string;
    loginId: string;
  };
  setupUrl: string;
  expiresAt: string;
};

type Role = 'STUDENT' | 'PARENT' | 'TEACHER' | 'ACADEMIC_ADMIN';
const ROLE_NAMES: Record<Role, string> = { STUDENT: 'student', PARENT: 'parent', TEACHER: 'teacher', ACADEMIC_ADMIN: 'admin' };

/** Extra fields each account type asks for: [key, label, input type]. */
const FIELDS: Record<Role, [string, string, string][]> = {
  STUDENT: [['dateOfBirth', 'Date of birth', 'date'], ['section', 'Section', 'text'], ['academicYear', 'Academic year', 'text']],
  PARENT: [['relationship', 'Relationship with student', 'text'], ['students', 'Children: student emails or user IDs, separated by commas', 'text']],
  TEACHER: [['employeeId', 'Employee ID', 'text'], ['department', 'Department', 'text'], ['subjects', 'Subjects, separated by commas', 'text']],
  ACADEMIC_ADMIN: [['employeeId', 'Employee ID', 'text'], ['department', 'Department', 'text']],
};

export default function CreateStudentForm({ courses, classes, canCreateAdmin }: { courses: CourseOption[]; classes: { id: string; name: string }[]; canCreateAdmin: boolean }) {
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [courseId, setCourseId] = useState('');
  const [role, setRole] = useState<Role>('STUDENT');
  const [createdStudent, setCreatedStudent] = useState<CreatedStudent | null>(null);
  const [error, setError] = useState('');
  const [copyMessage, setCopyMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setCreatedStudent(null);
    setCopyMessage('');
    setLoading(true);

    try {
      const response = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName,
          lastName,
          email,
          phone: phone || undefined,
          courseId: role === 'STUDENT' ? courseId || undefined : undefined,
          role,
          classId: role === 'STUDENT' ? extra.classId || undefined : undefined,
          ...Object.fromEntries(
            FIELDS[role].map(([key]) => [
              key,
              key === 'students' || key === 'subjects'
                ? (extra[key] ?? '').split(',').map((v) => v.trim()).filter(Boolean)
                : extra[key] || undefined,
            ])
          ),
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Unable to create the account.');
        return;
      }

      setCreatedStudent(data as CreatedStudent);
      setFirstName('');
      setLastName('');
      setEmail('');
      setPhone('');
      setCourseId('');
      setExtra({});
    } catch {
      setError('Network error. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const copySetupLink = async () => {
    if (!createdStudent) return;

    try {
      await navigator.clipboard.writeText(createdStudent.setupUrl);
      setCopyMessage('Setup link copied.');
    } catch {
      setCopyMessage('Copy was blocked. Select and copy the setup link below.');
    }
  };

  return (
    <section className="card p-5 sm:p-6 mb-8" aria-labelledby="create-student-heading">
      <div className="flex items-start gap-3 mb-5">
        <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
          <UserPlus className="w-5 h-5" aria-hidden="true" />
        </div>
        <div>
          <h2 id="create-student-heading" className="text-lg font-display font-bold text-gray-900">
            Create a new {ROLE_NAMES[role]} account
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            For students, parents and teachers. You will receive a one-time password setup link to share privately.
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="bg-danger-50 text-danger-700 px-4 py-3 rounded-xl text-sm mb-5">
          {error}
        </div>
      )}

      {createdStudent && (
        <div className="bg-success-50 border border-success-100 rounded-xl p-4 mb-5">
          <div className="flex items-start gap-2 text-success-800">
            <CheckCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                Account created for {createdStudent.student.firstName} {createdStudent.student.lastName}. User ID: <span className="font-mono">{createdStudent.student.loginId}</span>
              </p>
              <p className="text-sm mt-1">
                Share this link with the account holder. It expires {new Date(createdStudent.expiresAt).toLocaleString('en-IN')}.
                The link can be viewed here only until you leave or refresh this page.
              </p>
              <div className="flex flex-col sm:flex-row gap-2 mt-3">
                <input
                  aria-label="One-time password setup link"
                  readOnly
                  value={createdStudent.setupUrl}
                  onFocus={(event) => event.currentTarget.select()}
                  className="input-field text-xs"
                />
                <button type="button" onClick={copySetupLink} className="btn-secondary shrink-0">
                  <Copy className="w-4 h-4" aria-hidden="true" />
                  Copy link
                </button>
              </div>
              {copyMessage && <p role="status" className="text-sm mt-2">{copyMessage}</p>}
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="student-first-name" className="block text-sm font-medium text-gray-700 mb-1">First name</label>
          <input
            id="student-first-name"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            className="input-field"
            maxLength={100}
            autoComplete="given-name"
            required
          />
        </div>
        <div>
          <label htmlFor="student-last-name" className="block text-sm font-medium text-gray-700 mb-1">Last name</label>
          <input
            id="student-last-name"
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            className="input-field"
            maxLength={100}
            autoComplete="family-name"
            required
          />
        </div>
        <div>
          <label htmlFor="student-email" className="block text-sm font-medium text-gray-700 mb-1">Email address</label>
          <input
            id="student-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="input-field"
            autoComplete="email"
            required
          />
        </div>
        <div>
          <label htmlFor="student-phone" className="block text-sm font-medium text-gray-700 mb-1">Phone (optional)</label>
          <input
            id="student-phone"
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            className="input-field"
            maxLength={30}
            autoComplete="tel"
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="account-role" className="block text-sm font-medium text-gray-700 mb-1">Account type</label>
          <select id="account-role" value={role} onChange={(event) => setRole(event.target.value as Role)} className="input-field">
            <option value="STUDENT">Student</option>
            <option value="TEACHER">Teacher</option>
            <option value="PARENT">Parent</option>
            {canCreateAdmin && <option value="ACADEMIC_ADMIN">Admin</option>}
          </select>
        </div>
        {FIELDS[role].map(([key, label, type]) => (
          <label key={key} className={`block text-sm font-medium text-gray-700 ${key === 'students' ? 'sm:col-span-2' : ''}`}>
            {label}
            <input type={type} value={extra[key] ?? ''} onChange={(event) => setExtra({ ...extra, [key]: event.target.value })} className="input-field mt-1" />
          </label>
        ))}
        {role === 'STUDENT' && (
          <label className="block text-sm font-medium text-gray-700">
            Class / grade
            <select value={extra.classId ?? ''} onChange={(event) => setExtra({ ...extra, classId: event.target.value })} className="input-field mt-1">
              <option value="">Not set</option>
              {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        )}
        {role === 'STUDENT' && (
        <div className="sm:col-span-2">
          <label htmlFor="student-course" className="block text-sm font-medium text-gray-700 mb-1">
            Published course (optional)
          </label>
          <select
            id="student-course"
            value={courseId}
            onChange={(event) => setCourseId(event.target.value)}
            className="input-field"
          >
            <option value="">Create account without course enrolment</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>{course.title}</option>
            ))}
          </select>
        </div>
        )}
        <div className="sm:col-span-2">
          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <UserPlus className="w-4 h-4" aria-hidden="true" />}
            Create {ROLE_NAMES[role]} account
          </button>
        </div>
      </form>
    </section>
  );
}
