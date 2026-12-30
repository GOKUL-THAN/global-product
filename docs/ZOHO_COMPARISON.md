# Global Minds Business Suite compared with Zoho (2026-12-24)

Zoho's catalogue was read from <https://www.zoho.com/all-products.html> on 2026-12-24. ManageEngine
products and Zoho's free one-off tools are left out. Zoho is compared app by app, not feature by
feature: "has a counterpart" means the job can be done here, not that the depth matches Zoho's.

## 1. Zoho apps with a counterpart here

| Zoho | Here | Notes |
|---|---|---|
| CRM, Bigin | CRM | Territories, stage rules, quotes, merge of duplicates |
| Books, Invoice | Books | GST, GSTR-3B summary, reverse charge, cess, bank reconciliation |
| Inventory | Inventory | Reservations, backorders, transfers, drop-ship, landed cost |
| Billing | Billing | Subscriptions; taking money needs a payment gateway |
| Expense | Expense | |
| Payroll | People → Payroll | No statutory filing or bank transfer |
| People, Shifts | People | Attendance, leave, shifts |
| Recruit | Recruit | Including referrals |
| Projects | Projects | Board, timeline, critical path, task files |
| Desk | Desk | Teams, escalation, custom forms, help centre |
| Campaigns, Marketing Automation, LandingPage | Campaigns | Drip journeys and landing pages; sending needs an email provider |
| Commerce | Commerce | Online store over Inventory |
| Sign | Sign | See the PDF stamping gap below |
| WorkDrive | WorkDrive | Versions, comparison, text search, retention |
| Analytics | Analytics | Custom metrics, dashboards, PDF and CSV |
| Forms | Forms | |
| Flow | Automation | Parallel paths, approvals, webhooks |
| Creator, Tables | Creator | Rules and simple pages; no scripting language |
| Mail | Mail | In-app mail with rules; external mail needs SMTP/IMAP |
| Bookings | Bookings | New |
| Cliq | Chat | New; refresh-based, not live push |
| Survey | Surveys | New |

## 2. Only partly covered

| Zoho | What exists | What is missing |
|---|---|---|
| Learn, TrainerCentral | Courses and enrolments in People | Course content, video, quizzes, certificates |
| SalesIQ | Help-widget chat | Visitor tracking, live routing, bots |
| TeamInbox | A group address in Mail | A shared inbox with assignment |
| Procurement, Spend | Purchase requests and orders, expenses | Vendor bidding, cards, spend controls |
| Directory, OneAuth | Roles, MFA, SSO setup | Directory sync, a separate authenticator app |

## 3. Zoho apps with no counterpart

Each of these is a product of its own. None was built.

- **Sales and marketing:** POS, RouteIQ, Voice, Social, Backstage, Domains, Sites, Webinar, LeadChain,
  CommunitySpaces, PageSense, Publish, Thrive, TouchPoint, CommandCenter, Linkthread
- **Service:** Assist, Lens, FSM, DAP, Solo
- **Office and collaboration:** Writer, Sheet, Show, Office Integrator, PDF Editor, Meeting, Connect,
  Notebook, Vani, Calendar, ToDo, CPaaS
- **HR, legal, finance:** Workerly, Contracts, Practice, Checkout, Payments, ERP
- **IT and developer:** Vault, Catalyst, eProtect, QEngine, RPA, Ulaa, Toolkit, Fortify, Qntrl,
  Apptics, MCP, DataPrep, Embedded BI, Sprints, BugTracker, IoT
- **Industry apps:** MedScribe, Healthcare CRM, LOS, Real Estate CRM, Campus, Classes, RetailIQ
- **AI:** Zia Agents, Zia Chat and Zia Search (the suite's assistant covers a small part)
- **Platforms:** mobile apps, desktop apps, browser extensions, marketplace

## 4. Gaps inside the existing apps

| Gap | Why it is still open |
|---|---|
| Signatures stamped into the signed PDF | Needs a PDF library to be installed |
| Streaming AI replies, semantic search | Needs an AI key and an embeddings provider to build and test |
| Database row-level security | A change to how every request reaches the database |
| Translations, feature flags | Not started |
| Drag-and-drop automation canvas | Steps can be dragged into order; there is no free canvas |
| Creator scripts and visual page designer | Validation rules and block pages only |
| Frontend unit tests; browser tests for the new screens | Not written |

## 5. Needs an account, key or server from the owner

Email (SMTP/IMAP), payment gateway, SMS/WhatsApp, telephony, Claude API key, live OIDC/SAML provider
and SCIM, object storage (S3/R2), antivirus server, GST e-invoice and e-way bill portals, bank feeds,
DSC/Aadhaar eSign, Redis, and a production host with a domain and certificates.
