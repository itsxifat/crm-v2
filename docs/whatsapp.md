# WhatsApp (Meta Cloud API)

Every WhatsApp message the CRM sends goes from the business's own WhatsApp Business number through Meta's official
Cloud API: quotations, invoices, payment details, due reminders, payment confirmations and the paid invoice to clients;
portal invites to new clients; onboarding, new accounts, approvals and missing details to staff, freelancers and agencies. The wording is
the Enfinito template pack (*Enfinito · WhatsApp Message Templates*, October 2026). No message carries a password.

The Enfinito Cloud gateway (`api.enfinito.cloud`, the old *Staff notifications* accounts) is no longer used. Its saved
accounts (Setting `whatsapp_accounts`) are ignored and can be deleted.

## The messages

### Billing (clients)

| Template | When it goes | Sent by |
|---|---|---|
| `enf_svc_quotation` | *Send quotation* on a quotation (a draft is then marked sent), or when it is marked sent | staff / automatic |
| `enf_svc_invoice` | When an invoice is issued (draft → sent), or *Send invoice* | automatic / staff |
| `enf_svc_payment_details` | *Send payment details*; also the WhatsApp button of an invoice's payment link | staff |
| `enf_svc_reminder` | 3 days before the due date while unpaid, or *Send reminder* | scheduled / staff |
| `enf_svc_overdue` | The day after the due date, then every 7 days while unpaid (at most 4), or *Send overdue reminder* | scheduled / staff |
| `enf_svc_slip_received` | *Slip received*: the client sent a transfer slip, accounts will check it | staff |
| `enf_svc_payment_received` | A bank transfer (also BEFTN, RTGS, NPSB) is confirmed (Payment Confirmations, Record payment, a transaction): "bank transfer verified", with the balance left, ৳ 0 once paid | automatic |
| `enf_svc_payment_confirmed` | The same for every other payment recorded by staff (cash, cheque, mobile wallet, card), naming the payment method | automatic |
| `enf_svc_payment_success` | The client paid online with Enfinito Pay, with the gateway's transaction ID | automatic |
| `enf_svc_invoice_paid` | The last payment lands (after the confirmation above), or *Send paid invoice* | automatic / staff |

### Accounts

| Template | When it goes | Instead of (Enfinito Cloud) |
|---|---|---|
| `enf_portal_invite` | A client is added (or a person on a client): the one-time activation link `/activate/<token>`, 7 days | — (email only before) |
| `enf_portal_activated` | The client saved their password for the first time (not when the link is opened) | — |
| `enf_staff_onboarding` | HR sends a new hire the onboarding form: the link `/onboarding/<token>` and its deadline | `enfinito_onboarding_invite` |
| `enf_staff_account` | An employee account is created: the login email; the password goes by email only | `enfinito_employee_credentials` (had the password) |
| `enf_staff_profile_review` | To HR: a new hire completed their profile, button to `/admin/employees/<id>` | `enfinito_profile_review` |
| `enf_profile_approved` | An employee's profile or a freelancer's / agency's verification is approved | `enfinito_profile_approved` |
| `enf_partner_invite` | A freelancer or agency is added: the link to set their password `/freelancer/invite/<token>` | `enfinito_freelancer_invite` (had the password) |
| `enf_details_request` | Staff ask an employee, freelancer or agency for what is missing on their record: the link `/my-details/<token>`, 7 days | — |
| `enf_details_update` | The same when nothing is missing: check what is on file and change what is out of date | — |

