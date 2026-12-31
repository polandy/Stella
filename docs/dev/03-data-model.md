# 03 — Data Model

Database: **SQLite** (WAL mode, foreign keys on) accessed via **Drizzle ORM**. This
document is the conceptual schema; the Drizzle definitions in
`src/lib/server/db/schema/` — one file per bounded context (§3.0), re-exported by its
`index.ts` — are the implementation of record.

## 3.0 Glossary

One word per concept, in code, docs and conversation. Each term says what it means, where it
lives (table, folder, route) and the words that are **not** used for it. `domain/` and `db/`
are under `src/lib/server/`, `lib/` is `src/lib/`, `components/` is `src/lib/components/`.
Detail stays in the feature doc the term points to.

| Term | Meaning | Maps to | Not used |
|---|---|---|---|
| **person** | Anyone the household keeps a record of, with or without an account (docs/dev/02 §2.2). | `contact` table, `domain/contacts/`, the `/contacts` route — the old name, kept for history; the UI and the API say *people* (`/api/v1/people`). Client helpers live in `lib/people/` (names, namesakes, the directory, the person page's sections). | contact (in copy), profile (for the record itself) |
| **household member** | Someone with an account in the household; everything they write carries their user id (docs/dev/02 §2.1). | `user` table, `domain/household/members.ts` | user (in copy); *member* alone also names a circle's member |
| **circle** | A named context people share — class, club, team, workplace, friend group; its people are its *members*, each with an optional role (docs/dev/02 §2.4.2). | `circle`, `circle_membership`, `domain/circles/`, `lib/circles/`, `/circles` | group, context (for the record) |
| **relationship** | A link someone entered between two people, with a type and a direction (docs/dev/02 §2.4). | `relationship`, `relationship_type`, `domain/relationships/`, `lib/relationships/`; its two ends as stored are a `RelationshipPair` (`lib/relationships/endpoints.ts`) | connection; *edge* only inside `lib/graph/` |
| **partial date** | A date known only in part — a whole day, a day without its year, a year, or a year estimated from an age (§3.4). A birth date is one. | `birth_date` + `birth_date_precision` on `contact`, an estimated year in `birth_year_estimate`, `PartialDate` in `lib/dates/partial-date.ts` | fuzzy date (in code), incomplete date |
| **kin** | A relative nobody entered — grandparent, cousin, in-law — named from the relationships the viewer may see, for display only and never stored (docs/dev/02 §2.4.1). | `lib/kinship/` | inferred relationship (as if it were stored) |
| **journal entry** | A dated diary record about one or more people (its *subjects*, the first the *anchor*), by one author, for one day (docs/dev/02 §2.20, §2.20.3). The UI calls every journal entry a *moment*. | `journal_entry`, `journal_subject`, `journal_mention`, `domain/journal/`, `/contacts/[id]/journal` | diary entry, post |
| **subject** | A person a journal entry is *about*: it lands in their journal and Activity. Not a mention, which is a passive `@`-reference (docs/dev/02 §2.20.3). | `journal_entry.contact_id` (the anchor) + `journal_subject` | participant (that is a touchpoint's) |
| **moment** | The UI's word for a journal entry; also Home's one-sentence capture (*What happened?*) that writes one, landing in the journal of the chosen person, else of the first it @-mentions (docs/dev/02 §2.22.1). | a `journal_entry` row; the capture is `domain/moments/` | — (not a table of its own) |
| **note** | A reference fact about a person, pinnable, not dated by what it is about (docs/dev/02 §2.5). Not a journal entry. | `note`, `note_mention`, `domain/notes/` | memo, comment |
| **touchpoint** | A logged contact with a person — met, call, video, message, letter — on a day, with optional participants (docs/dev/02 §2.6). Buttons say *Log contact* / *Log interaction*. | `interaction`, `interaction_participant`, `domain/interactions/`, `lib/story/interaction-kinds.ts` | activity, event |
| **gift** | A present for one person — an idea, given or received (docs/dev/02 §2.25). An idea and the gift it became are one record. | `gift`, `domain/gifts/`, `lib/gifts/`, `components/person/Gift*.svelte` | present, wish |
| **gift group** | One idea noted for several people at once (docs/dev/02 §2.25.11): an ordinary gift for each, bound by the group that keeps what they share. The UI's word is *an idea for several*. | `gift_group`, `gift.group_id`, `domain/gifts/gift-groups.ts`, `lib/gifts/group-plan.ts` | bundle, template |
| **stock item** | A box of alike presents the household bought ahead for nobody yet (docs/dev/02 §2.25.17); a piece handed to a person becomes an ordinary gift naming it. The UI's word is *stock* (*Vorrat*). | `gift_stock_item`, `gift.stock_item_id`, `domain/gifts/stock.ts`, `lib/gifts/stock.ts` | inventory, cupboard |
| **to-do** | Something the household still owes one person, optionally by a day; open or done (docs/dev/02 §2.26). The UI names the card *To-dos* (German *Todo*) and one item *a to-do*, *To-do* at a sentence's start. | `todo`, `domain/todos/`, `lib/todos/`, `components/person/Todo*.svelte`, `components/todos/` | task, reminder |
| **outing** | Something the household wants to do with one person — an *activity idea*, open, booked or done (docs/dev/02 §2.27). The UI names the card *Outings* (German *Unternehmungen*) and one item *an idea*. | `activity_idea`, `domain/plans/`, `lib/plans/`, `components/person/Plan*.svelte`, commands `plan.*` | activity, trip, event |
| **story** | One person's timeline: their journal entries, touchpoints and given or received gifts in one order (docs/dev/02 §2.23). Its heading on the person page reads *Activity*. | `domain/story/`, `lib/story/`, `/contacts/[id]/story` | feed, history |
| **stream** | The household's newest-first read of what the family did, on Home (docs/dev/02 §2.22.2): a query over the tables that still exist, plus the activity rows for what no table can report. | `domain/stream/`, `lib/stream/`, `db/stream-repository.ts` | feed, *What's new* (the older name, docs/dev/02 §2.11) |
| **activity** | One row of the household's log, written only for what no remaining table can tell — deletions, merges, export and import, renames, last-name batches, Immich links (§3.3 `activity_log`). A context reports an `ActivityEvent` — what happened, as data — and `domain/activity/` turns it into the row and its line. | `activity_log`, `domain/activity/` | event for the row (an `ActivityEvent` is the report, not the row); the person page's *Activity* heading is the story, not this |
| **attention** | The latest day the household recorded anything about a person, as the People list shows it — what was written down, not how often anyone met (docs/dev/02 §2.2). | `domain/attention/`, `db/attention-repository.ts` | *last contacted* (the latest touchpoint, on the profile) |
| **stamp** | A cheap marker of the people list the app shell carries — counts and latest change times, scoped to the viewer; a page asks for it to tell whether its copy is current (docs/dev/04 ADR-091). | `domain/contacts/people-stamp.ts`, `db/people-stamp-reads.ts`, `/api/people/stamp` | version; *ETag* is a page's content tag (ADR-074) |
| **framing** | A chosen square of a photo worn as a person's avatar, kept as a photo row of its own so its address never changes (docs/dev/02 §2.14). | `photo` row with `framing_of` set, `domain/media/framing.ts` | crop (the square is the crop; the framing is the row) |
| **cut** | A framing of a circle photo one person wears as their profile picture; taken off them, it becomes a photo of their own rather than disappearing (docs/dev/02 §2.14). | `photo` row with `framing_of` → a circle photo and `contact_id` set (`cut_from` once turned), `domain/media/cuts.ts`, `db/cut-turning.ts` | crop, excerpt |
| **glimpse** | The strip of a linked person's Immich photos under their gallery, each picture behind a signed URL (docs/dev/02 §2.24.3). | `domain/immich/glimpse.ts` | gallery (that is Stella's own photos) |
| **holder** | The person in Stella an Immich person is linked to — at most one (docs/dev/02 §2.24.2). | `immich_link`, `holdersOf` in `domain/immich/links.ts` | owner |
| **newcomer** | A face in Immich nobody in Stella is linked to yet, offered as a row of *New from Immich* (docs/dev/02 §2.24.7). | `domain/immich/newcomer-rows.ts`, `components/immich/NewcomerRow.svelte` | new person (a person just added in Stella) |
| **namesake** | A person whose shown name another person on the list shares; a second line tells them apart (docs/dev/02 §2.2.3). | `lib/people/namesakes.ts`, `lib/surnames/` | duplicate (a namesake is a different person) |

**Domain → table.** Where the code's word and the table's name differ, SQL reads this way (nothing is renamed):

| Domain word | Table | Note |
|---|---|---|
| outing (`plan`, `domain/plans/`) | `activity_idea` | the UI says *Outings* / *Unternehmungen* |
| moment | `journal_entry` | Home's capture and the journal entry are one row |
| touchpoint | `interaction` | participants in `interaction_participant` |
| hidden from the person | `gift.hidden_from_recipient`, `activity_idea.hidden_from_person` | the same rule under two names (`access/query-scoping.ts`) |

## 3.1 Conventions

- **IDs:** text primary keys using a sortable unique id (UUIDv7 or ULID; rows brought in
  by the Monica import carry `monica:<table>:<id>` instead, see docs/dev/04 §4.9). Sortable ids
  keep inserts local and double as creation-order cursors.
- **Timestamps:** `created_at`, `updated_at` stored as integer Unix epoch (ms), UTC.
  Application layer maintains `updated_at`.
- **Soft delete:** `archived_at` (nullable) where archiving is supported; hard delete
  removes the row and cascades.
- **Visibility:** where present, `visibility` is `'shared' | 'private'` and
  `created_by` references the owning user. These two together drive access control
  (see [02-features.md §2.10](features/2.10-privacy-model.md#210-privacy-model-shared-vs-private-m1)).
- **Enums** are stored as text (SQLite has no native enum); the database holds the ones listed
  under *Row rules*, the rest only the domain.
- **Row rules** the database holds itself, so a writer that skips the domain (restore, import,
  raw SQL) cannot store a row `access/` would misread: every `visibility` is `shared` or
  `private`; a surprise (`gift.hidden_from_recipient`, `gift_group.hidden_from_recipients`,
  `activity_idea.hidden_from_person`) is 0 or 1 and 1 only on a shared row; `gift.state` and
  every `when_kind` (null or one of `src/lib/when` `WHEN_KINDS`) are known values; on `todo` and
  `activity_idea`, `done_at` and `done_on` are set together and `done_by` only on a done row (it
  may stay null: a restore drops a ticker who is not a member there); `relationship.parent_kind` is
one of the four kinds on a `parent_child` row and null on every other (`0048`); `contact.birth_date_precision`
  is never `age`, and `contact.birth_year_estimate` stands beside no birth date but a `month_day` (`0059`);
  `contact.birthday_muted` is 0 or 1 and 1 only beside a day, and `important_date.kind` is `anniversary`
  or `custom` (`0060`, its triggers created by the step after the migrator, ADR-152). Migration `0046_row_rules`
  adds them as `BEFORE INSERT` / `BEFORE UPDATE` triggers that abort with
  `CHECK constraint failed: <rule>` — a real CHECK needs a table rebuild, unsafe here (ADR-137) —
  and stops loudly on a database that already holds a row breaking one. A new enum column or
  visibility table adds its rule the same way (`gift_stock_item` in `0054`).
- **Booleans** are integers 0/1.
- **Money/none here.**

## 3.2 Entity overview

```
household 1───* user
user      1───* session
user      1───* api_token       (credentials for the import API)  [M2]
user      1───* identity        (federated OIDC logins, e.g. Authelia)
user      1───1 notification_preference   (digest schedule + delivery) [later]
user      1───* invitation (created_by)

contact   *───1 user            (created_by)
contact   1───* contact_field
contact   *───* home            (via home_member: a shared address)
contact   1───* note
contact   1───* journal_entry    (per-person diary)      [M2]
contact   1───* interaction
contact   1───* important_date
contact   1───* gift            (ideas, given and received)  [M3]
contact   1───* gift_occasion_person (put on or taken off the Christmas list)  [M3]
household 1───* gift_group 1───* gift   (one idea for several people)  [M3]
household 1───* gift_stock_item 1───* gift   (presents bought ahead)  [M3]
gift_stock_item 1───0..1 photo  (its picture)  [M3]
contact   1───* todo            (open or done)
contact   1───* activity_idea   (outings: open, booked or done)
contact   1───* photo
contact   *───* tag             (contact_tag)
contact   *───* circle          (circle_membership → derived shared-context links)
circle    0───1 circle          (parent_circle_id, optional nesting)
contact   *───* contact         (relationship, via from/to + type)
contact   1───? immich_link     (which Immich person they are)  [M3]
contact   1───* immich_ignore   (Immich faces they were said not to be)  [M3]
household 1───* immich_name_ignore (Immich faces said to be nobody to add) [M3]
household 1───* contact_source_link (which card of another address book is whom, or skipped) [M3]
contact   1───* contact_source_link (contact_id, when linked)
household 1───* nextcloud_card  (the linked Nextcloud book's cards as last seen) [M3]
household 1───* nextcloud_sync  (where the last sync of that book left off) [M3]
contact   1───* nextcloud_conflict (a fact the card and Stella disagree on) [M3]

relationship_type 1───* relationship
interaction   *───* contact     (interaction_participant)
note          *───* contact     (note_mention)          [M2]
journal_entry *───* contact     (journal_mention → passive @-references) [M2]
journal_entry *───* contact     (journal_subject → further people it is about) [M3]
journal_entry *───* entry_tag   (journal_entry_tag → #tags in the text)  [M3]
journal_entry 1───* Immich asset (journal_immich_photo → photos by reference) [M3]
household     1───* entry_tag

activity_log *───1 user
activity_log  ───? (entity_type, entity_id)  polymorphic reference

household 1───* suggestion_dismissal   (claims the household declined)  [M2]
household 1───* command_receipt        (commands already applied)       [M3]
user      1───* command_receipt        (member_id)
household 1───* change_set             (applied change sets, for undo)
user      1───* change_set             (member_id)
household 1───* change_proposal        (MCP changes yet to be confirmed)
user      1───* change_proposal        (member_id)
```

## 3.3 Tables

### household
Single row in v1 (one household per deployment), but modeled as a table to keep
multi-tenancy possible later.

| column | type | notes |
|---|---|---|
| id | text pk | |
| name | text | display name of the family/household |
| description_form | text null | the household's form for a stock item's description (§2.28.17), at most 1000 characters; null = the default of the catalogues. Not in the archive, like every setting. Migration `0063_rainy_lester` |
| created_at / updated_at | int | |

### user
A family member with an account.

| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk → household.id | |
| email | text unique | login identifier / linking key |
| name | text | display name |
| password_hash | text null | Argon2id; **null** for SSO-only users, and set to null when an SSO sign-in links the account by email (§2.1.2) |
| role | text | `'admin' \| 'member'` |
| kind | text | `'member' \| 'system'`, default `'member'`. A `system` user is no one who signs in but what the activity log names for work nobody clicked — the *Nextcloud* actor of a sync (§2.16.3). No password, no identity, no session, never listed among members; its email ends in `.invalid`. Migration `0033_nextcloud_link` |
| role_locked | int | 0/1; if 1, IdP group-sync will not override the role (protects break-glass admin) |
| locale_pref | text | interface language: `'en' \| 'de'`, default `'en'` (§2.19) |
| avatar_photo_id | text fk → photo.id null | |
| self_contact_id | text null | the contact this member **is** (§2.1.3). No FK on purpose: SQLite cannot add one with an `ON DELETE` action through `ALTER TABLE`, and a plain reference would refuse to delete that person. Deleting the contact clears it, merging repoints it. Set from Settings, from the person's page, or by adding yourself (`contact.add` with `isSelf`), which creates the contact and sets it in one step |
| theme_pref | text | `'system' \| 'light' \| 'dark'` |
| accent_pref | text | Catppuccin accent name, e.g. `'mauve'` |
| blur_private | int | 0/1, default 1: *Blur my private entries* (§2.10.1), the member's own display preference; it changes nothing anyone else sees. Migration `0029_member_blur_private` |
| whats_new_seen | text null | the version whose news this member last closed (docs/dev/09 §9.4). Null until Home is first opened, which shows nothing and stores the running version; a new account starts at the running version. Migration `0058_whats_new_seen`, no backfill |
| totp_secret | text null | reserved for local 2FA [later] |
| removed_at | int null | when an admin removed the member (§2.1); null while they belong. The row stays, so every `created_by` / `actor_id` keeps its author. A removed member signs nobody in: sessions and API tokens are deleted by the removal, the identity and the password hash are kept but never checked. Restoring the member clears it, and they sign in again with that password or identity. Migration `0028_member_removed_at` |
| created_at / updated_at | int | |

### session
Server-side sessions referenced by cookie.

| column | type | notes |
|---|---|---|
| id | text pk | opaque session token id (hashed at rest) |
| user_id | text fk → user.id | cascade delete |
| expires_at | int | |
| created_at | int | |
| user_agent / ip | text null | for the "active sessions" view |
| oidc_id_token | text null | ID token of the SSO sign-in behind this session; the `id_token_hint` for RP-initiated logout (§2.1). Null for a local sign-in, and gone with the session on sign-out. |

### api_token  [M2]
A member's credential for the import API and the MCP endpoint (docs/dev/02 §2.16.1, §2.28.10), or their calendar link (§2.13.4).
Never exported (§2.15).

| column | type | notes |
|---|---|---|
| id | text pk | ULID |
| user_id | text fk → user.id | cascade delete — a token goes with its member |
| name | text | what it is for, as its member typed it |
| token_hash | text unique | SHA-256 of the `stella_…` (API) or `stellacal_…` (calendar) secret; the secret itself is shown once and never stored |
| scope | text enum | `api` signs in to `/api/v1/` only; `calendar` opens only its member's `/cal/<secret>.ics`. At most one `calendar` row per member — a new link replaces it |
| access | text enum | `read` or `full` (default, so tokens made before it keep writing): a `read` token is refused every write — the import (`403 readOnlyToken`) and the MCP write tools (docs/dev/02 §2.28.10). A calendar link is `read` |
| created_at | int | |
| expires_at | int null | an API token's fixed last day (30, 90 or 365 days on), never sliding forward on use; null for a calendar link, which lasts until revoked |
| last_used_at | int null | stamped on every request it signs, or every fetch of the feed |

### identity
Links a Stella user to an external OIDC identity (e.g. Authelia). A user may have a local
password, one or more federated identities, or both. Linking a new identity by email deletes the
account's password, `session` rows and `api_token` rows (both scopes) in the same transaction
(docs/dev/02 §2.1.2); identities it already had stay.

| column | type | notes |
|---|---|---|
| id | text pk | |
| user_id | text fk → user.id | cascade delete |
| provider | text | logical provider name, e.g. `'authelia'` |
| issuer | text | OIDC `iss` claim (validated) |
| subject | text | OIDC `sub` claim (immutable per user) |
| email_at_link | text null | email seen when linked (audit) |
| last_login_at | int null | |
| created_at | int | |

Constraints: unique on `(issuer, subject)`. Login matches an incoming token to a user
via this pair first; email-based linking is a configurable fallback for first login only.

### notification_preference  [later]
Per-member digest schedule and delivery config (docs/dev/02 §2.11.1). One row per user.

| column | type | notes |
|---|---|---|
| id | text pk | |
| user_id | text fk → user.id | cascade delete; unique |
| frequency | text | `'none' \| 'daily' \| 'weekly' \| 'monthly'` (default `'none'`) |
| email_enabled | int | 0/1 |
| webhook_url | text null | HTTP POST target for the digest JSON |
| webhook_secret | text null | HMAC signing secret for webhook authenticity |
| last_digest_at | int null | end of the last delivered window (idempotency) |
| next_digest_at | int null | when the next digest is due |
| created_at / updated_at | int | |

### invitation
Single-use invite to join the household.

| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk | |
| email | text null | optional pre-fill / restriction |
| role | text | role to grant |
| token_hash | text | hashed invite token |
| created_by | text fk → user.id | |
| expires_at | int | |
| accepted_at | int null | |
| created_at | int | |

Removing a member (§2.1) deletes the invitations they created that are still open; an accepted
one stays.

### contact
The central person entity.

| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk | |
| created_by | text fk → user.id | owner for privacy |
| visibility | text | `'shared' \| 'private'` |
| first_name | text null | |
| last_name | text null | |
| nickname | text null | |
| prefix / suffix | text null | e.g. Dr., Jr. |
| former_name | text null | maiden/previous |
| display_name | text | computed/entered; required, never empty. Made from the parts it is *Thomas „Tom“ Brunner* — first name, nickname in quotes (left out when it is the first name again), last name; with no first name *Tom Brunner*. The quote marks are those of the writing member's language (`NICKNAME_QUOTES`, `src/lib/people/display-name.ts`), fixed when written. Names made before the nickname joined (first + last) still count as following their parts; migration `0020_nickname_in_shown_name` updated the ones with a nickname once, leaving chosen names alone |
| gender | text null | `female` / `male` / `diverse`; anything else reads as not on record |
| pronouns | text null | unused — kept so archives and migrations stay unchanged |
| description | text null | one-liner |
| avatar_photo_id | text fk → photo.id null | |
| birth_date | text null | `YYYY-MM-DD`, `--MM-DD` or `YYYY`; see 3.4 partial dates |
| birth_date_precision | text | `'full' \| 'month_day' \| 'year'` |
| birth_year_estimate | text null | `YYYY` worked out from an age (§3.4); only while `birth_date` is empty or `month_day` |
| birthday_muted | int | 0/1, default 0; *Never show* for the birthday (ADR-152); 1 only beside a day (`full` or `month_day`), cleared with any write that leaves no day |
| is_deceased | int | 0/1; set and taken back by `setDeath` (docs/dev/02 §2.13.6), an import or a merge |
| death_date | text null | full ISO day; null while the person lives or the day is not known, cleared with `is_deceased` |
| job_title | text null | free text, trimmed, ≤ 200 chars (checked by the use-case `setJob`); indexed for search |
| company | text null | free text, trimmed, ≤ 200 chars; indexed for search |
| how_we_met | text null | free text |
| met_date | text null | |
| met_place | text null | |
| without_last_name_at | int null | set = the household said they have no last name (docs/dev/02 §2.2.4.2): off the *Last names* list, offered no name; cleared by any write that gives a last name and by *Ask again*; a merge keeps it only while the survivor still has no last name; travels in the archive |
| archived_at | int null | set = out of the browsing surfaces (§2.2); still readable by id |
| created_at / updated_at | int | |

FTS: `first_name, last_name, nickname, former_name, display_name, description, how_we_met` are
indexed in an FTS5 table (see 3.5). Indexed on `(household_id, created_at)`: every read is
scoped by household, and the Home stream reads the newest people first.

**Archiving is not visibility.** `contactVisibleTo` decides who *may* see a contact (§3.7);
`archived_at` decides whether they are *listed*. The two are separate conditions, and
`contactBrowsableBy` is their conjunction — applied by the directory, the search, the name
suggestions, People's *last written about* column, both *Coming up* queries and the stream's new-people read.
Its twin for a record about a person, `childRecordBrowsableBy`, adds the same `archived_at`
test to `childRecordVisibleTo`: the full search's notes, gifts, to-dos and moments and the open
to-do and gift-idea lists use it, so a record cannot bring an archived person back into view.
Everything that reasons about the household's shape — `kinship-graph-read`, the graph
repository — every read of one named contact, and the name lookup that resolves @-mentions
(`listNamesAmongVisibleTo`, for just the ids a page mentions) keep
using `contactVisibleTo` alone.

### contact_field
Repeatable contact methods.

| column | type | notes |
|---|---|---|
| id | text pk | |
| contact_id | text fk → contact.id | cascade delete |
| kind | text | `'phone' \| 'email' \| 'address' \| 'url' \| 'social' \| 'date' \| 'school' \| 'custom'`; `school` at most once per person (a new one replaces it) |
| label | text null | "Home", "Work", "WhatsApp" |
| value | text | primary value (for address: formatted single line) |
| meta | text null | JSON: structured parts (address components, social network, etc.) |
| sort_order | int | |
| created_at / updated_at | int | |

### home
One address shared by everyone who lives there (docs/dev/02 §2.2, *A shared home*) — entered once
for a family instead of copied onto each person's `contact_field`. A home has no visibility of
its own: it is only ever reached through a member the viewer may see (`contactVisibleTo`), and
only those members are named. A trigger deletes it when its last `home_member` goes. In code it
is *home*; *household* is the tenant.

| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk → household.id | cascade delete |
| label | text null | "Home", as on a contact field |
| value | text | the address, as on a contact field |
| meta | text null | JSON, as on a contact field |
| created_by | text fk → user.id | |
| created_at / updated_at | int | |

### home_member
Who lives at a home. A person may live at more than one (a weekend place).

| column | type | notes |
|---|---|---|
| home_id | text fk → home.id | cascade delete; pk with contact_id |
| contact_id | text fk → contact.id | cascade delete; indexed |
| created_by | text fk → user.id | |
| created_at | int | |

### relationship_type
Defines a directional, reciprocal relationship kind.

| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk null | null = built-in/global; set = custom [M2] |
| key | text | stable machine key, e.g. `'parent_child'` |
| forward_label | text | shown on the "from" side, e.g. "Parent of" |
| reverse_label | text | shown on the "to" side, e.g. "Child of" |
| category | text | `'family' \| 'romantic' \| 'social' \| 'professional' \| 'other'` |
| symmetric | int | 0/1 (partner/sibling/friend = 1) |
| sort_order | int | |

**Built-in seed set.** Shipped with `household_id = NULL`; a household adds custom types
[M2]. `sym` = symmetric (one label, same both ways). Non-symmetric types are
stored once and rendered from whichever side you view. The relationship's free-text
`note` carries the specifics ("second cousin", "manager at Acme").

**Reads are household-scoped.** A type is usable when `household_id` is NULL or equals the
viewer's household; another household's is neither listed nor resolvable by id, so it can
never end up on a `relationship` row. Writes go further and match only `household_id =
viewer's household`, which is what keeps the built-in set read-only in SQL as well as in the
use-case. `key` is derived from the forward label and may never be one of `parent_child`,
`sibling`, `partner` or `spouse` — the keys the kinship inference reads (docs/dev/02 §2.4.1).
`sort_order` is 0…19 for the built-ins — family first, closest first — and 100 for every
custom type, with the forward label breaking the tie. The startup seeder adds a built-in type a
release brings and brings the built-ins' `sort_order` up to date; nothing else of an existing
row is overwritten. A type is not deletable while `relationship` rows still reference it, and
`symmetric` is not changeable then either, because it decides the canonical storage
direction of those rows.

| key | category | forward label | reverse label | sym |
|---|---|---|---|---|
| `parent_child` | family | Parent of | Child of | — |
| `grandparent_grandchild` | family | Grandparent of | Grandchild of | — |
| `great_grandparent_great_grandchild` | family | Great-grandparent of | Great-grandchild of | — |
| `sibling` | family | Sibling of | — | ✓ |
| `half_sibling` | family | Half-sibling of | — | ✓ |
| `aunt_uncle_niece_nephew` | family | Aunt / uncle of | Niece / nephew of | — |
| `godparent_godchild` | family | Godparent of | Godchild of | — |
| `cousin` | family | Cousin of | — | ✓ |
| `parent_in_law_child_in_law` | family | Parent-in-law of | Child-in-law of | — |
| `sibling_in_law` | family | Sibling-in-law of | — | ✓ |
| `partner` | romantic | Partner of | — | ✓ |
| `spouse` | romantic | Spouse of | — | ✓ |
| `friend` | social | Friend of | — | ✓ |
| `colleague` | professional | Colleague of | — | ✓ |
| `mentor_mentee` | professional | Mentor of | Mentee of | — |
| `neighbor` | social | Neighbor of | — | ✓ |
| `acquaintance` | social | Acquaintance of | — | ✓ |
| `knows` | social | Knows | — | ✓ |
| `cares_for` | other | Looks after | Looked after by | — |
| `other` | other | Connected to | — | ✓ |

The family types after `sibling`, except `godparent_godchild`, are the terms the kinship engine works out (docs/dev/02 §2.4.1),
so a household can store one it has confirmed — or enter it directly where the connecting
person is not in Stella. None of them is read as a primary link.
| `knows` | other | Knows | — | ✓ |
| `other` | other | Connected to | — | ✓ |

The **Add person** flow surfaces the common family types as one-tap shortcuts
(mother, father, sister, brother, child, partner); **Other** opens a picker over the
full set above, grouped by `category`. See `docs/dev/02-features.md` §2.4.

### relationship
An instance connecting two contacts.

| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk | |
| from_contact_id | text fk → contact.id | cascade delete |
| to_contact_id | text fk → contact.id | cascade delete |
| type_id | text fk → relationship_type.id | |
| description | text null | free-text: how these two connect (see §2.4). Column name `note`. |
| since_date | text null | full ISO day, validated against the calendar |
| until_date | text null | full ISO day, never before `since_date`; a day before today stores the link as `former` whatever status was sent (§2.4) |
| parent_kind | text null | `'biological' \| 'adoptive' \| 'foster' \| 'step'` on a `parent_child` link and only there (null on every other type); migration `0048` gave every parent link stored before `'biological'`. At most two parents of a child per kind for biological and adoptive (§2.4); foster and step parents derive one sibling kind only (§2.4.1) |
| status | text not null, default `'current'` | `'current' \| 'former'` — there is no unset state: a link that is on record holds until someone ends it, so anything else reads as `current`. `former` on a partner link stops all kinship derivation through it (§2.4.1). *Widowed* is a reading, not a value: a `partner` or `spouse` link with a dead end reads so from `contact.is_deceased` and `death_date` (§2.4) |
| created_by | text fk → user.id | |
| created_at / updated_at | int | |

A relationship can be deleted (a link entered by mistake); nothing else references the row,
so the delete is plain and the graph and derived kinship follow on the next read.

Constraints: `CHECK (from_contact_id <> to_contact_id)` (`relationship_not_to_self`); unique on
`(from_contact_id, to_contact_id, type_id)`. The domain refuses a self link first —
`relationshipPair` throws `SelfRelationshipError`, a sentence the member reads, so a link kept
on a phone is refused rather than retried — and the table is the backstop for a writer that
skips it. A merge drops the links between the two records before it repoints either end, since
those would become self links. Migration `0027_relationship_not_to_self` added the CHECK by
rebuilding the table and left any self link already stored behind, unreported. A generation
type stored one way between two people (docs/dev/02 §2.4) refuses the flipped pair inside the
write's own transaction — insert, batch and retype — so two members claiming it in opposite
directions at once cannot both land; the use-case asks the same first, for the reason it shows.
Indexed on `from_contact_id`, `to_contact_id`, `type_id`, and on `created_at` for the Home
stream's newest links.
Direction is stored canonically for asymmetric types (from = forward-label side); a
symmetric link is stored with its ends sorted, so the unique index catches a duplicate entered
from either end. Every writer — the use-cases, both import plans, the demo seed — gets the two
ends from one constructor, `relationshipPair` (a **`RelationshipPair`**,
`src/lib/relationships/endpoints.ts`), never by ordering them itself — a merge included, which
takes a moved link's new ends from it rather than repointing one column at a time
(`domain/contacts/merge-links.ts`), and the restore, which sorts what an older or hand-edited
archive holds the wrong way round. Where two rows turn out to be one link, one keeps its row and
fills only its blanks from the other (`foldedLinkDetails`, `src/lib/relationships/fold.ts`). Migration `0025_sort_symmetric_links` sorted the symmetric
links earlier merges had left the wrong way round, folding each into a twin it duplicated.
Visibility is **derived** from the two endpoints (see 2.10), not stored.

**Reciprocity is implicit — never a second row.** A relationship is stored once and
rendered from whichever contact you view: the `forward_label` on the `from` side, the
`reverse_label` on the `to` side. Adding "Julia is Anna's mother" therefore makes Anna
appear as Julia's child automatically; the app must not create an inverse row.

### note
| column | type | notes |
|---|---|---|
| id | text pk | |
| contact_id | text fk → contact.id | cascade delete |
| created_by | text fk → user.id | |
| visibility | text | `'shared' \| 'private'` |
| title | text null | |
| body | text | Markdown |
| is_pinned | int | 0/1 |
| created_at / updated_at | int | |

FTS: `title, body` indexed (3.5).

### note_mention  [M2]
| column | type | notes |
|---|---|---|
| note_id | text fk → note.id | cascade |
| contact_id | text fk → contact.id | cascade |
| pk (note_id, contact_id) | | |

Rebuilt from the body every time the note is written (§2.20.1); never carries the note's own
contact, which is the subject rather than a mention. Read in reverse for the "Mentioned in"
list, exactly like `journal_mention` — where a journal entry has `entry_date` to be dated by,
a note has only `created_at`, so the list dates it by the day it was written (UTC).

### journal_entry  [M2]
Per-person diary (§2.20). Distinct from `note`: a note is a reference fact, a journal entry
is a dated diary moment. Child record of a contact; visibility per §3.7.

| column | type | notes |
|---|---|---|
| id | text pk | |
| contact_id | text fk → contact.id | cascade delete |
| created_by | text fk → user.id | the author |
| visibility | text | `'shared' \| 'private'` (private ⇒ only the author) |
| entry_date | text | ISO `YYYY-MM-DD`; the day the entry is *about* |
| subject_key | text | the sorted ids of all its subjects, `,`-joined — `contact_id` alone for a one-person entry; kept by the repository on every write that changes subjects [M3] |
| entry_month_day | text, generated | `MM-DD` of `entry_date` (virtual, never written); indexed for *On this day* (docs/dev/02 §2.12.1) |
| title | text null | |
| body | text | Markdown |
| created_at / updated_at | int | |

Unique `(subject_key, created_by, entry_date, visibility)` — one shared and one private entry
per author per set of people per day; re-saving a slot edits it, and an edit of the subjects
that lands on another entry's slot joins the two (docs/dev/02 §2.20.3). Before multi-subject
moments the key was `contact_id`; the migration copies it into `subject_key`. Photos attach via `photo` (§2.14).
Indexed on `entry_month_day` (`journal_month_day_idx`), so a day's date in every year is one
index range rather than a scan.

### journal_mention  [M2]
A person referenced from a journal entry via an `@`-mention (§2.20.1). Powers the reverse
"Mentioned in" list on the referenced person — the *passive* side of the reference.

| column | type | notes |
|---|---|---|
| journal_entry_id | text fk → journal_entry.id | cascade delete |
| contact_id | text fk → contact.id | cascade delete — the **referenced** person |
| pk (journal_entry_id, contact_id) | | at most one link per (entry, person) |

Indexed on `contact_id` for the reverse lookup. The **source** person (whose journal) and the
**author** are read from the parent `journal_entry`, so they are not duplicated here. A
self-reference (`contact_id` = the entry's own `contact_id`) is **not** stored. Mirrors
`note_mention`; both should be produced by one shared mention parser/resolver (§2.20.1).
A subject of the entry (anchor or `journal_subject`) is never stored here.

### journal_immich_photo  [M3]
An Immich photo a journal entry refers to instead of a copy (docs/dev/02 §2.20, docs/dev/04 ADR-132).
Nothing is stored on disk; the photo is shown through the signed Immich proxy.

| column | type | notes |
|---|---|---|
| journal_entry_id | text fk → journal_entry.id | cascade delete |
| asset_id | text | the Immich asset's id; never deleted in Immich |
| added_at | integer (timestamp_ms) | display order |
| pk (journal_entry_id, asset_id) | | at most one reference per (entry, photo) |

Visible exactly as its entry; moves along when entries join (docs/dev/02 §2.20.3).

### journal_subject  [M3]
The further people a journal entry is about, beside its anchor `contact_id` (docs/dev/02
§2.20.3). Mirrors `journal_mention` and `interaction_participant`.

| column | type | notes |
|---|---|---|
| journal_entry_id | text fk → journal_entry.id | cascade delete |
| contact_id | text fk → contact.id | cascade delete — re-anchoring is the domain's job first |
| pk (journal_entry_id, contact_id) | | at most one row per (entry, person) |

Indexed on `contact_id`. Never holds the anchor. Reads "about X" match `contact_id = X` **or**
an existing `journal_subject` row for X. Deleting the anchor promotes the next subject (its
photos' `contact_id` follow); a merge moves rows to the survivor, dropping duplicates and the
survivor's own row when they are the anchor.

### entry_tag  [M3]
A tag written into journal entries as `#word` (docs/dev/02 §2.20.2) — the household's own set,
apart from `tag` on people. Never edited on its own: read from the entry bodies.

| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk → household.id | cascade delete |
| name | text | the spelling it was first written in |
| key | text | the name with case and composition folded (`lower(NFC)`) |
| created_at | int | |

Unique `(household_id, key)`. No colour column: the colour is derived from the name. A tag no
`journal_entry_tag` row points at is swept in the same transaction as the write that dropped it.

### journal_entry_tag  [M3]
Which tags an entry carries; rebuilt from the body on every write of the entry — save, edit,
the day's append, restore, merge.

| column | type | notes |
|---|---|---|
| journal_entry_id | text fk → journal_entry.id | cascade delete |
| entry_tag_id | text fk → entry_tag.id | cascade delete |
| pk (journal_entry_id, entry_tag_id) | | |

Indexed on `entry_tag_id` for a tag's entries. Neither table travels in the archive: the tags
are read again from the restored bodies. Entries written before migration `0034` are read once
at startup (`readEntryTagsOnce`), which marks its run in the tiny `entry_tag_backfill` table,
outside Drizzle like `search_index_meta`.

### interaction  [M2]
| column | type | notes |
|---|---|---|
| id | text pk | |
| contact_id | text fk → contact.id | the "subject" contact |
| created_by | text fk → user.id | |
| visibility | text | `'shared' \| 'private'` |
| kind | text | `'met' \| 'call' \| 'video' \| 'message' \| 'letter' \| 'other'` — the former `'gift'` rows became `gift` records (docs/dev/02 §2.25.4) |
| title | text null | |
| description | text null | |
| happened_at | text | ISO date `YYYY-MM-DD` — the day it happened; the timeline orders by it, then `created_at` |
| happened_month_day | text, generated | `MM-DD` of `happened_at` (virtual); indexed for *On this day* |
| created_at / updated_at | int | |

Indexed on `(contact_id, happened_at, created_at)`, so a person's touchpoints come in story
order and the day of the last one is read from the index alone; on `created_at` for the
Home stream's newest touchpoints; and on `happened_month_day` (`interaction_month_day_idx`)
for *On this day*.

### interaction_participant  [M2]
| column | type | notes |
|---|---|---|
| interaction_id | text fk | cascade |
| contact_id | text fk | cascade |
| pk (interaction_id, contact_id) | | |

### important_date  [M2]
| column | type | notes |
|---|---|---|
| id | text pk | |
| contact_id | text fk → contact.id | cascade |
| kind | text | `'anniversary' \| 'custom'`; a trigger refuses `'birthday'` (ADR-152) |
| label | text null | for custom |
| date | text | ISO date; year optional |
| recurs_yearly | int | 0/1 |
| remind | int | 0/1 |
| created_at / updated_at | int | |

A birthday lives in the profile alone (ADR-152): `contact.birth_date` with its precision, the
estimate beside it, and `contact.birthday_muted` as its *Never show*. `important_date` holds only the
other dates; an *Other birthday* that the move of `0060` kept is an ordinary muted `custom` date. The
kinship rules, gifts and outings count from the *birth date on record*, docs/dev/02 §2.13.2.

### gift_group  [M3]
One idea for several people (docs/dev/02 §2.25.11, ADR-134): what their gifts share, as noted —
the template for someone added later. A household record, not a person's: each gift of it is
an ordinary `gift` of its own person, so every read of gifts stays as it is.

| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk → household.id | cascade delete |
| created_by | text fk → user.id | who noted it |
| title | text | required; copied into each gift |
| note | text null | copied into each gift |
| url | text null | an `http(s)` address only |
| when_kind / when_age / when_on | as on `gift` | the shared time as noted; each gift stores what it came to for its person, or its own |
| occasion | text null | offered when one of its gifts is given; each gift's `occasion` stays null until then |
| visibility | text | `'shared' \| 'private'`; every gift of the group has the same |
| hidden_from_recipients | int (0/1) | default 0; 1 makes each gift a surprise (§2.25.10); always 0 on a private group |
| created_at / updated_at | int | |

At most one open gift per person in a group, but for a merge that would otherwise give a surprise
away (docs/dev/02 §2.25.11) — `giftGroup.add` notes each person once, and a
merge unlinks the merged person's duplicate open idea (docs/dev/02 §2.2, merge). A group is never
read on its own: it is seen through the gifts of it a viewer sees (§3.7), and one with none left
is not shown. Exported as the archive's top-level `gift_groups`, each gift naming its `group`.

### gift_stock_item  [M3]
A box of alike presents bought ahead for nobody yet (docs/dev/02 §2.25.17). A household record,
not a person's; a piece handed to a person is an ordinary `gift` of theirs naming the item.

| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk → household.id | cascade delete |
| created_by | text fk → user.id | who noted it |
| visibility | text | `'shared' \| 'private'`, default shared; only the author changes it |
| title | text | required |
| note | text null | |
| url | text null | an `http(s)` address only |
| value | int null | one piece, whole units of `GIFT_CURRENCY` (§2.25.16) |
| count | int | 1–99, every piece bought; never below the gifts that name the item |
| age_from / age_to | int null | 1–150, `age_to` not below `age_from` |
| bought_on | text null | ISO `YYYY-MM-DD`, not after the household's today |
| bought_at | text null | shop or website, free text |
| stored_at | text null | where it is kept; offered from the stock's places, then the gifts' |
| ean | text null | product code, digits only: EAN-13 (a UPC-A with a leading 0) or EAN-8 with a valid check digit; not unique, not indexed |
| description | text null | what the article is, at most 600 characters, line breaks kept; apart from `note`, the household's own |
| created_at / updated_at | int | `created_at` is when the member added it, for a kept add the command's `issuedAt` (docs/dev/02 §2.25.17); a raise by the same code moves only `count` and `updated_at` |

*Free* (`count` less the gifts naming the item) and *used up* (nothing free, every piece given)
are worked out on read, never stored, and counted per reader: a piece whose gift the reader may
not see is not counted for them (§3.7). Indexed on `gift(stock_item_id)` for those counts.
Removing an item unlinks its gifts first (no `ON DELETE`, as `group_id`) and takes its picture
(`photo.gift_stock_item_id`) with it. Exported as the
archive's top-level `gift_stock`, with its picture as `photo`, each gift naming its `stock_item`; a restore brings a count
into 1–99 and up to its gifts (never past 99), drops impossible ages or days and a code failing its check,
cuts a description after 600 characters, and an older archive restores without it.
Found by search through `gift_stock_fts` (title, note and description). A merge of people does not touch it.

### gift_occasion_person  [M3]
Who the household put on an occasion's gift list by hand, or took off it (docs/dev/02 §2.25.18),
so someone can be on the Christmas list before there is any idea for them.

| column | type | notes |
|---|---|---|
| household_id | text fk → household.id | cascade delete; part of the primary key |
| occasion | text | `'christmas'` only (check constraint); part of the primary key |
| contact_id | text fk → contact.id | cascade delete; part of the primary key |
| on_list | int | 1 put on the list by hand, 0 taken off (check constraint) |
| updated_at | int | milliseconds |

Indexed on `(household_id, occasion)`. One entry per person and occasion; *no entry* is a third
state, not the same as taken off. There is **no author column**: the entry is the household's,
and a column naming a member would have to be handled when that member is removed. There is
**no visibility** of its own: an entry is read and written only for a person the reader may see
(§3.7). Removing a person removes their entry; a merge hands the merged person's entry to a
survivor that has none, and keeps the survivor's where both have one (`0056`). Written to the
archive's top-level `occasionPeople` (§2.15); a restore keeps an entry already here.

### gift  [M3]
A present for one person (docs/dev/02 §2.25): an idea, a gift the household gave, or one it
received. An idea and the gift it became are one row — *Bought* and *Mark as given* set
`state`, the latter with `given_on` and `occasion`. Child record of a contact; visibility per §3.7. Any member who sees a gift
may edit, give or remove it; only its author may change its visibility or `hidden_from_recipient`.

| column | type | notes |
|---|---|---|
| id | text pk | |
| contact_id | text fk → contact.id | cascade delete — who it is for |
| created_by | text fk → user.id | who noted it (*noted by*); not who gives it |
| visibility | text | `'shared' \| 'private'`, default `'shared'` |
| hidden_from_recipient | int (0/1) | default 0; 1 keeps a shared gift from the member whose own record `contact_id` is (docs/dev/02 §2.25.10); always 0 on a private gift |
| state | text | `'idea' \| 'bought' \| 'given' \| 'received'` — *bought* only from an idea (§2.25.9) |
| title | text | required |
| note | text null | |
| url | text null | an `http(s)` address only |
| given_on | text null | ISO `YYYY-MM-DD`; null while an idea or bought, required for given and received |
| occasion | text null | a preset key (`birthday`, `christmas`, `anniversary`) or free text |
| when_kind | text null | an open gift's time, idea or bought (docs/dev/02 §2.25.8): `'from_age' \| 'at_age' \| 'christmas_at_age' \| 'on_date' \| 'later'`; null for *now*, and always on a given or received gift |
| when_age | int null | 1–150, for `from_age`, `at_age` and `christmas_at_age` only |
| when_on | text null | ISO `YYYY-MM-DD`, for `on_date` only |
| when_checked_on | text null | ISO `YYYY-MM-DD`: the household's day somebody last answered *Still current?*, or chose the time anew (docs/dev/02 §2.25.8); null on a given or received gift |
| giver_contact_id | text null fk → contact.id | who gives or gave it (docs/dev/02 §2.25.12); never `contact_id`; null on a received gift. No `ON DELETE`: the contact delete moves the name to `giver_left_name` first |
| giver_is_household | int (0/1) | default 0; 1 is *Wir*, the household itself, named first when it gives with people (they sit in `gift_co_giver`); 0 whenever `giver_contact_id` is set |
| giver_left_name | text null | the display name a deleted giver left; cleared once someone else gives it |
| value | int null | what it cost or is worth, a whole number in the instance's `GIFT_CURRENCY` (docs/dev/02 §2.25.16); null for none, `0` for free |
| stored_at | text null | where a bought gift waits (*attic, box 3*, docs/dev/02 §2.25.9); written by *Bought…*, cleared on *Not bought yet*; kept but not shown once given, so its place is still offered |
| group_id | text null fk → gift_group.id | the idea for several people it was noted with (§2.25.11); null for most. No `ON DELETE`: SQLite cannot add `SET NULL` to an existing table's column, so a group is unlinked from its gifts before it is removed (ADR-134) |
| stock_item_id | text null fk → gift_stock_item.id | the stock item it was taken from (docs/dev/02 §2.25.17), set by `stock.assign` and kept through *given* and *For someone else…*; null for most. No `ON DELETE`: unlinked before the item is removed |
| created_at / updated_at | int | |

The three `when_*` columns move together (`src/lib/when/when.ts`); a row whose triple does not
make one *when* is refused on read, and restored from an archive as *now*. Whether an idea waits
is worked out on read against the person's birth date on record (docs/dev/02 §2.13.2) and today, never stored.

Indexed on `(contact_id, state, given_on)`: the card's tabs and the story's page of given and
received gifts (newest `given_on`, then `created_at`) come from it; on `(giver_contact_id, state)`
for what a person gives. The giver's name is read through the access layer
(`giverNameVisibleTo`), null when the reader may not see them. Exported and restored with
the person (§2.15), repointed by a merge.

### gift_co_giver
The people who give a gift together with its first giver (docs/dev/02 §2.25.12): Julia and Andy to
Hilde. Replaced whole whenever the gift's givers are written; read in one batch with the gift.

| column | type | notes |
|---|---|---|
| gift_id | text fk → gift.id | cascade delete; part of the primary key |
| position | int | the order named, from 0; part of the primary key |
| contact_id | text null fk → contact.id | who gives it too; null once they were deleted. No `ON DELETE`: the contact delete moves the name to `left_name` first |
| left_name | text null | the display name a deleted giver left |

Indexed on `contact_id` for what a person gives together with others. A person appears once per
gift, never as the gift's first giver nor its recipient. Names are read through the access layer
(`giverNameVisibleTo`), exported with the gift and restored with it (§2.15), repointed by a merge.

### activity_idea
Something the household wants to do with one person (docs/dev/02 §2.27): *the zoo*, *a concert*.
Open while `done_at` is null; *booked* while `booked_at` is set. Child record of a contact;
visibility per §3.7. Any member who sees an idea may book, tick, rewrite or remove it; only its
author may change its visibility or `hidden_from_person`.

| column | type | notes |
|---|---|---|
| id | text pk | |
| contact_id | text fk → contact.id | cascade delete — who it is with; one person per idea |
| created_by | text fk → user.id | who noted it (*noted by*) |
| visibility | text | `'shared' \| 'private'`, default `'shared'` |
| hidden_from_person | int (0/1) | default 0; 1 keeps a shared idea from the member whose own record `contact_id` is (*Everyone but …*); always 0 on a private idea |
| title | text | required |
| note | text null | |
| url | text null | an `http(s)` address only |
| when_kind | text null | `'on_date' \| 'in_month' \| 'at_age' \| 'from_age'`; null for *some time* |
| when_on | text null | ISO `YYYY-MM-DD` for `on_date`, `YYYY-MM` for `in_month` |
| when_age | int null | 1–150, for `at_age` and `from_age` only |
| booked_at / booked_by | int null / text null fk → user.id | when and by whom it was fixed; null while only an idea |
| done_at / done_on / done_by | int null / text null / text null fk → user.id | the tick, the household's day of it and who ticked; null while open |
| moment_id | text null fk → journal_entry.id | set null on delete — the moment written about it once done (docs/dev/02 §2.27.8) |
| created_at / updated_at | int | |

The `when_*` columns move together (`src/lib/when/when.ts`); a triple that makes no outing
*when* is refused on read, and restored as *some time*. Indexed on `(contact_id, done_at)` for
a person's card and on `(done_at, when_on)` for the household's by day. Removing an idea deletes
the row. Exported and restored with the person (§2.15), repointed by a merge.

### todo
Something the household still owes one person (docs/dev/02 §2.26): *give the book back*. Open
while `done_at` is null. Child record of a contact; visibility per §3.7. Any member who sees a
to-do may tick, untick, rewrite or remove it; only its author may change its visibility.

| column | type | notes |
|---|---|---|
| id | text pk | |
| contact_id | text fk → contact.id | cascade delete — who it is about |
| created_by | text fk → user.id | who noted it (*noted by*); not who should do it |
| visibility | text | `'shared' \| 'private'`, default `'shared'` |
| title | text | required |
| due_on | text null | ISO `YYYY-MM-DD`; null for no day |
| done_at | int null | when it was ticked; null while open |
| done_on | text null | ISO `YYYY-MM-DD`, the household's day of the tick — its place in Activity (docs/dev/02 §2.23); null while open |
| done_by | text null fk → user.id | the member who ticked it |
| created_at / updated_at | int | |

Indexed on `(contact_id, done_at)` for a person's open to-dos and on `(done_at, due_on)` for the
household's by day (Home's band, `/todos`), and on `(contact_id, done_on, done_at)` for the
story's page of done ones. Removing a to-do deletes the row, so a done one leaves Activity
with it. Exported and restored with the person (§2.15),
repointed by a merge. A Monica task arrives as one (docs/dev/02 §2.26.8) with the id
`monica:task:<id>`, so importing again writes it once.

FTS: `title` indexed (3.5).

### photo
| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk | |
| contact_id | text fk → contact.id null | null = general/shared moment |
| created_by | text fk → user.id | |
| visibility | text | `'shared' \| 'private'` |
| journal_entry_id | text fk → journal_entry.id null | set = belongs to that entry (§2.20), not the gallery |
| circle_id | text null | set = belongs to that circle's photos (docs/dev/02 §2.4.2), not to any person; no fk |
| circle_role | text null | the circle role the photo shows, as picked; null = the circle as a whole |
| gift_stock_item_id | text null | set = the one picture of that stock item (docs/dev/02 §2.25.17), not to any person; unique, no fk |
| framing_of | text null | set = the avatar framing of that gallery photo, or a profile picture cut from that circle photo (docs/dev/02 §2.14); no fk |
| cut_from | text null | set = a photo of its own that was cut from that circle photo (docs/dev/02 §2.14); no fk |
| crop_x / crop_y / crop_size | real null | a framing's square, in its photo's full-size pixels |
| file_path | text | path within media volume (original, sanitized) |
| thumb_path | text | generated thumbnail path |
| view_path | text null | a circle photo's 1600 px view beside its larger full picture; null = the full picture is the view |
| mime | text | |
| width / height | int | |
| size_bytes | int | |
| caption | text null | |
| taken_at | text null | when the picture was taken, read from its EXIF in the browser before the re-encode (docs/dev/02 §2.14): `YYYY-MM-DDTHH:MM:SS` as the camera wrote it, plus its `±HH:MM`/`Z` offset when it wrote one; null = unknown. Shown and ordered by when set, else `created_at` |
| taken_month_day | text, generated | `MM-DD` of `taken_at` (virtual), null with it; indexed (`photo_taken_month_day_idx`) for *On this day*'s gallery photos |
| pinned_at | int null | when the household pinned this gallery photo as a favourite (docs/dev/02 §2.14); null = not one |
| created_at | int | |

Note: `user.avatar_photo_id` and `contact.avatar_photo_id` reference this table.

**A framing is a photo row of its own.** Wearing a gallery photo through a chosen square
stores that square, rendered once, as a row with `framing_of` pointing at the photo; the
contact's `avatar_photo_id` points at the framing. Its own id keeps media addresses immutable
(a new square is a new row, never new bytes behind an old URL). Each photo has at most one
framing — the repository replaces it in the same transaction that makes it the avatar. It is
never listed in the gallery, copies its photo's `visibility` and `created_by` so exactly the
same people see it, follows a change of the photo's visibility, and is deleted with the photo.
`framing_of` carries no foreign key for the same reason as `avatar_photo_id`.

**A favourite is a moment, not a flag.** `pinned_at` says when a gallery photo was pinned, so
the gallery can show favourites first, the latest pin leading, and the rest newest first
(`src/lib/server/domain/media/gallery-order.ts`). It sits on the photo, so a pin is the
household's rather than one member's (docs/dev/04 §4.9).

**A photo has at most one owner:** a contact (its gallery), a journal entry (which also names
the entry's contact), a circle, or a stock item (`gift_stock_item_id`, below). A circle photo has `contact_id` null and is read through its
circle: visible when the circle is, and shared or the viewer's own (§3.7). Its `circle_role` is
stored as it was picked from the circle's roles and matched to the members' roles by the
members list's folding (trimmed, case-folded), so a role nobody has any more keeps its photos.
`circle_id` carries no foreign key for the reason `journal_entry_id` has no cascade (below): the
repository removes a circle's photos, and their files, with the circle: deleting a circle
(`circle` below) turns the cuts of all its photos (below) first, as removing one photo does,
then deletes every photo of the circle — the deleter's or not — and unlinks the files after the
commit. Archiving a circle keeps its photos.

**A profile picture can be cut from a group photo** (docs/dev/02 §2.14, ADR-116). A
*cut* is a framing of a circle photo with `contact_id` set to the person who wears it: one per
photo **and person**, enforced by the partial unique index `photo_framing_person_idx` on
(`framing_of`, `contact_id`) where `framing_of` is set. Like any framing it copies the circle
photo's `created_by` and `visibility`, and follows a change of it to shared; it is rendered at
1024 px. It is served like any photo of a person — where the person is visible and the cut is
shared or the viewer's own (§3.7) — so the circle page names a wearer only to whoever may see
them, and only counts the others. A cut is never deleted from under its person. Whatever takes it off them turns the row
into a gallery photo of theirs in the same transaction: `framing_of` and the square are
cleared, `created_at` and `taken_at` become the group photo's, and `cut_from` names the group
photo — when they put on another picture (the cut becomes theirs, unworn), when the group photo
is removed (still worn, `cut_from` cleared, as on every photo that named it), when it turns
private (still worn, made shared), and when a merge leaves a record with a cut it does not wear.
The decisions are pure (`src/lib/server/domain/media/cuts.ts`); the writes are
`src/lib/server/db/cut-turning.ts`.

**A circle photo keeps three files.** `file_path` is the full picture, up to 4096 px on its
longest edge so faces can be cut from it, and only the cropper loads it; `view_path` the 1600 px
view the strips and the lightbox load (`/media/<id>?view`); `thumb_path` the thumbnail, which
the grid shows. A photo without a view — every person's
and journal photo, and a circle photo no larger than the view — serves its full picture for it.

**A stock item's picture is one file.** At most 320 px and 100 KB, `file_path` and `thumb_path` name the
same key and `view_path` is null, so every size serves it. It is seen by whoever sees the item
(`stockItemVisibleTo`, §3.7), whatever its own `visibility` says, which follows the item's. The
repository replaces it in one transaction and removes it with its item, rows first, then the file;
it is in no gallery and never on *On this day*.

**`journal_entry_id` carries no cascade.** It was added by migration `0002` as a plain
`REFERENCES`, and adding one now would mean rebuilding `photo` — which cannot be dropped
while `contact.avatar_photo_id` points at it. So the database *refuses* to delete a journal
entry that still has photos, and the repository deletes them itself, first, returning their
file paths to unlink. Every path that removes an entry or a contact does this; the schema
declaration matches what is enforced rather than what was intended.

### tag
| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk | |
| name | text | unique per household as written; naming a tag on a person, the Monica and vCard imports and the matching review find the one there whatever its case, umlauts included (docs/dev/02 §2.8) |
| color | text | Catppuccin accent name |
| created_at / updated_at | int | |

### contact_tag
| column | type | notes |
|---|---|---|
| contact_id | text fk | cascade |
| tag_id | text fk | cascade |
| pk (contact_id, tag_id) | | |

### circle  [M2]
A named context/group that connects people (class, course, club, team, workplace,
friend group). See [02-features.md §2.4.2](02-features.md).

| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk → household.id | cascade delete |
| created_by | text fk → user.id | owner for privacy |
| visibility | text | `'shared' \| 'private'` |
| name | text | |
| description | text null | |
| kind | text | `'friends' \| 'family' \| 'school' \| 'class' \| 'course' \| 'club' \| 'team' \| 'work' \| 'neighborhood' \| 'other'` |
| color | text | Catppuccin accent name |
| parent_circle_id | text fk → circle.id null | optional nesting (School › Class); set from the circle page (*Belongs to*, *New sub-circle*, *Add existing*, *Detach*), the list's *New circle*, the API import and the demo seed — never into a loop, hidden circles included, one check for all (`domain/circles/nesting.ts`, ADR-125, ADR-126); the Circles screens show it (docs/dev/02 §2.4.2) |
| start_date | text null | the context's own period, e.g. school year: an ISO day as the circle page's edit form sets it; an API import may stop at the month or the year |
| end_date | text null | not before `start_date`, compared at the coarser precision of the two (`circle-details.ts`) |
| archived_at | int null | no use-case or screen yet |
| created_at / updated_at | int | |

**Deleting a circle** (docs/dev/02 §2.4.2) is the circle's creator's, always, and an admin's when it
is shared (§3.7). It runs in one transaction (`circle-deletion.ts`): the `DELETE` of the circle
row carries `circleDeletableBy` as its own condition, so nothing is deleted for anyone else and
the use-case answers `CircleGoneError`; `circle_membership` rows cascade, and a nested circle
keeps everything of its own and only loses its parent (`parent_circle_id` `ON DELETE SET NULL`).
The circle's photos go in the same transaction, after their cuts are turned (`photo`), and the
deletion is logged (`activity_log`). It takes what the deleter cannot see as well — other
members' private photos, the memberships of people private to someone else — as deleting a
person takes others' private notes; the confirm step's counts (`circleDeletionPreview`) include
those photos and their wearers, but only the members the deleter sees, and they name only the
children the deleter sees.

### circle_membership  [M2]
A contact's time-bounded membership in a circle. The same two contacts sharing a circle
is what yields a **derived shared-context connection** (not stored as an edge).

| column | type | notes |
|---|---|---|
| id | text pk | |
| circle_id | text fk → circle.id | cascade delete |
| contact_id | text fk → contact.id | cascade delete |
| role | text null | e.g. `student`, `teacher`, `coach`, `member`, `captain` |
| start_date | text null | when the contact joined (null = unknown) |
| end_date | text null | when the contact left (null = ongoing) |
| note | text null | |
| created_by | text fk → user.id | |
| created_at / updated_at | int | |

No uniqueness on `(circle_id, contact_id)` — a contact may have multiple membership
periods in the same circle (left and rejoined). Indexed on `circle_id` and `contact_id`.

### activity_log  [M2]
Feeds the "What's new" household feed and the "last edited by" trails.

| column | type | notes |
|---|---|---|
| id | text pk | sortable id doubles as feed cursor |
| household_id | text fk | |
| actor_id | text fk → user.id | who did it |
| action | text | `'create' \| 'update' \| 'delete' \| 'archive' \| 'merge' \| 'export' \| 'import'` |
| entity_type | text | `'contact' \| 'note' \| 'relationship' \| 'photo' \| 'interaction' \| 'household' \| ...` |
| entity_id | text | polymorphic (no FK; entity may be deleted) |
| contact_id | text null | the contact this change is "about", for grouping/links |
| visibility | text | mirrors the affected record's visibility at write time |
| summary | text | short human-readable description, precomputed |
| created_at | int | |

The feed query filters `visibility='shared' OR actor_id = :viewer` and excludes items
whose subject contact the viewer cannot see.

**Who writes a row.** No context outside `domain/activity/` builds one: a use-case reports an
`ActivityEvent` (`{ kind: 'contact.deleted', … }`) with the write it belongs to, and the adapter
turns it into the row — `action`, `entity_type`, `summary` and all — with `activityEntry`, in
that write's transaction (docs/dev/04 ADR-120). The two lines written in the member's language
(a restore, an API import) come from the `ActivityWording` port the composition root fills.

**In use for deletions and merges** (docs/dev/04 §4.9): a contact's deletion writes one row, in
the same transaction as the delete, and a merge writes one the same way — both end a name that
nothing else can report afterwards. A merge's `contact_id` names the survivor, who still has a
page; a deletion's is null. Nothing else writes here, because everything else can be read
from the tables it happened to. `summary` is precomputed and `visibility` copied from the
deleted record, since neither can be recovered afterwards; `entity_id` names a row that no
longer exists, which is why it carries no foreign key.

**And for last names given to several people at once** (docs/dev/02 §2.2.4.4): one
row per batch, `action = 'update'`, `entity_type = 'last_name'`, `entity_id` the first person
named, `contact_id` null, `visibility` private when any of them is. Its `summary` holds the
**facts** as JSON (`{"lastName":"Brunner","count":4}`) rather than a sentence: the people are
still there, so Home says the line in each reader's language at read time (`noticeContentOf`,
`src/lib/stream/notices.ts`); rows stored as an English or German sentence before are still
read. It is written in the same transaction as the names.

**And for a name edited on a profile** (docs/dev/02 §2.2): one row per save that changes a part or
the shown name, `action = 'update'`, `entity_type = 'contact_name'`, `entity_id` and
`contact_id` the person (so the line links to them), `visibility` the person's, and the facts
`{"from":"…","to":"…"}` in `summary`, said per reader like the batch above.

**And for a link to Immich set or removed** (docs/dev/02 §2.24): `action = 'update'`,
`entity_type = 'immich_link'`, `entity_id` and `contact_id` the person, `visibility` the
person's, `summary` a sentence (*linked Anna to Immich*). Written in the same transaction as the
link; not shown in the stream, which reports deletions and renames, not links.

**And for a note removed by someone other than its author** (docs/dev/02 §2.5, §3.7 below): an
admin removing a member's shared note writes one row in the delete's transaction,
`action = 'delete'`, `entity_type = 'note'`, `entity_id` the note, `contact_id` the person,
`visibility` the person's (the note was shared), and the facts
`{"person":"Kurt","authorId":"…","authorName":"Nina"}` in `summary` — never the note's text.
Home says it per reader: *your note* to its author, *Nina's note* to everyone else. An author
removing their own note writes nothing.

**And for a member removed** (docs/dev/02 §2.1): `action = 'delete'`, `entity_type = 'member'`,
`entity_id` the member, `contact_id` null, `visibility` shared, and the facts `{"name":"Nina"}`
in `summary`, said per reader (*Andy removed Nina from the household*). Written in the same
transaction as the removal. **A member restored** writes the same row with `action = 'update'`
(*Andy restored Nina to the household*), in the restore's transaction; the action alone tells
the two lines apart.

**And for a circle deleted** (`circle` above): `action = 'delete'`, `entity_type = 'circle'`,
`entity_id` the circle, `contact_id` null, `visibility` the circle's (so a private circle's
deletion is seen only by its creator, the only one who could delete it), and the facts
`{"name":"Class 1B"}` in `summary`, said per reader (*Andy removed the circle Class 1B*) and
linking nowhere. Written in the same transaction as the deletion.

### immich_link  [M3]
Which person in the household's Immich library a contact is (docs/dev/02 §2.24,
docs/dev/04 ADR-101). Only present when Immich is configured; the photos themselves
stay in Immich and nothing of them is stored here.

| column | type | notes |
|---|---|---|
| contact_id | text pk fk → contact.id | cascade: deleted with the contact |
| immich_person_id | text unique | Immich's UUID for the person; no FK, it lives in another program. One Immich person is one contact |
| linked_by | text fk → user.id | the member who set it |
| linked_at | int | |

No visibility of its own: reads join `contact` and go through `contactVisibleTo` (§3.7), so the
link is seen by exactly those who see the contact. The unique index on `immich_person_id`
(`immich_link_person_unique`) holds one person to one contact even when two links race; whoever
holds a person is named to another member only through `canViewContact`. A merge carries the merged record's link to
the survivor unless the survivor already has one (`update or ignore`, docs/dev/02 §2.2). Export
writes it under the person as `immich: { person, linked_by, linked_at }`; restore refuses an id
that is not a UUID.

### immich_ignore  [M3]
A proposal of *Find your people* a member turned down: this contact is not that Immich person
(docs/dev/02 §2.24.7). Household data like a link.

| column | type | notes |
|---|---|---|
| contact_id | text fk → contact.id | cascade: deleted with the contact |
| immich_person_id | text | Immich's UUID for the person; no FK |
| ignored_by | text fk → user.id | the member who ignored it — shown as *Ignored by … on …* |
| ignored_at | int | |

Primary key `(contact_id, immich_person_id)`: a pair is ignored once, and a second ignore keeps
the first record. No visibility of its own: reads and removals (*Propose again*) join `contact`
and go through `contactVisibleTo` (§3.7). Not written to the activity log — the row is its own
record of who and when. A merge carries the merged record's pairs to the survivor (`update or
ignore`: the survivor's own record of a pair wins). Export writes them under the person as
`immich_ignored: [{ person, ignored_by, ignored_at }]`; restore refuses an id that is not a UUID.

### immich_name_ignore  [M3]
A face of *New from Immich* the household said is nobody to add (docs/dev/02 §2.24.7).
Unlike `immich_ignore` it names no contact — there is nobody to
pair it with — so it belongs to the household.

| column | type | notes |
|---|---|---|
| household_id | text fk → household.id | cascade: deleted with the household |
| immich_person_id | text | Immich's UUID for the person; no FK, it lives in another program |
| ignored_by | text fk → user.id | the member who ignored it — shown as *Ignored by … on …* |
| ignored_at | int | |

Primary key `(household_id, immich_person_id)`: a face is ignored once, and a second ignore keeps
the first record. Every read and removal (*Propose again*) is held to the viewer's household; there
is no contact visibility to check, so every member sees every row. Not written to the activity
log. It travels in the archive (§2.15, `immich_names_ignored`), so a restored household is not
offered those faces again.

### contact_source_link  [M3]
The household's answer for one card of another address book in the matching review (docs/dev/02
§2.16): this card *is* that person, or it was skipped. Read the same export again and only new
and changed cards are asked about; a skipped card stays skipped until someone asks again.

| column | type | notes |
|---|---|---|
| household_id | text fk → household.id | cascade: deleted with the household |
| source | text | `vcard:google` · `vcard:nextcloud` · `vcard:other`, read from the file itself |
| external_uid | text | the card's key there: its UID, else Google's contact id from its photo URL, else its folded name and first email or number |
| contact_id | text? fk → contact.id | the person the card is; null for a skip. Cascade: the answer goes with its person |
| state | text | `linked` · `skipped`; a check holds `linked` ⇔ `contact_id` set |
| card_name | text | the card's name when answered, so *Skipped contacts* lists it without the file |
| card_hash | text | the card as answered (stamps like `REV` left out); a different hash is a changed card |
| answered_by | text fk → user.id | |
| answered_at | int | |

Primary key `(household_id, source, external_uid)`; the latest answer for a card replaces the one
before. Like a declined suggestion, an answer belongs to the household, and anyone may take a skip
back. What a read may *say* follows the person it names: a card linked to someone the member may
not browse (`contactBrowsableBy` — someone else's private person, or someone archived) is only
said to be taken care of, never who it is, and is left alone. Written by the review's apply in the
transaction that writes the people. A merge carries the merged person's links to the survivor
(a card key names one person, so they cannot collide). It travels in the archive (§2.15,
`address_book_cards`), so a restored household is not asked about those cards again; a link to
somebody the archive does not hold is left out.

### nextcloud_card  [M3]
The linked Nextcloud book's cards as the last sync saw them (docs/dev/02 §2.16.3): the base of the
three-way comparison, so a sync tells what the card changed from what Stella changed. Which
person a card is stays in `contact_source_link` (`source = nextcloud:<book>`, keyed by the UID).

| column | type | notes |
|---|---|---|
| household_id | text fk → household.id | cascade |
| source | text | `nextcloud:<address book>` |
| href | text | the card's path in the book |
| uid | text | the card's UID; unique per `(household_id, source)` |
| etag | text | the card's ETag, sent as `If-Match` when Stella writes it |
| vcard | text | the card as last read or written |
| stella_hash | text? | the person's kept fields when last in step; null means *write them out at the next sync* — set by a conflict's answer and for a card Stella has never written |

Primary key `(household_id, source, href)`. A card deleted in Nextcloud drops its row and its
link, never the person. Not in the archive: a restored household reads the book afresh.

### nextcloud_sync  [M3]
Where the last sync of the linked book left off.

| column | type | notes |
|---|---|---|
| household_id | text fk → household.id | cascade |
| source | text | `nextcloud:<address book>` |
| sync_token | text? | the book's `sync-collection` token; null asks for every card |
| synced_at | int | when the last sync finished; a sync on opening Stella waits ten minutes after it |

Primary key `(household_id, source)`. The token is saved last, so a sync cut short is run again
from the same place.

### nextcloud_conflict  [M3]
A fact a linked card changed while Stella changed it too (docs/dev/02 §2.16.3), waiting under
*Data quality* for a member's answer. Until then Stella keeps its side and the person's card is
not written.

| column | type | notes |
|---|---|---|
| contact_id | text fk → contact.id | cascade: goes with the person |
| kind | text | `firstName` · `lastName` · `birthday` · `photo` |
| household_id | text fk → household.id | cascade |
| source | text | `nextcloud:<address book>` |
| stella_value | text | Stella's side as found, as JSON; `null` for a photo, whose pictures are read when shown |
| card_value | text | the card's side as found, as JSON; `null` for a photo |
| found_at | int | |

Primary key `(contact_id, kind)`: a later sync replaces the waiting one. Read only about people
the member may browse. Answering takes one side and clears the person's `stella_hash`. A merge
drops the merged person's conflicts: the survivor is written onto the card, and a card still
saying otherwise asks again. Not in the archive.

### suggestion_dismissal  [M2]
The claims the household has declined, so a suggestion answered once is not offered again
(docs/dev/02 §2.4.1, ADR-117).

| column | type | notes |
|---|---|---|
| id | text pk | |
| household_id | text fk | the household decided, not the member who clicked |
| relation | text | `'parent' \| 'sibling'` — what the claim would have stored — `'last_name'` or `'same_address'` |
| pair_key | text | the two contact ids, sorted and space-separated; for `last_name`, the contact id, a space and the folded surname; for `same_address`, the contact ids sorted and comma-joined, a space and the folded line |
| dismissed_by | text fk → user.id | who answered, for the trail |
| dismissed_at | int | |

Unique on `(household_id, relation, pair_key)`: one claim, one answer.

**Keyed by the claim, never by the rule.** Declining *"Wing Kam is Steve's parent"* answers
those two people and that relation — keyed by rule, the same claim would come straight back
the moment another rule reached the pair. `pair_key` carries no foreign keys because it names
two contacts in one column; the use-case refuses a claim naming anyone the viewer cannot see
before a row is ever written, and a deleted contact leaves a row that matches nothing.

A row constrains only what Stella **offers**. It never touches what the kinship engine derives
or what a profile displays, and deleting it (*Ask again*) puts the suggestion back.

**A declined last name** (*Not Brunner*, docs/dev/02 §2.2.4.2) shares the table
rather than adding one: `relation = 'last_name'`, keyed by the person and the surname folded
the §2.2.1 way, so *Brünner* and *brunner* are one answer and a different name can still be
proposed. The column is text, so this needed no migration; the relationship log reads only
the other relations, and the *Last names* page lists these with *Offer again*.

**Not the same address** (docs/dev/02 §2.2, *A shared home*) does the same with
`relation = 'same_address'`: the people shown and their line folded like the home editor folds
it. A finding counts as answered while everyone at the line is among the people named, so
someone new at it asks again and someone gone leaves the answer standing. *Ask again* deletes
only a row that holds back a finding the viewer can see. The table travels in the archive (§2.15,
`declined_suggestions`), so a restored household is not offered again what it already declined.

### command_receipt  [M3]
A command id that has been claimed or applied (docs/dev/04 §4.11.2), so a
change that arrives twice — a phone that lost its connection after Stella saved — is applied
once.

| column | type | notes |
|---|---|---|
| id | text pk | the command's id, a ULID made where the command was issued (often the device) |
| household_id | text fk | |
| member_id | text fk → user.id | whose command it is; another member reusing the id is refused |
| type | text | the command's name, e.g. `moment.capture` |
| status | text | `'pending'` while a run holds the claim, `'applied'` once done |
| result | text | the handler's answer as JSON, handed back to a resend |
| claimed_at | int | when the current claim was taken |
| completed_at | int | when it was applied |

**A claim is the primary key.** `INSERT … ON CONFLICT DO NOTHING` either takes the id or leaves
the earlier claim standing, so two runs of one command cannot both apply it. A refusal the
member can act on deletes the claim, so the corrected command can be sent under the same id. A
claim left *pending* for a minute is presumed abandoned by a run that stopped mid-way and is
taken over: a possible duplicate is preferable to a moment presumed saved and never written.

**Never replayed.** Nothing is derived from a receipt; the tables stay the truth. A row holds
ids, not content, and is **pruned at start once claimed more than 90 days ago**
(`RECEIPT_RETENTION_MS`): a device offline longer than that may send a command a second time and
have it applied again. It travels in the archive (§2.15, `command_receipts`) for the same reason: a household restored
onto a new server still recognises what an unsent phone already delivered. Only an applied
receipt is restored; one pending at the export is left out, so its resend is applied once.

### change_set
One applied change set and what takes it back: the assistant's, a moment saved or edited by hand,
or a gift idea, to-do or outing added by hand, each a set of one (docs/dev/02 §2.23).

| column | type | notes |
|---|---|---|
| id | text pk | the set's ULID; a second insert with it is refused |
| household_id | text fk | removed with the household |
| member_id | text fk → user.id | who saved it; removed with the member |
| created_at | integer | milliseconds |
| inverse | text | JSON: what takes the set back; for a link, a membership or a tag the whole row before and after; for a moment's edit its text, people, day, visibility and, by hand, its photo rows |
| undone_at | integer null | when it was taken back |
| moment | text null | JSON `{entryId, digest, contactId}`, by hand also its photos and Immich references: the moment written inside the set; its undo removes it while the digest is unchanged |

**Pruned at start and whenever a set is written, once created more than 24 hours ago**
(`CHANGE_SET_RETENTION_MS`), since it holds the old values. The files of photos an edit took off go with it. It is left out of the household export (§2.15).

### change_proposal
What an MCP client proposed and has yet to confirm (docs/dev/02 §2.28.10).

| column | type | notes |
|---|---|---|
| id | text pk | the `proposalId`, a ULID; the id of the change set its confirmation writes |
| household_id | text fk | removed with the household |
| member_id | text fk → user.id | who proposed it; nobody else may confirm it; removed with the member |
| created_at | integer | milliseconds |
| expires_at | integer | 10 minutes after `created_at` (`PROPOSAL_LIFETIME_MS`) |
| changes | text | JSON: the changes as the client sent them, for a new proposal when a value changed |
| items | text | JSON: per change its key, action and person, its command or moment, the value it expects, the new person it adds and whether it is on record already |
| result | text null | JSON: the answer of the first confirmation, which a second one answers again |

**Pruned at start and on each new proposal**: unconfirmed once expired, confirmed once created more
than 24 hours ago. It is
left out of the household export (§2.15).

## 3.4 Partial & fuzzy dates

People often don't know a full birthdate. In code a date has one of four **precisions**:

- `full` — `1990-04-23`
- `month_day` — `--04-23` (birthday known, year unknown)
- `year` — `1990`
- `age` — an approximate birth year worked out from an age (*this year − age*), entered or
  imported; flagged as estimate. Its age is *this year − that year*, so it grows at New Year
  with no reference day kept (`estimatedAge`, docs/dev/02 §2.13.1).

The first three are stored in `birth_date` with `birth_date_precision`. An estimate is stored in
`birth_year_estimate` (ADR-151), so `age` is no stored value; one rule each way keeps the two apart:

- **Reading** (`profileBirth`, `src/lib/server/db/profile-birth.ts`): an estimate with no birth
  date beside it reads as that `YYYY` with precision `age`. Every read of a profile's birth date
  takes it from there; a query on the raw columns would miss the estimate without an error. An
  estimate beside a day without a year reads as that day; the *birth date on record*
  (`recordedBirth`), which ages count from, is the estimate there (ADR-152).
- **Writing** (`storedBirth`, `src/lib/server/domain/contacts/stored-birth.ts`): an `age` value goes
  into `birth_year_estimate` and empties `birth_date`; a full date, a year or no date at all clears
  the estimate; a day without a year leaves it as it is.

An **archive** (§2.15) writes an estimate alone as `birth_date: YYYY` with
`birth_date_precision: age`, as before the column, so an older Stella reads it; it names
`birth_year_estimate` only beside a day without a year. A restore reads both forms, and where an
archive names an estimate beside a full date or a year, the date wins and the estimate is left out.

The UI renders accordingly (e.g. age hidden when only month/day known). Reminders use
`month_day`/`full`.

In code a birth date is a **`PartialDate`** — `{ value, precision }`, `src/lib/dates/partial-date.ts`,
pure and client-safe. The rules about it live there and nowhere else: `partialDateOfDay` takes
the precision from a typed or imported day's shape, `namesADay` / `DAY_PRECISIONS` say which
precisions a birthday and its reminder can fall on (the SQL filter reads the same list), and
`comparePartialDates` orders two as far as both say — `null` for a year-less day against a dated
one, and for two dates in one year when either knows only the year. Reading a day into its parts
(`dayParts`), and asking whether it is a whole day that exists (`isWholeDay`, what a
relationship's `since_date` must be), is `src/lib/dates/calendar.ts`. The contact rows the
repository hands out carry the value and its precision as two fields; `dayLabel` stays the one formatter.

A photo's `taken_at` is a moment, not a partial date: `src/lib/media/taken-at.ts` holds its rule,
and the SQL that orders photos by it (`db/photo-dated-at.ts`) is held to the same answers by its
parity test.

## 3.5 Full-text search (FTS5)

- Six FTS5 virtual tables: `contact_fts`, `note_fts`, `gift_fts`, `todo_fts`, `plan_fts` and `journal_fts`, each storing its own indexed text
  (not `content=`-linked to the base tables, since what is indexed is assembled rather than
  copied — see below), kept in sync via triggers on insert/update/delete.
- A note's indexed content is **not** its raw body: the `@{contact:<id>}` tokens (§2.20.1) are
  **cut out whole** — id included, since an imported contact's id is a source id like
  `monica:contact:9` (§2.16) whose parts are words people search for — and the mentioned
  people's display names appended, so a mention stays findable by name and neither "contact"
  nor "monica" sits in every note that names someone. Triggers on `note_mention` and on a
  rename of a mentioned contact keep that current.
- A journal entry's indexed content is built like a note's — title, body with the mention
  tokens cut out, the mentioned people's current names — with triggers on `journal_entry`,
  `journal_mention` and a mentioned contact's rename. Its `#tags` stay in the body, so a tag is
  a word of the index too; a one-`#tag` query instead joins `journal_entry_tag` and matches the
  tag's word as a phrase only to cut the snippet around it (docs/dev/02 §2.20.2).
- A gift's indexed content is its `title` and `note` — never `url` or `occasion` (docs/dev/02
  §2.25.5). Every write to a gift, the restore and the conversion of Monica gift notes included,
  goes through the `gift` table, so its three triggers cover them all. A database migrated
  only part of the way (no `gift` table yet — only a migration test builds one) gets the gift
  part on the first start that has the table, since the fingerprint records whether it was
  built.
- A to-do's indexed content is its `title` alone (docs/dev/02 §2.26.7), open and done ones alike —
  the search marks a done one rather than hide it. Its triggers are insert, delete and an
  update of `title`; ticking changes nothing indexed. The `todo` table is guarded like `gift`'s:
  both are *optional parts* (`OPTIONAL_PARTS`, `db/search-index.ts`), built on the first start
  that has their table.
- An outing idea's indexed content is its `title`, `note` and `url` (docs/dev/02 §2.27.10), open and
  done alike. Its triggers are insert, delete and an update of those three columns; booking and
  ticking change nothing indexed. The `activity_idea` table is an optional part like `todo`'s.
- What a trigger writes is fixed when the trigger is created, so the index carries a
  **fingerprint** of the definitions that built it (`search_index_meta`). A startup whose
  definitions hash differently re-creates the triggers and rebuilds the rows; an unchanged one
  touches nothing. That is the upgrade path — no version number to bump by hand.
- Query layer unions results, applies visibility filtering **after** the FTS match, and
  returns snippets with highlight.
- People are not ranked by the index: `contact_fts` holds one text per person, so `bm25` cannot
  tell a name from a description, and it weighs words by how often they occur in records the
  viewer may not see. The query answers with everyone matching and visible; the use-case orders
  them (names first, then A to Z, docs/dev/02 §2.9) and cuts to 20.
- Tokenizer: `unicode61` with diacritics folding (so "Jose" matches "José").

## 3.6 Seed data

On first run, seed the built-in `relationship_type` rows (household_id NULL) and, once
the household exists, no per-household copy is needed unless customized. A small set of
starter tags may be offered but not forced.

## 3.7 Access-control rules (summary)

A viewer `u` may read a record `r` iff:

1. `r.visibility = 'shared'` **and** `r`'s subject contact (itself or its parent
   contact) is visible to `u`; **or**
