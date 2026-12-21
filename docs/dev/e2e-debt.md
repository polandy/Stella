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
| #677 | §2.28.2 | Sort it out files *@B hat der @A Karten geschenkt* on A with B as the gift's giver: the row reads *from B*, *Take all* lands it on A's *Given* tab |
