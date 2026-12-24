# e2e debt

An e2e case still owed because the owner has not yet signed the behaviour off (§8.4.1). A debt
does not block a merge; the owner signs debts off in batches, the case is written on the OK and
the entry is deleted in the PR that adds the spec. **Cap: at 3 open debts the next UI PR is
blocked** until debts are signed off (ADR-147).

One row per PR, added by the PR itself (or by the review when a merge is allowed past it).

| PR | Section | e2e case owed |
|---|---|---|
| #583 | §2.25.9 | a bought gift someone outside the household hands over (*Erledigt*) stays off Home's *Ready:* |
| #644 | §2.13.2, §2.13.3 | muting a *Coming up* entry hides it and *Undo* restores it; a muted date shows *muted* and *Show again* on the person page and returns to Home |
| #716 | §2.25.5 | from fourteen days before Christmas Eve Home shows the Christmas row, also under *Everything ahead*, and it opens `/gifts?view=occasion`; needs a clock seam, as the e2e clock stands on 15 June |

## Signed off after the spec landed

A spec that was merged without a recorded OK (§8.4.1) owes no case, only the hand test. Its row
is added once the owner has done that test; it does not count towards the cap.

| PR | Section | Hand-tested by the owner | Cases signed off |
|---|---|---|---|
| #720 | §5.4, §5.5.3 | 2026-12-24, all OK, on demo previews built from `main` at `c40b0eca` | `e2e/ux-shell.spec.ts`, the cases #720 added: the phone bar, its tabs and labels, the sidebar and *Add person*. Since #728 the *Coming up* tab opens `/coming`, not the to-dos the checklist still named; for that case the sign-off covers the tab opening its page and being marked, not the page's content |