2. `r.created_by = u.id` (owner always sees their own).

Contact visibility is the root: a `private` contact is visible only to its creator; a
`shared` contact is visible to the whole household. Child records (`note`, `photo`, `gift`, `todo`,
`activity_idea`, `interaction`) additionally hide when they are `private` and not owned by `u`, even on a
shared contact. A **gift** kept from the person it is for (`hidden_from_recipient`) also hides
from the member whose own record that person is, unless they noted it (`canViewGift` /
`giftVisibleTo`, docs/dev/02 §2.25.10). A gift's **giver** is named only when the giver contact
is visible too (`giverNameVisibleTo`); otherwise the gift reads *vergeben*, without the id. A surprise **for several people at once** (a `gift_group`
with `hidden_from_recipients`) hides every gift of the group from each member whose own record
any of them is for — Mama does not see Papa's gift of the joint idea either (ADR-134); an **outing** kept from its person
(`hidden_from_person`) likewise — both are a *surprise* (`canViewSurprise` / `surpriseVisibleTo`, docs/dev/02 §2.27.4). A **Christmas list entry** (`gift_occasion_person`) has no visibility of its own: it is read and written only for a person the viewer may see. A **stock item** (`gift_stock_item`) hangs off no contact: it is visible to its household when shared, to its author when private, and only while at least one of its pieces is not a gift hidden from the viewer by the gift rule above — a hidden piece is not counted for them either (`stockItemVisibleTo`, docs/dev/02 §2.25.17); its picture is served by the same rule. Relationships require **both** endpoints visible. A **circle** follows the
same contact-like rule (shared to the household, or private to its owner); a
**circle_membership** — and any derived shared-context link — is visible only when both
its circle and the member contact are visible. A **circle photo** is visible when its circle
is, and it is shared or the viewer's own — the child-record rule with the circle in the
contact's place (`canViewCirclePhoto` / `circlePhotoVisibleTo`). A **journal_mention** or **note_mention** (and the
passive "Mentioned in" item it drives) is visible only when its parent entry is visible to
the viewer (child-record rule — a private entry ⇒ only its author) **and** the referenced
contact is visible; a **shared** entry may reference only household-visible contacts, so a
mention never widens access nor reveals a `private` contact's existence. A **journal_subject**
reads with its parent entry, which is visible when it is the viewer's own or shared with its
anchor visible; a **shared** entry may be about household-visible contacts only
(`allowedForAudience`, as for mentions), so every subject of a shared entry is one the whole
household sees. An **activity_log**
entry outlives what it describes, so it is scoped by itself: within its household, shared or the
viewer's own action (`canViewActivity` / `activityVisibleTo`). Admins gain no special
access to `private` records.

