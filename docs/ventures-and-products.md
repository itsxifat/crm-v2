# Ventures & products in finance

Every financial figure — income, expense, profit or loss, margin, receivables and the monthly trend —
can be split by **venture** (Enfinito Tech, Enfinito Studio, …) and by **product** (Envo, Ncom, …).
A product is a business unit of its own, not part of a venture.

## The business unit

Every money record carries one **unit** (or is split between several, see
[Projects with several ventures](#projects-with-several-ventures)):

| Shown as | Stored as | Meaning |
|---|---|---|
| *Enfinito Tech* | `VENTURE:ENTECH` | a venture |
| *Envo (product)* | `PRODUCT:ENVO` | a product |
| *Company / shared* | `COMPANY` | company-wide income or a shared cost |
| *Unassigned* | `null` | an old record that could not be placed (new records never are) |

The unit is fixed when the money is recorded. Changing a project's venture later does not move the
income and costs already recorded.

**Shared costs.** A salary follows the employee's venture. Every other shared cost goes to
*Company / shared*: rent, utilities, bank charges, depreciation, tax penalties, purchases. It is
shown beside the ventures and products, so a venture's profit is its profit **before overheads**.

## Projects with several ventures

A project can be done by more than one venture: a brand launch where Enstudio does the identity,
Entech the website and Enmark the campaign.

**The project.** On *New project* (and when editing), pick every venture that works on it. The first
one picked is the **lead**: it gives the project code its prefix (ENST…) and takes anything that is
not divided. *Make lead* changes it. The project list shows the lead and "+2"; the project page
shows them all ("Enstudio + Entech + Enmark"). Searching or filtering projects by a venture finds
every project it works on, lead or not.

**The invoice.** Each invoice line names the venture that did that work (the *Venture* column on the
invoice form). For a project with several ventures, a new invoice starts with one line per venture.
Under the lines, *By venture* shows what each venture is charging and its share. The printed
invoice and the client's copy show the venture on every line and the same *By venture* block.

- The shares come from the line values **before discount and VAT**.
- Every payment on the invoice (manual, online, tax withheld) and every credit-note refund is
  booked to the ventures in that ratio. A ৳ 10,000 payment on a 60 / 40 invoice books ৳ 6,000 to
  one venture and ৳ 4,000 to the other.
- A line without a venture, or with one that is not on the project, goes to the lead.
- An invoice whose lines all name one venture is booked to that venture, as before.

**The expense.** Any expense can be divided between ventures: tick *Split between ventures* and
enter what each one carries. The amounts must add up to the expense. This works on the project
page (*New expense*), in *My Expenses* and in *Add transaction → Expense*. For a project with
several ventures the split starts with its ventures, divided evenly. Without a split, the expense
goes to one venture: the lead, or another of the project's ventures chosen on the form.

Finance can change the split until the expense is paid: *Payment requests → Review → Change*
(next to *Venture / product*). When it is paid, the payment is booked with the split. After that
the split is fixed, like any recorded amount.

**What stays the same.** Projects and invoices made before this keep their one venture. A project
payment recorded without an invoice is booked to the lead venture.

## Recording income and expenses

Choosing the venture or product is **required** whenever someone records income or an expense. The
CRM fills it in when it knows it, and *Company / shared* is always a valid choice.

| Money in or out | Unit |
|---|---|
| Invoice payment: manual, project payment, online (Enfinito Pay, encloud), tax withheld | The invoice's unit, or its venture split; else its project's (lead) venture; else Company |
| Credit-note refund | As the invoice, split included |
| Envo's and NCOM's own sales, pushed by their servers ([envo.md](envo.md), [ncom.md](ncom.md)) | `PRODUCT:ENVO` / `PRODUCT:NCOM`, gateway charges too |
| Standalone invoice (no project) | Chosen on the invoice form |
| New expense, reimbursement, My Expenses | Chosen on the form, or split; with a project, one of its ventures (the lead by default) |
| Project expense | The project's lead venture, another of its ventures, or a split, chosen on the form |
| Freelancer or agency payment | The project's lead venture |
| Paying an expense | The expense's unit or split, else its project's venture, else Company |
| Salary | The employee's venture, else Company (a freelancer's salary: Company) |
| Other income, interest received, bank charge (Finance → Movements) | Chosen on the form (Company by default) |
| Purchase bills, assets (purchase, repair, disposal), depreciation, transfer fees, tax deposits and penalties | Company |
| Capital, drawings, loans, transfers between accounts | Company (not in the P&L) |

*Record payment* shows the unit it will book to. For an invoice it cannot be changed there. For an
unpaid expense, *Change* sets its venture or split before it is paid.

## Reports

- **Accounts → Ventures & products**: one row per unit for the chosen period (the current fiscal
  year, July–June, by default) with income, expense, profit, margin and what is still to be received,
  plus a totals row. *Company / shared* and *Unassigned* are listed when they have figures. Open a
  row for its month-by-month figures; *View transactions* lists that unit's transactions.
- **P&L** and **Overview** have a unit selector (all units, or one).
- **Transactions** has a unit filter and a *Venture / product* column.

The figures use exactly the P&L rules: only income and expenses that count in the P&L, reversals
netted, VAT and SD left out of income.

**Split records** count in each of their ventures for that venture's share: in the *Ventures &
products* report, in P&L and Overview for one venture, and on the dashboard. Receivables of a split
invoice are divided the same way. Totals are the same as without the split. Filtering *Transactions*
by a venture lists every row it has a part in; the *Venture / product* column shows the largest part
and "+1" (hover for the whole split).

**Who sees what.** Super Admin, and anyone given *See every venture and product in finance reports*
(`finance.units.all`), sees every unit. Everyone else sees only the venture on their employee profile
(and a note saying so); without a venture they see no figures. Grant it through custom roles or
individual permissions (*People → Roles*).

## Correcting a unit

*Transactions → row menu → Change venture / product.* It is allowed in open periods. In a locked
period only a row that is still *Unassigned* can be placed. Every change is in the activity log.

For a split row this puts **all** of it in the one unit chosen (the dialog says so). It needs every
unit of the split to be one the person may see.

## Setting up ventures and products

*Configuration → Ventures* and *Configuration → Products*: add, edit, or deactivate. The id
(letters A–Z and digits, up to 12) is set when the venture or product is created and never changes.
A deactivated venture or product is no longer offered on forms, but its history still reports. One
that records still use cannot be removed: deactivate it instead. This includes a venture that is
only one of a project's ventures, or only a part of a split invoice or expense.

## Records from before ventures and products

`scripts/backfill-finance-units.js` places the records saved before units existed. It only fills
records that have no unit yet, never overwrites one, and is safe to run again.

```bash
npm run db:backfill-finance-units              # dry run: what it would set, and what stays Unassigned
npm run db:backfill-finance-units -- --apply   # write
```

| Record | Placed by |
|---|---|
| Expense | Its project's venture, else its own venture; salary: the employee's venture (a freelancer's: Company); purchase bills and asset repairs: Company |
| Invoice | Its project's venture (standalone invoices stay Unassigned) |
| Transaction | The row it reverses (for a reversal); the expense it paid; its project's venture; salary: the employee's venture (a freelancer's: Company); the invoice it settled; Company for transfers, capital, drawings, loans, adjustments, tax, purchases and assets, depreciation, bank charges and interest |

Everything else stays *Unassigned* and the dry run lists it by category, with its P&L amount: for
example manual income without a project, "Other income", rent, or settlements of standalone
invoices. Place those with *Change venture / product*. A salary whose employee has no venture also
stays Unassigned: set the venture on the employee and run the script again.

## For developers

Use these helpers rather than working a unit out somewhere else.

- **`lib/units.js`** (client-safe): `COMPANY_UNIT`, `UNASSIGNED` (the query value for `unit: null`),
  `ventureUnit(id)`, `productUnit(id)`, `parseUnit(unit)` → `{ kind, id }` or null,
  `isValidUnit(unit, config)` (Company, or an id in `crm_config`, active or not),
  `unitOptions(config, { includeInactive })` (ventures, products, Company), `unitLabel(unit, config)`.
  Splits: `unitSharesOf(row)` → `[{ unit, share }]` (one entry for an unsplit row), `isSplit(row)`,
  `unitSharesLabel(row, config, { money })`, `checkSplitInput(entries, { total, config })` (the server
  rule: two or more valid units, no repeats, amounts adding up to `total`), `splitFromAmounts`,
  `cleanSplits`. Projects and invoice lines: `projectVentureIds(project)` (lead first),
  `checkProjectVentures({ venture, ventures }, config)`, `withLineVentures(items, project, config)`
  (gives every line a valid venture and works out the invoice's `unit` and `unitSplits`),
  `ventureTotals(items)`.
- **Split shape.** `Transaction.unitSplits: [{ unit, share }]`; `Invoice.unitSplits` and
  `ProjectExpense.unitSplits: [{ unit, amount, share }]`. Absent when not split; when present it has
  two or more entries, shares add up to 1, sorted largest first, and `unit` is the largest (the
  lead). Code that reads only `unit` still sees one sensible unit.
- **Projects**: `Project.ventures` (lead first); `Project.venture` stays and is always the lead.
  Invoice lines carry `venture` and a `ventureLabel` snapshot.
- **`lib/finance/ledger.js`**: `postMoneyEntry({ …, unit })` stores a unit string as given (its shape
  is checked: a malformed one is a 422; the config is not — routes check a person's choice with
  `isValidUnit`). Without a unit: `VENTURE:<project.venture>` when `projectId` names a project with a
  venture, else `COMPANY`; never null. `unitSplits: [{ unit, share }]` books a split (its lead becomes
  `unit`; malformed ⇒ 422). `reverseMoneyEntry` copies the original's unit and split, null included,
  so a pair always nets to zero in each unit. `createTransfer` books every row to `COMPANY`.
  `settleInvoicePayment` and credit-note refunds take the invoice's split (`invoiceUnitSplits`);
  `payExpense` takes the expense's.
- **`lib/finance/scope.js`** (server): `financeScope(session)` → `{ all: true }` or
  `{ all: false, units: ['VENTURE:<Employee.venture>'] }` (empty without a venture);
  `scopeFilter(scope, field = 'unit')` → `{}`, or the rows whose `field` or `<field>Splits.unit` is in
  scope (an empty list matches nothing). Every finance report applies it.
- **`app/api/accounts/_lib/unitScope.js`**: report routes filter with `unitFilter` (matches `unit` or
  any split unit) and then scale with `rowsInView(rows, scope, unit)` (the part of each row in view),
  `rowsByUnit(rows)` (one copy per unit) or `invoicesInView` / `invoiceUnitShares` for receivables.
  Use these, not `row.unit`, whenever amounts are added up per unit.
- **Models**: `Transaction.unit` (index `{ unit: 1, date: 1 }`, and `{ 'unitSplits.unit': 1, date: 1 }`),
  `ProjectExpense.unit`, `Invoice.unit`. `ProjectExpense.venture` stays as it was. Products live in `crm_config.products`
  (`[{ id, label, description, active }]`); `useConfig()` exposes `products`, `productOptions` and
  `unitOptions`, and `components/finance/UnitSelect.jsx` is the picker.
- **API**: `GET /api/accounts/units-report?from&to` (`finance.reports.view`, scoped). The `unit` query
  parameter on `GET /api/transactions`, `/api/accounts/pl-report` and `/api/accounts/summary` takes a
  unit value or `UNASSIGNED`. `POST /api/transactions` requires `unit`; `PATCH /api/transactions/[id]`
  re-tags one (a split row: wholly, and its split is removed).
  `POST /api/projects` and `PUT /api/projects/[id]` take `ventures` (lead first; `venture` alone still
  means a one-venture project). Invoice `items[].venture` sets each line's venture.
  `POST /api/expenses` and `POST /api/projects/[id]/expenses` take `unitSplits: [{ unit, amount }]`
  (or `unit`, one of the project's ventures). `PATCH /api/expenses/[id]` with
  `{ action: 'split', unitSplits }` or `{ action: 'split', unit }` changes a PENDING expense
  (`finance.payments.confirm`, as for paying it; 422 once paid, 409 when it was paid meanwhile).
