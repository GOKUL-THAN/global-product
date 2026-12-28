import type { Metadata } from 'next';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import PageHero from '@/components/layout/PageHero';
import FaqBlock from '@/components/seo/FaqBlock';
import EnquiryCta from '@/components/seo/EnquiryCta';
import RelatedLinks from '@/components/seo/RelatedLinks';
import { pageMetadata } from '@/lib/seo';

export const metadata: Metadata = pageMetadata({
  title: 'சென்னை பெரும்பாக்கம் டியூஷன் சென்டர் — JEE, NEET, CBSE | Global Minds Academy',
  description: 'பெரும்பாக்கம், சென்னையில் 6 முதல் 12 ஆம் வகுப்பு வரை டியூஷன், JEE மற்றும் NEET பயிற்சி, ஆன்லைன் வகுப்புகள். இலவச டெமோ வகுப்புக்கு +91 95974 37333.',
  path: '/ta',
});

const SECTIONS = [
  { h: 'பள்ளிப் பாட டியூஷன்', p: '6 முதல் 12 ஆம் வகுப்பு மாணவர்களுக்கு CBSE, ICSE, தமிழ்நாடு மாநிலப் பாடத்திட்டம், மெட்ரிகுலேஷன், IB மற்றும் IGCSE பாடத்திட்டங்களில் டியூஷன் வழங்கப்படுகிறது. கணிதம், இயற்பியல், வேதியியல், உயிரியல், கணினி அறிவியல் உள்ளிட்ட பாடங்கள் கற்பிக்கப்படுகின்றன.' },
  { h: 'JEE மற்றும் NEET பயிற்சி', p: 'JEE Main, JEE Advanced மற்றும் NEET UG தேர்வுகளுக்குப் பயிற்சி அளிக்கிறோம். பாடக் கருத்துகள், தினசரி பயிற்சி வினாக்கள், வாராந்திரத் தேர்வுகள் மற்றும் தவறுகளை ஆய்வு செய்யும் வகுப்புகள் இதில் அடங்கும்.' },
  { h: 'சிறிய வகுப்புகள், இரு மொழிகளில் கற்பித்தல்', p: 'ஒவ்வொரு குழுவிலும் அதிகபட்சம் 15 மாணவர்கள். ஆங்கிலம் மற்றும் தமிழில் கற்பிக்கப்படுவதால், மாணவர்கள் தங்களுக்கு எளிதான மொழியில் சந்தேகங்களைக் கேட்கலாம்.' },
  { h: 'தமிழ்நாடு முழுவதும் ஆன்லைன் வகுப்புகள்', p: 'எங்கள் நேரடி வகுப்பு மையம் சென்னை பெரும்பாக்கத்தில் மட்டுமே உள்ளது. மற்ற ஊர்களில் உள்ள மாணவர்கள் நேரலை ஆன்லைன் வகுப்புகளில் சேரலாம்.' },
  { h: 'மொழிப் பயிற்சி', p: 'ஜப்பானிய, ஜெர்மன் மற்றும் பிரெஞ்சு மொழி வகுப்புகள் உள்ளன. JLPT, Goethe, DELF தேர்வுகளுக்கான தயாரிப்பும் வழங்கப்படுகிறது. சான்றிதழ்கள் அந்தந்தத் தேர்வு அமைப்புகளால் மட்டுமே வழங்கப்படும்.' },
];

const FAQS = [
  { q: 'டியூஷன் சென்டர் எங்கே உள்ளது?', a: 'பெரும்பாக்கம் மெயின் ரோடு, பெரும்பாக்கம் பேருந்து நிலையம் அருகில், சென்னை 600 100.' },
  { q: 'வகுப்பு நேரங்கள் என்ன?', a: 'திங்கள் முதல் சனி வரை காலை 8 முதல் இரவு 8 வரை. ஞாயிற்றுக்கிழமை முன்பதிவின் அடிப்படையில்.' },
  { q: 'டெமோ வகுப்பு உண்டா?', a: 'ஆம், இலவச டெமோ வகுப்பு உண்டு. +91 95974 37333 என்ற எண்ணில் அழைக்கவும் அல்லது WhatsApp செய்யவும்.' },
  { q: 'ஆன்லைன் வகுப்புகள் உள்ளனவா?', a: 'ஆம். நேரலை ஆன்லைன் வகுப்புகள் மூலம் வீட்டிலிருந்தே படிக்கலாம்.' },
];

export default function TamilPage() {
  return (
    <>
      <Navbar />
      <main lang="ta">
        <PageHero crumbs={[{ label: 'Home', href: '/' }, { label: 'தமிழ்' }]} badge="பெரும்பாக்கம், சென்னை" title="சென்னை பெரும்பாக்கத்தில் டியூஷன் மற்றும் JEE, NEET பயிற்சி" text="Global Minds Academy — 2020 முதல் மாணவர்களுக்குக் கற்பித்து வருகிறது." actions={[{ label: 'இலவச டெமோ வகுப்பு', href: '/contact', accent: true }]} />
        <section className="section-padding">
          <div className="container-wide max-w-3xl space-y-8">
            {SECTIONS.map((s) => (
              <div key={s.h}>
                <h2 className="section-title mb-3">{s.h}</h2>
                <p className="leading-loose text-slate-700">{s.p}</p>
              </div>
            ))}
          </div>
        </section>
        <FaqBlock faqs={FAQS} title="அடிக்கடி கேட்கப்படும் கேள்விகள்" />
        <RelatedLinks title="மேலும் அறிய" links={[{ label: 'பள்ளி டியூஷன்', href: '/school-tuition' }, { label: 'JEE பயிற்சி', href: '/jee' }, { label: 'NEET பயிற்சி', href: '/neet' }, { label: 'வகுப்பு நேரங்கள் மற்றும் கட்டணம்', href: '/batches' }, { label: 'மொழி வகுப்புகள்', href: '/languages' }, { label: 'தொடர்புக்கு', href: '/contact' }]} />
        <EnquiryCta />
      </main>
      <Footer />
    </>
  );
}
