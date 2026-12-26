# 9. What's new after a release

After an update each person is to see once what is new. The text, its reader, the check and the
[`whatsnew` skill](../../.claude/skills/whatsnew/SKILL.md) exist; **no screen shows it yet**, so
§9.4 specifies what that screen does.

## 9.1 The file

`whatsnew.md` at the repo root, one section per released version, every app language in it. Nothing
is fetched at run time.

```markdown
# What's new
languages: en, de
since: 0.1.36

## 0.1.37
### en
- **Picture length in one place.** Set how long a picture stays in the mood sheet. `Slideshow > Mood`
### de
- **Bilddauer an einem Ort.** Wie lange ein Bild steht, stellst du im Blatt Stimmung ein. `Diashow > Stimmung`

## 0.1.36
nothing visible: server clean-up only
```

- The header is three lines: the title, `languages:` (the app's, default first) and `since:` (the
  first version the rules apply to).
- A section is `## <version>`, newest first. It holds one `### <language>` block per language, each
  with the same number of points, 1 to 5, or the single line `nothing visible: <reason>`.
- A point is one line: `- **Title.** Sentence.` followed by the place in backticks. Title, space and
  sentence are at most 160 characters together; the markup does not count. The place uses the app's
  labels joined by ` > `, or `everywhere` (German `überall`). No links, issue numbers or other
  Markdown.
- The heading is written by hand, not stamped by release-please: a stamped line would be restamped by
  the next release without news and show old text as new.
- One parser, `src/lib/whatsnew/parse.ts`, serves the check and the app.

## 9.2 Who writes it, and when

A PR that changes what a person sees or can do adds to the pending section (the released version plus
one patch step) in every language. A `feat` PR changes `whatsnew.md` or says
`Whats-New: none (<reason>)` on a line of its body; `pr-check` enforces that
([§8.10](08-coding-guidelines.md)). Where the release PR's check is red, a small `docs(whatsnew):`
PR to `main` adds the text and release-please rebuilds the release PR; nothing is written onto the
release branch.

## 9.3 The check

`scripts/whatsnew-check.ts [--base <ref>]` reads `whatsnew.md`, `CHANGELOG.md` and
`.release-please-manifest.json`. Every message names the `whatsnew` skill, and the version where one
is at fault.

- **R1**: the grammar of §9.1; `languages:` are exactly the app's; at most 20 sections.
- **R2**: sections descend, and at most one is above the manifest version.
- **R3**: every section at or below the manifest version names a version `CHANGELOG.md` has.
- **R4**: when the changelog of the manifest version has `### Features` and the version is at or after
  `since`, it has a section. A release of only fixes or dependency bumps needs none.
- **R5** (with `--base`): the header is unchanged, and sections at or below the base's manifest
  version are unchanged; only the oldest may be deleted. One addition is allowed: the section R4
  finds missing on the base, so a release merged without its text can still be mended.

It runs in two places:

- `scripts/pr-check.ts`, with `--base` set to the PR's base, on the checked-out tree: the `pr-check`
  CI job (`./scripts/pr-check.sh "$PR_NUMBER"`) and by hand.
- `bun run test`, without a base, through `scripts/whatsnew-check.test.ts` (imported by
  `src/lib/whatsnew/check.test.ts`): the `verify` CI job, on PRs and on `main`.

Known gap: a PR left open across a release, its CI not run again, can add a point to a section
released meanwhile. That point is never shown as new.

## 9.4 What the app does

`newsFor(releases, running, seen)` in `src/lib/whatsnew/news.ts` decides; the seen version belongs to
the person, not the device.

- No seen version (first use, and everybody at the release that brings the screen): nothing is shown
  and the running version is stored.
- Seen below running: the versions after the seen one, up to the running one, that have points,
  newest first, at most 3 of them with at most 3 points each. The full list shows all.
- Seen at or above running (same version, or a rollback): nothing, and the seen version stays, so a
  rollback followed by the update shows nothing twice.
- Nothing in that range has points (no section, or `nothing visible`): nothing is shown, and the
  running version is stored.
- Sections above the running version are ignored.
- Where there is something to show, the version is stored when the person closes the notice or opens
  the full list, not when it is drawn.
- Nothing opens by itself as a window.
- A file the parser cannot read shows nothing and never breaks the page (`readWhatsNew`).
- A released feature reverted later keeps its section; a pending point leaves with the revert PR.
