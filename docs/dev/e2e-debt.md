# e2e debt

An e2e case still owed because the owner has not yet signed the behaviour off (§8.4.1). A debt
does not block a merge; the owner signs debts off in batches, the case is written on the OK and
the entry is deleted in the PR that adds the spec. **Cap: at 3 open debts the next UI PR is
blocked** until debts are signed off (ADR-147).

One row per PR, added by the PR itself (or by the review when a merge is allowed past it).

| PR | Section | e2e case owed |
|---|---|---|
| #821 | §2.25.11, §2.2 | In a surprise for a member, removing the member’s gift from their card and from *Who has it?* brings the row back with the reason in the toast, *For someone else…* on another gift says why it is refused, and *Delete for good* on the member’s own person reopens with the reason; removing the other gifts first goes through |
| #856 | §2.25.9 | On a person’s Gifts card, an idea with a day is marked bought, edited to another day and saved; after a reload the form shows the new day, and *Not bought yet* shows it on the idea |
| #863 | §2.25.17 | A stock item that has a code and a description is changed and saved in the sheet; both are still there (search still finds it by a word of the description) |

The cases of #806, #808 and #819 (with #823) were written on the owner's sign-off of 2026-12-28,
given without a hand test.
The owner signed off #853 (`e2e/journal-draft.spec.ts`) on 2026-12-29 without a hand test.

## Signed off after the spec landed

A spec that was merged without a recorded OK (§8.4.1) owes no case, only the hand test. Its row
is added once the owner has done that test; it does not count towards the cap.

| PR | Section | Hand-tested by the owner | Cases signed off |
|---|---|---|---|
| #720 | §5.4, §5.5.3 | 2026-12-24, all OK, on demo previews built from `main` at `c40b0eca` | `e2e/ux-shell.spec.ts`, the cases #720 added: the phone bar, its tabs and labels, the sidebar and *Add person*. Since #728 the *Coming up* tab opens `/coming`, not the to-dos the checklist still named; for that case the sign-off covers the tab opening its page and being marked, not the page's content |
