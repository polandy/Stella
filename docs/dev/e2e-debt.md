# e2e debt

An e2e case still owed because the owner has not yet signed the behaviour off (§8.4.1). A debt
does not block a merge; the owner signs debts off in batches, the case is written on the OK and
the entry is deleted in the PR that adds the spec. **Cap: at 3 open debts the next UI PR is
blocked** until debts are signed off (ADR-147).

One row per PR, added by the PR itself (or by the review when a merge is allowed past it).

| PR | Section | e2e case owed |
|---|---|---|
| #898 | §2.25.11 | With a second member among the recipients: noted with a giver, and *Assign…* with *Keep it from …* ticked (then *+ Person*), that member sees none of the ideas while the author sees them |
| #911 | §2.9 | The search page and the People list show those matched by a name first, the others under *Found in their details* with the match marked and in view at 412 px; *Met: …* (space included) where only how they were met explains the match; no heading while nobody stands under it; the share sheet lists a name match before a description match |

The cases of #806, #808 and #819 (with #823) were written on the owner's sign-off of 2026-12-28,
those of #821, #856, #863, #882 and #892 on the owner's sign-off of 2026-12-29; none had a hand test.
The owner signed off #853 (`e2e/journal-draft.spec.ts`) on 2026-12-29 without a hand test.
The owner signed off the cases of #890, still open then, on 2026-12-29 without a hand test.

## Signed off after the spec landed

A spec that was merged without a recorded OK (§8.4.1) owes no case, only the hand test. Its row
is added once the owner has done that test; it does not count towards the cap.

| PR | Section | Hand-tested by the owner | Cases signed off |
|---|---|---|---|
| #720 | §5.4, §5.5.3 | 2026-12-24, all OK, on demo previews built from `main` at `c40b0eca` | `e2e/ux-shell.spec.ts`, the cases #720 added: the phone bar, its tabs and labels, the sidebar and *Add person*. Since #728 the *Coming up* tab opens `/coming`, not the to-dos the checklist still named; for that case the sign-off covers the tab opening its page and being marked, not the page's content |
