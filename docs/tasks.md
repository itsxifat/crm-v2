# Tasks and performance

*Tasks* in the menu holds the work of every employee: tasks with or without a project, and the work
given to them on support tickets. *Tasks → Performance* shows how they do on it.

## How a task goes

1. **Give it.** *Tasks → Assign task*, from anywhere in the CRM. A project is optional: without one it
   is a general task. The same form opens from an employee's page with that person already picked, and
   from a project's *Tasks* tab with that project filled in. Pick one employee or several (each gets a
   task of their own), a deadline with or without a time, the priority, steps and files. The list of
   employees shows how much each has open, what is late and who is on leave today.
2. **Do it.** The employee accepts or declines with a reason, ticks the steps, asks in the comments and
   adds the time spent.
3. **Hand it in** with a note, links or files. It can be taken back until it is checked.
4. **Check it.** Whoever gave the task, or the person picked under *Who checks it?*, gives 1 to 5 stars,
   or sends it back with what is missing and, if needed, a new deadline. Sent back after the deadline
   without a new one, it is due at the end of the next day.

An employee who needs longer presses *Ask for more time*. The checker gives the time or keeps the
deadline.

People can also write down tasks for themselves. Those need no check and have no score.

## The panel

| View | Shows |
|---|---|
| My work | Tasks given to me, and support tickets I am on |
| Given by me | What I gave or have to check |
| Everyone | All tasks (managers), or those on the projects someone manages |

*To check* holds what was handed in, asks for more time and was declined. Search looks in titles,
people, projects and tickets; the dates are the deadline.

## What the employee sees of the project

Chosen per task, and can be changed later:

| Choice | The employee sees |
|---|---|
| Only the task | Nothing about the project, not even that there is one |
| Chosen details | What is ticked: name and ID, status, dates, description, brief, customer, people, milestones, files link, project value |
| The whole project | The project page, until the task is finished or declined. Project money stays hidden |

New tasks start with name and ID, status and dates. The customer's phone and email are never shared, and
only someone who sees project money can share the value. What is kept back is also missing from search,
the dashboard, notifications and the phone app.

People on the project's team, and managers, can open the project anyway. Tasks from before this existed
open the whole project until they are finished.

## The score

Every finished and checked task gets a score from 0 to 100:

| Part | Counts | How |
|---|---|---|
| Quality | 50% | The stars: 1 star is 20, 5 stars are 100 |
| Deadlines | 35% | 100 on time, 70 one day late, 10 less for each day after that |
| Right first time | 15% | 100 when nothing is sent back, 60 after one return, 30 after two, then 0 |

- A part that can't be judged (no stars, no deadline) is left out and the others count for more.
- A late task that is not handed in counts 0 until it is.
- A person's score is the average of their tasks. Low priority counts once, medium twice, high three
  times and urgent four times.
- What counts is the day it was handed in, so a slow check is never the employee's delay. Each hand-in
  is held against the deadline it had then.
- Days on approved leave are not late days. Asking for more time before the deadline stops the clock
  until there is an answer.
- A deadline that had already passed when the work was given, or given to someone else, is left out.
- Only work given on or after the start day counts. Older work has no score and asks for no stars.
- Not scored: one's own tasks, cancelled and declined ones, and work waiting for its check.
- Work on support tickets counts too, with the ticket's urgency as its priority. Its stars are given in
  the panel under *Done*.

90 and up is *Excellent*, 75 *Good*, 60 *Fair*, below that *Needs attention*. A Super Admin changes the
three percentages and the start day (*Count work from*) under *Performance → What counts*; all scores are
worked out again. Moving the start day to today is a fresh start for everyone.

## Who may do what

| Person | Sees | Does |
|---|---|---|
| Super Admin, manager | Every task | Gives, changes, checks, cancels |
| Whoever gave or checks a task | That task | Changes and checks it |
| The project's manager | Tasks on the project | Changes and checks them |
| The employee doing it | That task | Accepts, hands in, asks for time |
| Customer | Tasks marked *The customer sees this task* | Sees the title, status and deadline |

Nobody checks their own work, managers included. Giving work to others takes `tasks.assign`; seeing
everybody's score takes `tasks.performance` (managers have both). Everyone sees their own score.

## Reminders

Between 9:00 and 20:00, in the CRM and the phone app: the day before the deadline to the employee, and
once when it has passed to the employee and the checker. A moved deadline counts as new.
`TASKS_WORKER=off` turns them off.

## The phone app

It uses the older addresses (`/api/tasks`, `/api/projects/:id/tasks`), which follow the same rules. *Done*
pressed by the employee hands the task in for checking. Hand-ins with files, asking for time and stars
are in the web panel.

## In the code

- `models/Task.js`, and `rating` on `models/TicketTask.js`
- `lib/tasks/`: `access.js` (who may do what), `service.js` (everything that happens to a task),
  `share.js` (what is shown of a project), `score.js` and `performance.js`, `query.js` (the panel),
  `legacy.js` (the older addresses), `worker.js` (reminders)
- `app/api/work/`, `components/tasks/`

Anything new that shows a task with its project's name must get the name from `projectNames()` in
`lib/tasks/share.js`. Files are kept in `storage/uploads/task-files/` and opened through the task.
