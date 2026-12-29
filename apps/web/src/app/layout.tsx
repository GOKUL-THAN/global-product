import './globals.css';
import { I18nGate } from '@/components/i18n';
export const metadata = { title: 'GMT Business Suite' };
// Runs before the first paint: the saved choice (gm_theme, set in the app shell) wins, otherwise the device's preference.
const THEME = "try{var c=localStorage.getItem('gm_theme');document.documentElement.classList.toggle('dark',c?c==='dark':matchMedia('(prefers-color-scheme: dark)').matches)}catch(e){}";
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: THEME }} /></head><body><I18nGate>{children}</I18nGate></body></html>;
}
