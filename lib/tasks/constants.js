/** lib/tasks/constants.js — words, limits and rules of tasks. Pure (browser and server). */

export const STATUS = {
  TODO:        { label: 'To do',       variant: 'default' },
  IN_PROGRESS: { label: 'In progress', variant: 'primary' },
  IN_REVIEW:   { label: 'To check',    variant: 'purple'  },
  COMPLETED:   { label: 'Done',        variant: 'success' },
  CANCELLED:   { label: 'Cancelled',   variant: 'default' },
}
export const STATUSES = Object.keys(STATUS)
export const isOpen = (t) => t.status === 'TODO' || t.status === 'IN_PROGRESS'

export const PRIORITY = {
  LOW:    { label: 'Low',    variant: 'default', weight: 1 },
  MEDIUM: { label: 'Medium', variant: 'primary', weight: 2 },
  HIGH:   { label: 'High',   variant: 'orange',  weight: 3 },
  URGENT: { label: 'Urgent', variant: 'danger',  weight: 4 },
}
export const PRIORITIES = Object.keys(PRIORITY)

export const STARS = { 1: 'Poor', 2: 'Below what was asked', 3: 'As asked', 4: 'Good', 5: 'Excellent' }

/** How much of the project the person doing the task sees. */
export const SHARE = {
  TASK:   { label: 'Only the task',     hint: 'They are not told which project it belongs to' },
  CHOSEN: { label: 'Chosen details',    hint: 'They see what you tick, next to the task' },
  FULL:   { label: 'The whole project', hint: 'They can open the project page until the task is finished' },
}
export const SHARE_LEVELS = Object.keys(SHARE)

/** The details that can be ticked. `money`: only someone who sees project money may share it. */
export const SHARE_FIELDS = {
  name:        { label: 'Project name and ID' },
  status:      { label: 'Project status' },
  dates:       { label: 'Start date and deadline' },
  description: { label: 'Description' },
  brief:       { label: 'Brief' },
  client:      { label: 'Customer', hint: 'the company name, never phone or email' },
  team:        { label: 'People on the project' },
  milestones:  { label: 'Milestones' },
  files:       { label: 'Files link' },
  value:       { label: 'Project value', money: true },
}
export const SHARE_KEYS = Object.keys(SHARE_FIELDS)
/** In the log for managers only: to the person doing the task it would say that something is kept back. */
export const SHARE_LOG = 'changed which project details are shared'
export const DEFAULT_SHARE = { level: 'CHOSEN', fields: ['name', 'status', 'dates'] }

export const LIMITS = { title: 200, description: 20000, note: 5000, reason: 1000, links: 10, link: 2000, checklist: 50, checkText: 300, people: 50, submissions: 50, hours: 10000, log: 300 }

export const SORTS = { due: 'Deadline', recent: 'Newest', priority: 'Priority' }
