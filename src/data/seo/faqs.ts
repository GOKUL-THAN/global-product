import type { Faq } from '@/lib/seo';

/** Site-wide questions parents and students ask. Only facts the academy already publishes. */
export const FAQ_GROUPS: { title: string; faqs: Faq[] }[] = [
  {
    title: 'About the academy',
    faqs: [
      { q: 'What is Global Minds Academy?', a: 'Global Minds Academy is a tuition and entrance-exam coaching centre in Perumbakkam, Chennai, teaching since 2020. It offers school tuition for Classes 6–12, JEE and NEET coaching, and language classes, in English and Tamil.' },
      { q: 'Where is Global Minds Academy located?', a: 'On Perumbakkam Main Road, near Perumbakkam Bus Terminus, Chennai 600 100. Students also come from nearby localities such as Sholinganallur, Medavakkam, Semmenchery, Navalur and Thoraipakkam.' },
      { q: 'Which is the best tuition centre near Perumbakkam?', a: 'That depends on your child. Compare teaching style, batch size, doubt support and test feedback in a demo class. Global Minds Academy limits batches to 15 students, offers one-to-one doubt sessions and teaches in English and Tamil.' },
    ],
  },
  {
    title: 'Courses',
    faqs: [
      { q: 'Does Global Minds Academy offer CBSE tuition?', a: 'Yes, for Classes 6–12. ICSE/ISC, Tamil Nadu State Board and Tamil Nadu Matriculation are also taught.' },
      { q: 'Does the academy provide IB and IGCSE tuition?', a: 'Yes. IB and Cambridge IGCSE tuition is available for Classes 6–12. Fees are shared on enquiry.' },
      { q: 'Is JEE coaching available?', a: 'Yes. JEE Main and JEE Advanced preparation covering Physics, Chemistry and Mathematics.' },
      { q: 'Is NEET coaching available?', a: 'Yes. NEET UG preparation covering Biology, Physics and Chemistry.' },
      { q: 'Does the academy teach Japanese, French or German?', a: 'Yes. Japanese, French and German classes are offered, including preparation for JLPT, DELF and Goethe examinations. Certificates are issued only by the official examination bodies.' },
    ],
  },
  {
    title: 'Classes and admission',
    faqs: [
      { q: 'Are online tuition classes available?', a: 'Yes. Live online classes run alongside classroom batches, so students anywhere in Tamil Nadu can join from home.' },
      { q: 'What are the class timings?', a: 'The centre is open Monday to Saturday, 8 AM to 8 PM, and on Sundays by appointment. Morning, evening and weekend batches are available; confirm the current timetable with the centre.' },
      { q: 'How can a student join?', a: 'Send an enquiry from the contact page, call or WhatsApp +91 95974 37333, attend a free demo class and then complete admission.' },
      { q: 'How can parents book a demo class?', a: 'Use the enquiry form on the contact page, or call or WhatsApp +91 95974 37333 with the student’s class, board and subjects.' },
    ],
  },
];