`enf_portal_invite` and `enf_portal_activated` are the pack's (Part 2) with its bracketed values set: the company name,
and 7 days (the CRM's activation link). The others are written in the pack's style. Meta rejects utility templates
that read like account verification or sign-in (*INCORRECT_CATEGORY*), so `enf_portal_invite` says "set up your access"
instead of the pack's "verify your account and set your password", and `enf_staff_account` does not mention logging in
or passwords. They go to the number the
person was added with (a client's: the contact's mobile, else the company phone), when WhatsApp is on and *Client
portal* / *Team & partners* is switched on under *Automatic messages*.

The two *details* messages are only ever sent by staff. They name what is missing in general words (*payment details,
identity details*), never a value, and ask people not to send account or ID numbers in the chat.

### Missing details

**People → Missing details** lists the active employees, freelancers and agencies with what each one has missing (payout
details, phone, address, ID, documents…) and how far their last link got: sent, delivered, read, opened, partly filled,
filled in, expired. Tick people and *Send on WhatsApp*, or *Send again* on one row, also for someone who has already
filled everything in. The same card is on each profile, with their payout details. What counts as missing is in
`lib/details/fields.js`.

The link opens a form without signing in. What they save goes onto their account at once.

- One working link per person, for 7 days. A new one switches off the old one. It closes once nothing is missing.
- Account, ID and phone numbers on file show only their last digits. A new account number is typed twice.
- Changed payout details are reported to the person (bell and email) and to whoever sent the link; to Super Admins too
  when an account on file was replaced.
- *Copy link* (someone without a number, or not on WhatsApp) needs *View Salaries, Rates & Bank Details* and
  *View Identity / KYC Numbers*: the link can set both.
- More than 5 people at once are queued and sent in the background; 100 at most per send.

Permissions: *Edit Employees*, *Manage Freelancers*, *Manage Agencies*, each for its own kind.

### New Year message

**System → New Year message** (Super Admin) sends `enf_new_year` to customers, leads, employees, freelancers and
agencies: a picture with the greeting under it, in one message. The picture is attached (a template with an *image
header*), not a link.

- **Picture.** The CRM's card for the year (`public/whatsapp/new-year-<year>.png`), or any JPG / PNG up to 5 MB added
  with *Use another picture*; 1200 × 628 fits best. It is uploaded to Meta when *Send* is pressed. For a year without a
  card, add one. The year is a value in the text, so the approved template serves every year.
- **Who.** Everyone listed, less whoever is unticked. Each number gets it once a year, even when the person is in two
  lists or *Send* is pressed again; numbers it failed for are tried again. Left out: people without a number, resigned or
  disabled accounts, and people who stopped business messages on WhatsApp. Envo / NCOM accounts are those products'
  users, not customers, and are not listed.
- **When.** Now, or at a chosen time (Dhaka) up to 14 days ahead, which can be cancelled until then. It can be scheduled
  while Meta still reviews the template: messages that come due wait for the approval, for at most a day.
- **Marketing.** Meta counts a greeting as *Marketing*, not *Utility*: it costs more per message, and Meta may hold back
  marketing messages from people who got many lately (*Failed*, with the reason).

### Changes to the pack's billing texts

The pack's five `enf_svc_*` billing templates are used word for word, except:

- **Amounts carry their currency** in the value (`৳ 45,000`, `$ 1,200`) instead of a fixed `৳ {{4}}`, so one template
  fits invoices in any currency.
- **The bank lines** (`[Bank Name]`, `[Account no]`…) are filled from the accounts chosen under *Payment details* when
  the CRM submits the templates: the bank account(s) in the pack's layout, then mobile wallets (`*bKash (merchant):* …`).
- **The buttons** ("View Invoice", "View Receipt", "View Quotation") open `<CRM address>/doc/<token>`: the document
  without signing in, with *Download PDF*, *Pay online* (when Enfinito Pay is on and something is due) and the bank
  details. The token is 32 random characters, not the invoice number, which anyone could guess.
- **Pay Online.** The invoice, payment-details and both reminder templates have a second button, *Pay Online*, and a
  line saying so above the bank details: the invoice's Enfinito Pay link `<CRM address>/pay/<token>`
  (`lib/paymentLinks.js`, one active link per invoice). It charges what is due when the client opens it (less money
  waiting in Payment Confirmations), so an old reminder never asks for the wrong amount, and a paid invoice says so.
  The payment is booked by itself (`bookOnlinePayment`): the invoice is credited with exactly that amount. PayStation
  may add its fee on top at checkout; the customer pays it, and it is neither credited nor booked as revenue. The
  invoice shows it as "PayStation fee · Total charged" (`ProjectPayment.customerPaid`). VAT is part of the invoice's
  total whether its prices were entered with or without VAT, so the link charges it once, and the VAT split is made on
  the credited amount exactly as for a bank transfer. Until Enfinito Pay is connected (Configuration → Integrations),
  the link page says online payment is not available and the bank details still apply.

The pack has no quotation, payment-details, cash / cheque payment, online-payment or paid-invoice template; those five
are written in its style. Every automatic message goes once per event (an invoice issued, a payment, a reminder stage); none waits for the
others, and none ever holds up what triggered it. Invoices that belong to Envo or NCOM never get these: their customers
pay inside Envo / NCOM (never to the bank account or on a CRM payment link). They get their own, below.

### Envo & NCOM bills

The pack's Part 3 / Part 4 names, for customers who pay inside the product:

| Template | When it goes | Buttons |
|---|---|---|
| `envo_payment_due` / `ncom_payment_due` | An unpaid bill that has waited 30 minutes in the CRM (a customer paying at checkout gets none), not past its due date, at most two weeks old; or *Send bill* on the invoice | View Invoice (the CRM's copy, `/doc/<token>`), Pay Now |
| `envo_payment_reminder` / `ncom_payment_reminder` | The *due reminder* days before its due date, if still unpaid, never on the day of the bill; or *Send reminder* | View Invoice, Pay Now |
| `envo_payment_success` / `ncom_payment_success` | Each payment the product reports, with the gateway's transaction id and the balance left (no separate paid-invoice message) | View Receipt |

*Pay Now* opens the bill in Envo (`https://envo.enfinito.cloud/billing/invoices/<Envo invoice id>`: Envo shows its sign-in
on any address, then that page) and NCOM's billing page (`https://ncom.bd/billing`, NCOM has no page per bill); the
addresses are in `lib/products/catalog.js`. Neither product has a pay link that works without signing in. The pack's plan
name and "valid until" are not sent to the CRM, so the invoice number, what it is for and the balance stand in for them.
On the CRM's invoice page (`/doc/<token>`) an unpaid product bill shows as due, with *Pay in Envo / NCOM* instead of bank
details. Switch: *Automatic messages → Envo & NCOM bills*. Bills and reminders go within the reminder hours; receipts at
once. Neither Envo nor NCOM sends WhatsApp messages itself, so nothing is sent twice.

**Reminders** go between the chosen hour (10:00 Dhaka by default) and 21:00, at most one a day per invoice, and only
for an invoice issued before that day. A reminder stage the CRM missed (it was off) is still sent up to two days late,
not later; an invoice overdue longer than the schedule gets nothing more on its own. Money a client reported but
accounts have not confirmed yet is taken off before deciding a reminder is needed.

## Setting it up

**At Meta** (once):

1. [Meta for Developers](https://developers.facebook.com/apps) → create an app of type **Business** → add **WhatsApp**,
   connected to the Enfinito business portfolio. Add the business's real number under *WhatsApp → API Setup* (Meta's
   test number only reaches five listed numbers). Note the **Phone number ID** and **WhatsApp Business account ID**.
2. A token that does not expire: *Business settings → Users → System users* → add one (Admin) → *Add assets*: the app
   and the WhatsApp account (full control) → *Generate new token* with `whatsapp_business_messaging` and
   `whatsapp_business_management`, expiry *Never*.
3. *App settings → Basic → App secret*.
4. A payment method on the WhatsApp account (WhatsApp Manager), or sending stops after the free allowance.

**In the CRM**, *Configuration → WhatsApp* (Super Admin):

1. **Connection**: phone number ID, WhatsApp Business account ID, access token, app secret → **Save** → **Test
   connection** (shows the number, its display name and quality rating). *Send Meta's test message* sends Meta's
   `hello_world` to your own number.
2. **Webhook**: in the Meta app, *WhatsApp → Configuration → Webhook → Edit*: the callback URL and verify token shown
   here, then subscribe to `messages` and `message_template_status_update`. Without it messages still go, but stay
   "Sent" (no delivered / read / failed) and clients' replies are not seen.
3. **Payment details**: tick the bank account (and wallets) clients pay into. They become the templates' bank lines.
4. **Message templates** → **Submit to Meta**. Meta reviews each, usually within minutes; the list shows *Approved*,
   *In review* or *Rejected* with Meta's reason. If the bank details change later, **Update at Meta** edits the four
   templates that carry them; they go back to Meta's review and are sent again once approved.
5. **Automatic messages**: on by default; switch off what should not go on its own, and set the reminder days.
6. Switch on **Send messages to clients on WhatsApp**.

Live and demo on one WhatsApp account: the button address is part of each template, so give the demo its own name
prefix (*Template names and language*, e.g. `demo` → `demo_svc_invoice`, `demo_portal_invite`, `demo_envo_payment_due`…)
and submit its templates separately. With the default prefix `enf` the Envo / NCOM ones keep the pack's names
(`envo_payment_due`).

## Where staff see it

- **Invoice page → WhatsApp** (issued invoices): the buttons for what can be sent now, each opening the message exactly
  as the client will read it, with another number if needed; what was sent (by whom, or *Auto*) with *Sent → Delivered →
  Read*, failures with Meta's reason in plain words, and the client's replies; the next automatic reminder.
- **Quotation page → WhatsApp**: *Send quotation* and its history.
- **Configuration → WhatsApp → Message log**: everything, filterable (not sent, replies, automatic).
- A client's reply notifies whoever sent the message it answers (Super Admins for automatic ones).

Permissions: sending from an invoice needs *Send Invoices*; from a quotation *Edit Quotations*; seeing the card the
matching *View*. Numbers are masked without *View Email & Phone*. Every send is in the activity log (entity `WHATSAPP`).

The number used is the client's contact person's mobile, else the company phone (a Bangladeshi mobile is preferred over
a landline); a quotation's own recipient phone comes first.

## How it works

| | |
|---|---|
| `lib/whatsapp/settings.js` | Setting `whatsapp_meta`; token and app secret sealed with `ENCRYPTION_MASTER_KEY`, served masked |
| `lib/whatsapp/graph.js` | Graph API calls: send a template, read the number, list / create / edit templates, webhook signature |
| `lib/whatsapp/templates.js` | The template texts (pure; the settings screen shows them) |
| `lib/whatsapp/accounts.js` | Portal invites, onboarding, new accounts, approvals, partner invites, details links (`@/lib/whatsapp`) |
| `lib/details/` | Missing details: the fields and their checks (`fields.js`), links and saving (`service.js`) |
| `lib/whatsapp/billing.js` | Composing each message, staff sends, the automatic hooks, the reminder schedule, the invoice card |
| `lib/whatsapp/outbox.js` | `WhatsAppMessage` rows: send, retry, statuses from the webhook, replies; template approval cache |
| `lib/whatsapp/newYear.js` | The New Year message: who gets it, the picture, scheduling (`/api/whatsapp/new-year`) |
| `lib/whatsapp/documents.js` | `DocumentLink` tokens and the `/doc/<token>` page's data; payment details |
| `lib/whatsapp/worker.js` | Every minute: queued retries; every 10 minutes: reminders (Mongo lease, one process) |

Hooks: `settleInvoicePayment()` (every client payment) → `onInvoiceSettled`; `issueDraftInvoice()` → `onInvoiceIssued`;
`PATCH /api/quotations/:id/status` to SENT → `onQuotationSent`. Routes: `/api/whatsapp/panel`, `/api/whatsapp/send`,
`/api/settings/whatsapp/{meta,meta/test,templates,messages}`, `/api/webhooks/whatsapp` (GET verify, POST events signed
`X-Hub-Signature-256`), `/api/doc/:token` and the page `/doc/:token` (public), `/api/details-requests` (staff), `/api/my-details/:token` and the page
`/my-details/:token` (public), `POST /api/cron/whatsapp` (`x-cron-secret`,
`?force=1` ignores the sending hours) for deployments with `WHATSAPP_WORKER=off`.

A message Meta is busy for (rate limits, timeouts) stays *Queued* and is tried again after 1, 5, 15, 60 and 180
minutes; anything else fails at once with the reason. A send cut off by a restart is marked failed, never sent twice.

Development: `WHATSAPP_GRAPH_URL` points the CRM at a local stand-in for `https://graph.facebook.com`:
`scripts/mock-whatsapp-graph.mjs` (Meta's checks on templates and sends, signed status webhooks, simulated replies).
