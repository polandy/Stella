## 5.5.22 Coming up

### Intent

A member asks *what is next?* and gets one answer: to-dos, dates and outings in one list, the
most pressing first, without visiting a page per kind.

### Rules

- The strip *All · Gifts · To-dos · Outings* (`ComingTabs`, §5.4) stands above the heading,
  *All* chosen.
- **`/coming`** heads with *Coming up* (*Kommt bald*) and the count of open items.
- One card per **bucket** (`aheadBuckets`): *Overdue*, *Today*, *This week* (days 1–7), *Later
  this month* (day 8 to the month's last), *Later*, *No day*. Headings are `text-xs` uppercase
  with their count, *Overdue* in `--danger`; an empty bucket is left out. Within a bucket by
  day, then to-do, date, Christmas, outing.
- It reads what Home reads, with dates for **90 days**, uncapped, and the dated outings, however
  far ahead. A passed one is listed only while it asks (seven days, §2.27.7). An outing without a
  day, or from an age already reached, is not listed; it stays on `/plans`.
- An outing in a running month, or in the year of an estimated birth year, stands by that
  period's **last** day, so it is not *Overdue* while the period runs.
- A to-do is `HouseholdTodoRow` (`variant="list"`), struck while its toast stands, a tick kept
  offline as on `/todos`. A date is `AheadDateRow` with *Hide for good* behind it. An outing is
  `ComingUpPlan`, a passed one asking whether it happened. Christmas is `ChristmasRow`.
- A refused tick or answer is said above the list.
- With nothing at all: `EmptyState` with the calendar icon, *Nothing ahead yet*, and two
  secondary links: *Add a to-do* to `/contacts`, *Note a gift idea* to `/gifts`.
- The phone's *Coming up* tab opens it; on desktop it heads the sidebar's second group, with
  *To-dos*, *Gifts* and *Outings* indented under it.

### Why

Time is the question, not the kind: what is overdue matters before what is a to-do. *No day*
comes last since nothing presses there. The pages by kind stay for working on one kind, one tap
away in the strip.
