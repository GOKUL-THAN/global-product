import AccountSecurity from '@/components/account/AccountSecurity';

export const metadata = { title: 'Messages' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <div className="max-w-5xl mt-6">
        <AccountSecurity />
      </div>
    </>
  );
}
