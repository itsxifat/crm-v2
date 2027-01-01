// Central model registry — import from here to ensure all models are registered
// before any populate() calls that reference other models.

export { default as User }              from './User.js'
export { default as Employee }          from './Employee.js'
export { default as EmployeeOnboarding } from './EmployeeOnboarding.js'
export { default as Client }            from './Client.js'
export { default as Freelancer }        from './Freelancer.js'
export { default as Vendor }            from './Vendor.js'
export { default as Lead, LeadActivity } from './Lead.js'
export { default as Project }           from './Project.js'
export { default as ProjectVendor }     from './ProjectVendor.js'
export { default as ProjectExpense }    from './ProjectExpense.js'
export { default as ProjectRenewal }    from './ProjectRenewal.js'
export { default as ProjectPayment }   from './ProjectPayment.js'
export { default as Task }              from './Task.js'
export { default as Milestone }         from './Milestone.js'
export { default as Timesheet }         from './Timesheet.js'
export { default as Invoice } from './Invoice.js'
export { default as CombinedInvoice }   from './CombinedInvoice.js'
export { default as Payment }           from './Payment.js'
export { default as Transaction }       from './Transaction.js'
export { default as VendorPayment }     from './VendorPayment.js'
export { default as FreelancerAssignment }   from './FreelancerAssignment.js'
export { default as SalaryPayout }      from './SalaryPayout.js'
export { default as SalarySlip }        from './SalarySlip.js'
export { default as SalaryRevision }    from './SalaryRevision.js'
export { default as Agreement }         from './Agreement.js'
export { default as Document }          from './Document.js'
export { default as Attachment }        from './Attachment.js'
export { default as Comment }           from './Comment.js'
export { default as Message }           from './Message.js'
export { default as Notification }      from './Notification.js'
export { default as Attendance }        from './Attendance.js'
export { default as Leave }             from './Leave.js'
export { default as AuditLog }          from './AuditLog.js'
export { default as CompanyMembership } from './CompanyMembership.js'
export { default as PasswordResetRequest } from './PasswordResetRequest.js'
export { default as Setting }           from './Setting.js'
export { default as EditRequest }       from './EditRequest.js'
export { default as CustomRole }            from './CustomRole.js'
export { default as PricingCategory }       from './PricingCategory.js'
export { default as ProjectDiscussion }     from './ProjectDiscussion.js'
export { default as Quotation }             from './Quotation.js'
export { default as Purchase }              from './Purchase.js'
export { default as Department }            from './Department.js'

// ── Finance: money accounts & reconciliation ──
export { default as MoneyAccount }          from './MoneyAccount.js'
export { default as Reconciliation }        from './Reconciliation.js'

// ── Tax & VAT ──
export { default as TaxEntry }              from './TaxEntry.js'
export { default as TaxCode }               from './TaxCode.js'
export { default as TaxFiling }             from './TaxFiling.js'
export { default as CreditNote }            from './CreditNote.js'

// ── Inventory & assets ──
export { default as AssetCategory }         from './AssetCategory.js'
export { default as InventoryLocation }     from './InventoryLocation.js'
export { default as Asset }                 from './Asset.js'
export { default as AssetEvent }            from './AssetEvent.js'
export { default as StockItem }             from './StockItem.js'
export { default as StockMovement }         from './StockMovement.js'
export { default as PurchaseBill }          from './PurchaseBill.js'
export { default as DepreciationRun }       from './DepreciationRun.js'
export { default as AssetAudit }            from './AssetAudit.js'

// ── Mail (shared mailboxes) ──
export { default as MailAccount }           from './MailAccount.js'
export { default as MailFolder }            from './MailFolder.js'
export { default as MailMessage }           from './MailMessage.js'
export { default as MailOutbox }            from './MailOutbox.js'

// ── Integrations: Enfinito Pay & encloud ──
export { default as PaymentLink }           from './PaymentLink.js'
export { default as OnlinePayment }         from './OnlinePayment.js'
export { default as EncloudLink }           from './EncloudLink.js'
export { default as IntegrationEvent }      from './IntegrationEvent.js'
export { default as EnvoSync }              from './EnvoSync.js'
export { default as NcomSync }              from './NcomSync.js'
export { default as CallLog }               from './CallLog.js'

// ── WhatsApp (Meta Cloud API) ──
export { default as WhatsAppMessage }       from './WhatsAppMessage.js'
export { default as DocumentLink }          from './DocumentLink.js'
export { default as DetailsRequest }        from './DetailsRequest.js'

// ── Organizer ──
export { default as Organizer }             from './Organizer.js'
export { default as OrganizerCalendar }     from './OrganizerCalendar.js'
export { default as OrganizerEvent }        from './OrganizerEvent.js'
export { default as OrganizerTodoList }     from './OrganizerTodoList.js'
export { default as OrganizerTodo }         from './OrganizerTodo.js'
export { default as OrganizerNote }         from './OrganizerNote.js'

// ── Mobile app ──
export { default as MobileDevice }          from './MobileDevice.js'
export { default as PushPreference }        from './PushPreference.js'
export { default as PushBroadcast }         from './PushBroadcast.js'

// ── Support tickets ──
export { default as SupportTicket }         from './SupportTicket.js'
export { default as TicketMessage }         from './TicketMessage.js'
export { default as TicketTask }            from './TicketTask.js'
