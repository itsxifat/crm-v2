/** lib/support/constants.js — words, limits and rules of support tickets. Pure (browser and server). */

export const STATUS = {
  OPEN:        { label: 'Open',                 client: 'Open',             variant: 'primary' },
  IN_PROGRESS: { label: 'In progress',          client: 'In progress',      variant: 'warning' },
  WAITING:     { label: 'Waiting for customer', client: 'Waiting for you',  variant: 'purple'  },
  RESOLVED:    { label: 'Resolved',             client: 'Resolved',         variant: 'success' },
}
export const STATUSES = Object.keys(STATUS)

export const URGENCY = {
  LOW:    { label: 'Low',    hint: 'A question or a small change, no rush', variant: 'default' },
  MEDIUM: { label: 'Medium', hint: 'Something is wrong, work can go on',    variant: 'primary' },
  HIGH:   { label: 'High',   hint: 'Something important is not working',    variant: 'orange'  },
  URGENT: { label: 'Urgent', hint: 'Everything has stopped',                variant: 'danger'  },
}
export const URGENCIES = Object.keys(URGENCY)

export const TASK = {
  TODO:        { label: 'To do',       variant: 'default' },
  IN_PROGRESS: { label: 'In progress', variant: 'warning' },
  DONE:        { label: 'Done',        variant: 'success' },
}
export const TASK_STATUSES = Object.keys(TASK)

export const KIND = {
  EMPLOYEE:   { label: 'Employee',   plural: 'Employees',   variant: 'default' },
  FREELANCER: { label: 'Freelancer', plural: 'Freelancers', variant: 'purple'  },
  AGENCY:     { label: 'Agency',     plural: 'Agencies',    variant: 'indigo'  },
  VENDOR:     { label: 'Supplier',   plural: 'Suppliers',   variant: 'teal'    },
}
export const KINDS = Object.keys(KIND)

const MB = 1024 * 1024
export const LIMITS = { subject: 150, body: 10000, task: 200, files: 10, fileBytes: 20 * MB, totalBytes: 45 * MB, people: 30, tasks: 100 }

// Any file is fine except programs: staff open what customers send.
const PROGRAMS = /\.(exe|msi|msix|bat|cmd|com|scr|pif|cpl|dll|jar|js|jse|vbs|vbe|wsf|wsh|hta|ps1|psm1|reg|lnk|apk|app|dmg|pkg|deb|rpm|sh|command|scpt|iso|img)$/i
export const isProgram = (name) => PROGRAMS.test(String(name ?? '').trim())

export function fileSize(n) {
  const b = Number(n) || 0
  return b >= MB ? `${(b / MB).toFixed(b >= 10 * MB ? 0 : 1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`
}

/** Why these files can't go with one message, or null. Takes [{ name, size }]. */
export function filesProblem(files) {
  if (files.length > LIMITS.files) return `Up to ${LIMITS.files} files at a time`
  for (const f of files) {
    if (isProgram(f.name)) return `${f.name}: program files can't be attached. Put it in a ZIP if we asked for it`
    if (f.size > LIMITS.fileBytes) return `${f.name} is larger than ${fileSize(LIMITS.fileBytes)}`
    if (!f.size) return `${f.name} is empty`
  }
  if (files.reduce((n, f) => n + f.size, 0) > LIMITS.totalBytes) return `Together the files are larger than ${fileSize(LIMITS.totalBytes)}`
  return null
}

/** Where a person opens a ticket, by the panel they use. */
export const PANEL = { EMPLOYEE: '/admin/support', FREELANCER: '/freelancer/support', AGENCY: '/freelancer/support', VENDOR: '/vendor/support', CLIENT: '/client/support' }
