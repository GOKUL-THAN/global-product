import Link from 'next/link';
import { Users } from 'lucide-react';

export default function NoChildren() {
  return (
    <div className="card p-10 text-center space-y-3">
      <Users className="w-10 h-10 text-amber-600 mx-auto" />
      <p className="text-sm text-gray-600">
        There is nothing to show yet. Link your child&apos;s account, then ask them to approve the request from their profile.
      </p>
      <Link href="/parent/children" className="btn-primary text-xs px-5 py-2.5 inline-flex">
        Link a Child Account
      </Link>
    </div>
  );
}
