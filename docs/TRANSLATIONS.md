# Translations

English, Hindi and Arabic. **Every Hindi and Arabic string is machine-made and has not been reviewed by a person.** Each message file says so in `_meta.reviewed`. A reviewer who has checked a file sets it to `true`. Legal, payroll and tax wording needs particular care.

- The English text is the key. Web: `apps/web/src/messages/<language>/`. Server: `apps/api/src/i18n/<language>/`.
- `node scripts/i18n-check.mjs` fails on untranslated text or a missing key.
- Arabic uses Western digits (0-9). Currency stays INR. PDF files are still English only.
- Names of products and formats (GST, GSTIN, PDF, CSV) are not translated.

## Glossary

Use these words everywhere.

| English | Hindi | Arabic |
|---|---|---|
| Dashboard | डैशबोर्ड | لوحة المعلومات |
| Organization | संगठन | المؤسسة |
| Customer | ग्राहक | العميل |
| Vendor / Supplier | विक्रेता / आपूर्तिकर्ता | البائع / المورّد |
| Contact | संपर्क | جهة الاتصال |
| Account (CRM) | खाता | الحساب |
| Lead | लीड | العميل المحتمل |
| Deal | सौदा | الصفقة |
| Quote | कोटेशन | عرض السعر |
| Invoice | चालान | الفاتورة |
| Bill | बिल | فاتورة المورّد |
| Credit note / Debit note | क्रेडिट नोट / डेबिट नोट | إشعار دائن / إشعار مدين |
| Payment | भुगतान | الدفعة |
| Journal | जर्नल | دفتر اليومية |
| Stock | स्टॉक | المخزون |
| Warehouse | गोदाम | المستودع |
| Purchase order / Sales order | खरीद आदेश / विक्रय आदेश | أمر الشراء / أمر البيع |
| Employee | कर्मचारी | الموظف |
| Leave | अवकाश | الإجازة |
| Payroll / Payslip | पेरोल / वेतन पर्ची | الرواتب / قسيمة الراتب |
| Ticket | टिकट | التذكرة |
| Project / Task | परियोजना / कार्य | المشروع / المهمة |
| Campaign | अभियान | الحملة |
| Approval / Approve / Reject | अनुमोदन / स्वीकृत करें / अस्वीकार करें | الموافقة / موافقة / رفض |
| Save / Cancel / Delete / Edit / Add | सहेजें / रद्द करें / हटाएँ / संपादित करें / जोड़ें | حفظ / إلغاء / حذف / تعديل / إضافة |
| Status / Draft / Sent / Paid / Overdue | स्थिति / ड्राफ़्ट / भेजा गया / भुगतान हो गया / अतिदेय | الحالة / مسودة / مُرسلة / مدفوعة / متأخرة |
| Search / Settings / Sign out | खोजें / सेटिंग्स / साइन आउट | بحث / الإعدادات / تسجيل الخروج |
| Amount / Total / Tax / Date | राशि / कुल / कर / तारीख़ | المبلغ / الإجمالي / الضريبة / التاريخ |
