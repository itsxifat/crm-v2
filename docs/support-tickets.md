# Support tickets

Customers report a problem from their own panel. Staff answer, put people on it and keep track of
the work, all in one conversation per ticket.

## What it does

- **Customers open tickets** from their dashboard, a project page or *Support* in the menu. They pick
  a project, a product they use or *Something else*, mark the urgency, write the issue and attach
  files. They follow the ticket there, reply, and can mark it resolved.
- **Staff answer** under *Support* in the admin panel. A reply always shows in the customer's panel and
  on their phone; tick *Also send by email* to send the same text by email. *Mail* and *Call* on the ticket
  open the mail composer and the phone with the customer already filled in.
- **Team notes** are for the people on the ticket. The customer never sees them.
- **Assign** one or several employees, freelancers, agencies or suppliers at once, with a piece of
  work and a due date for each if you like. They join the conversation, see it in their own panel and
  reply under their own name.
- **Work** lists every piece of work on all tickets, with who does it, its due date and its state.
- **Tasks.** An employee's ticket work also shows in their task panel. Once it is done, whoever gave it can
  give it stars there, and it counts in their score ([tasks.md](tasks.md)).

## Status

| Status | When |
|---|---|
| Open | New, or the customer wrote again |
| In progress | Set by staff, or when someone is given work on an open ticket |
| Waiting for customer | After a staff reply to an open ticket, unless another status was chosen |
| Resolved | Set by staff or the customer. A reply from the customer opens it again |

## Who may do what

| Person | Sees | Does |
|---|---|---|
| Customer | Tickets of their company, without notes, work or events | Open, reply, resolve |
| `support.manage`, or manager of the ticket's project | The ticket | Everything |
| Employee on the ticket | The ticket with its notes | Reply, set the status, do their work |
| Freelancer, agency or supplier on the ticket | The same, without the customer's contact details | Reply, do their work |
| `support.view`, or on the project's team | The ticket | Reads only |

Managers have both permissions by default. Roles → *Support* gives them to anyone else.

To the customer, everyone on our side is their own name marked *Support*. Whether someone is a
freelancer, an agency or a supplier is never shown.

## Products a customer uses

A customer can pick a product when one of these is true:

- their Envo or NCOM account is linked to the customer,
- they have an invoice for the product,
- staff ticked it under *Products and support* on the customer's page.

Products come from Configuration → Ventures & products. Someone who is known only to Envo or NCOM has
no CRM login and can't open tickets until they get access to the client panel.

## Who is told

| What happened | In the CRM and the app | By email |
|---|---|---|
| New ticket, or a customer reply | People on the ticket; its managers too while no employee is on it | Freelancers, agencies and suppliers on it |
| Staff reply | The customer | The customer, if *Also send by email* is ticked |
| Someone is assigned | That person | That person, unless they are an employee |

Freelancers, agencies and suppliers get one email per ticket until they have opened it again.

Emails use the *Support* address in Configuration → Email. A reply that could not be emailed says so
on the message, with *Send again*.

## People who are not verified yet

A freelancer, agency or employee whose profile is not approved can be put on a ticket, but the CRM
keeps them on their verification page until it is. The assign window says so.

## Suppliers

A supplier needs an email address on their record. The first time they are put on a ticket, the CRM
opens a login for them and emails them how to set a password. Their panel is `/vendor`, and it shows
only their own projects and tickets.

## Files

Up to 10 files with a message, 20 MB each and 45 MB together. Programs (`.exe`, `.apk`, `.bat`…) are
refused. Files are kept in `storage/uploads/support/` and opened through the ticket, so only people who
may read the message can open them. The web server must allow 50 MB per request
(`client_max_body_size 50m`).

## In the code

- `models/SupportTicket.js`, `TicketMessage.js`, `TicketTask.js`
- `lib/support/`: `access.js` (who may do what), `service.js` (everything that happens to a ticket),
  `serialize.js` (what each side is shown), `query.js` (lists and search)
- `app/api/support/` for staff and partners, `app/api/client/tickets/` for customers
- `components/support/`, used by all four panels

Deleting a project keeps its tickets.
