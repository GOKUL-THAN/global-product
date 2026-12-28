'use client';

import { Printer } from 'lucide-react';

/** Prints just the certificate it sits in; the browser's print dialog can also save it as a PDF. */
export default function PrintButton() {
  return (
    <button
      type="button"
      className="btn-secondary px-4 py-2 text-xs print:hidden"
      onClick={(e) => {
        const card = e.currentTarget.closest('.card');
        card?.classList.add('print-target');
        window.print();
        card?.classList.remove('print-target');
      }}
    >
      <Printer className="h-4 w-4" /> Print or save as PDF
    </button>
  );
}