**Adding a relationship.** Every member may link two people they both see — there is no
read-only member — so the right to add one to a person is seeing them (`canAddRelationshipTo`,
which the person page and the explorer read before the family tree offers its slots for
missing parents, docs/dev/02 §2.7); the other end is checked when it is chosen, and the use-case
refuses a person the author no longer sees.

**Removing an authored record.** A **note**, **journal entry**, **touchpoint**, **person photo** or **circle photo** may be removed by its author, always, and by an
admin of the household when it is `shared` — and either must see it first, so an admin gains
nothing on a private one (`canRemoveAuthored` / `authoredRemovableBy`, and `canRemoveCirclePhoto` / `circlePhotoRemovableBy` with the circle in the contact's place, held to the same rows
by the parity test). A **circle** is deleted by the same rule with the circle as the record: its
creator, always, and an admin when it is shared — both must see it, so a private circle is its
creator's alone (`canDeleteCircle` / `circleDeletableBy`, held to the same rows by the parity
test). The remover is a viewer plus `isAdmin`, which the route reads from the
signed-in user's `role` (`requireRemover`). The role counts in these rules and in three more.
Deleting or merging a **person** is an admin's, on a person they see — for a merge, both
(`canDeleteContact` / `contactDeletableBy`, `canMergeContacts` / `contactMergeableBy`, held by
their own parity test). The use-case refuses a member as for a person not there, and the write
asks again inside its transaction. Removing a **member** is an admin's, on any other current
member of their own household (`canRemoveMember` / `memberRemovableBy`). Restoring one is an
admin's too, on any former member of their own household (`canRestoreMember` /
`memberRestorableBy`); both are held by their own parity test.
The delete is scoped by the SQL condition itself, so the right is checked when the removal
reaches the server, not when *Remove* was pressed. **Editing** a note or a touchpoint is the author's alone, and
only while they still see it (`canEditAuthored` / `authoredEditableBy`, held to the same rows by
the same parity test): an admin removes, never edits. **Editing a person** — name, description,
gender, job, archive, *no last name* — is anyone's who sees them, and each write carries
`contactVisibleTo` in its own statement, so a person made private since the editor was read is
answered for as one that is not there. A removal
by someone other than the author is logged as `record.removed`, in the delete's transaction (`activity_log`). Household facts — dates, fields, relationships,
memberships, gifts, to-dos, tags — stay open to anyone who sees them.

These rules are enforced centrally in the data-access layer (see
[04-architecture.md](04-architecture.md)), never ad hoc in UI code. They are stated twice — as
predicates in `access/visibility.ts` and as SQL conditions in `access/query-scoping.ts` — and
`access/visibility-parity.test.ts` holds every pair to the same rows.
