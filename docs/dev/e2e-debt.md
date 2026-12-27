# e2e debt

An e2e case still owed because the owner has not yet signed the behaviour off (§8.4.1). A debt
does not block a merge; the owner signs debts off in batches, the case is written on the OK and
the entry is deleted in the PR that adds the spec. **Cap: at 3 open debts the next UI PR is
blocked** until debts are signed off (ADR-147).

One row per PR, added by the PR itself (or by the review when a merge is allowed past it).

| PR | Section | e2e case owed |
|---|---|---|
| #808 | §2.25.11, §2.28.2 | A group with a surprise for a member refuses *Dissolve* and *Detach from the others*, also when that member asks and their own gift is not hidden, and the member still does not see the other gift; a gift for a member on a coming day, filed by *Sort it out*, says it is a surprise and is hidden from them |
| #819 | §2.28.2 | A *Sort it out* text with a surprise gift leaves *Keep the moment* unticked and says who could read it, and Save then writes no moment; with a photo attached Save is off with the hint until the moment is ticked or the photo removed |
| #821 | §2.25.11, §2.2 | In a surprise for a member, removing the member’s gift from their card and from *Who has it?* brings the row back with the reason in the toast, *For someone else…* on another gift says why it is refused, and *Delete for good* on the member’s own person reopens with the reason; removing the other gifts first goes through |
| #806 | §2.1.2 | After a link by e-mail the device signed in before is back at the login page, the old password is refused, a reload does not repeat the notice, and the next SSO sign-in says nothing and leaves the first one signed in |

## Signed off after the spec landed

A spec that was merged without a recorded OK (§8.4.1) owes no case, only the hand test. Its row
is added once the owner has done that test; it does not count towards the cap.

| PR | Section | Hand-tested by the owner | Cases signed off |
|---|---|---|---|
| #720 | §5.4, §5.5.3 | 2026-12-24, all OK, on demo previews built from `main` at `c40b0eca` | `e2e/ux-shell.spec.ts`, the cases #720 added: the phone bar, its tabs and labels, the sidebar and *Add person*. Since #728 the *Coming up* tab opens `/coming`, not the to-dos the checklist still named; for that case the sign-off covers the tab opening its page and being marked, not the page's content |
