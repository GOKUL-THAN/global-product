import { redirect } from 'next/navigation';

/** Self-registration is closed: the academy's administrator creates every account. */
export default function RegisterPage() {
  redirect('/login?closed=1');
}
