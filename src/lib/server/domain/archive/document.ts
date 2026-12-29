import type { HouseholdSnapshot, TableRows } from './archive';

// Keyed by id, never by name, since two people can share one; omits only `updated_at` and the household's and members' settings (docs/dev/02 §2.15).

/** Stamped into the document so a reader can refuse a file that is not one of ours. */
export const ARCHIVE_FORMAT = 'stella-archive';

/** Bumped when the document changes shape in a way an older reader cannot follow. */
export const ARCHIVE_VERSION = 1;

type Row = Record<string, unknown>;

const text = (row: Row, column: string): string | null => {
	const value = row[column];
	return typeof value === 'string' && value.length > 0 ? value : null;
};
const num = (row: Row, column: string): number | null => {
	const value = row[column];
	return typeof value === 'number' ? value : null;
};
const flag = (row: Row, column: string): boolean => row[column] === 1 || row[column] === true;
const id = (row: Row, column = 'id'): string => String(row[column] ?? '');
/** A count worth writing only when it is not the default; `present` drops the rest. */
const ordinal = (row: Row, column: string): number | null => num(row, column) || null;
/** The square of a framing, in its photo's pixels; absent on every other photo. */
function framingCrop(row: Row): { x: number; y: number; size: number } | null {
	const [x, y, size] = [num(row, 'crop_x'), num(row, 'crop_y'), num(row, 'crop_size')];
	return x === null || y === null || size === null ? null : { x, y, size };
}

/** An instant as an ISO string, because a millisecond count means nothing to a reader. */
const moment = (row: Row, column: string): string | null => {
	const value = num(row, column);
	return value === null ? null : new Date(value).toISOString();
};

/** Groups child rows under the id they point at, keeping each group in row order. */
function groupBy(rows: TableRows, column: string): Map<string, TableRows> {
	const groups = new Map<string, TableRows>();
	for (const row of rows) {
		const key = id(row, column);
		const group = groups.get(key);
		if (group) group.push(row);
		else groups.set(key, [row]);
	}
	return groups;
}

/** The ids on the far side of a link table, grouped by the near side. */
function linksBy(rows: TableRows, from: string, to: string): Map<string, string[]> {
	const links = new Map<string, string[]>();
	for (const row of rows) {
		const key = id(row, from);
		const list = links.get(key);
		if (list) list.push(id(row, to));
		else links.set(key, [id(row, to)]);
	}
	return links;
}

/** Drops the keys whose value is null, so the document reads as what is there. */
function present<T extends Record<string, unknown>>(value: T): Partial<T> {
	const out: Record<string, unknown> = {};
	for (const [key, v] of Object.entries(value)) if (v !== null) out[key] = v;
	return out as Partial<T>;
}

/** An estimate alone is written as a year with `age`, which every older version reads (docs/dev/03 §3.4). */
function birthOf(person: Row): Record<string, string | null> {
	const date = text(person, 'birth_date');
	const estimate = text(person, 'birth_year_estimate');
	if (date === null && estimate !== null) {
		return { birth_date: estimate, birth_date_precision: 'age' };
	}
	return {
		birth_date: date,
		birth_date_precision: text(person, 'birth_date_precision'),
		birth_year_estimate: estimate
	};
}

export interface ArchiveDocument {
	format: typeof ARCHIVE_FORMAT;
	version: number;
	exported_at: string;
	household: string;
	counts: Record<string, number>;
	/** The household's accounts. Never their credentials. */
	members: Record<string, unknown>[];
	relationship_types: Record<string, unknown>[];
	tags: Record<string, unknown>[];
	circles: Record<string, unknown>[];
	/** Addresses several people share (docs/dev/02 §2.2), each with whoever lives there. */
	homes: Record<string, unknown>[];
	/** One idea for several people (docs/dev/02 §2.25.11); each gift of one names it. */
	gift_groups: Record<string, unknown>[];
	/** Presents bought ahead (docs/dev/02 §2.25.17); each gift taken from one names it. */
	gift_stock: Record<string, unknown>[];
	/** Who was put on or taken off the Christmas list by hand (docs/dev/02 §2.25.18). */
	occasionPeople: Record<string, unknown>[];
	people: Record<string, unknown>[];
	relationships: Record<string, unknown>[];
	activity: Record<string, unknown>[];
	/** The Immich faces ignored under *New from Immich* (docs/dev/02 §2.24.7). */
	immich_names_ignored: Record<string, unknown>[];
	/** Which card of another address book is whom, and which were skipped (docs/dev/02 §2.16). */
	address_book_cards: Record<string, unknown>[];
	/** The suggestions the household said no to (docs/dev/04 ADR-117). */
	declined_suggestions: Record<string, unknown>[];
	/** The commands already applied, so a resend is answered rather than applied again (docs/dev/03 §3.3). */
	command_receipts: Record<string, unknown>[];
}

export function buildArchiveDocument(
	snapshot: HouseholdSnapshot,
	exportedAt: number
): ArchiveDocument {
	const t = (name: string): TableRows => snapshot.tables[name] ?? [];

	const fields = groupBy(t('contact_field'), 'contact_id');
	const dates = groupBy(t('important_date'), 'contact_id');
	const notes = groupBy(t('note'), 'contact_id');
	const entries = groupBy(t('journal_entry'), 'contact_id');
	const interactions = groupBy(t('interaction'), 'contact_id');
	const gifts = groupBy(t('gift'), 'contact_id');
	// The givers beside a gift's first, in the order they were named (§2.25.12).
	const coGivers = groupBy(
		[...t('gift_co_giver')].sort((a, b) => Number(a.position) - Number(b.position)),
		'gift_id'
	);
	const todos = groupBy(t('todo'), 'contact_id');
	const plans = groupBy(t('activity_idea'), 'contact_id');
	const galleryPhotos = groupBy(
		t('photo').filter((p) => text(p, 'journal_entry_id') === null && text(p, 'circle_id') === null),
		'contact_id'
	);
	// A circle's photos belong to the circle, not to anybody's gallery (docs/dev/02 §2.4.2).
	const circlePhotos = groupBy(
		t('photo').filter((p) => text(p, 'circle_id') !== null),
		'circle_id'
	);
	const stockPictures = new Map(t('photo').map((p) => [text(p, 'gift_stock_item_id'), p]));
	const pictureOf = (stockItemId: string) => {
		const row = stockPictures.get(stockItemId);
		return row
			? present({
					id: id(row),
					file: text(row, 'file_path'),
					mime: text(row, 'mime'),
					width: num(row, 'width'),
					height: num(row, 'height'),
					bytes: num(row, 'size_bytes')
				})
			: null;
	};
	const entryPhotos = groupBy(
		t('photo').filter((p) => text(p, 'journal_entry_id') !== null),
		'journal_entry_id'
	);
	const noteMentions = linksBy(t('note_mention'), 'note_id', 'contact_id');
	const entryMentions = linksBy(t('journal_mention'), 'journal_entry_id', 'contact_id');
	// The further people of an entry; the entry itself sits under its anchor (docs/dev/02 §2.20.3).
	const entrySubjects = linksBy(t('journal_subject'), 'journal_entry_id', 'contact_id');
	const entryImmichPhotos = linksBy(t('journal_immich_photo'), 'journal_entry_id', 'asset_id');
	const participants = linksBy(t('interaction_participant'), 'interaction_id', 'contact_id');
	const contactTags = linksBy(t('contact_tag'), 'contact_id', 'tag_id');
	const circleMembers = groupBy(t('circle_membership'), 'circle_id');
	const homeMembers = linksBy(t('home_member'), 'home_id', 'contact_id');
	// One per person at most: the table's key is the contact (docs/dev/03 §immich_link).
	const immichLinks = new Map(t('immich_link').map((row) => [id(row, 'contact_id'), row]));
	// The Immich faces a member said this person is not (docs/dev/02 §2.24.7), oldest first.
	const immichIgnores = groupBy(t('immich_ignore'), 'contact_id');
	const immichIgnoredOf = (person: string) => {
		const rows = immichIgnores.get(person);
		return rows
			? rows.map((row) =>
					present({
						person: text(row, 'immich_person_id'),
						ignored_by: text(row, 'ignored_by'),
						ignored_at: moment(row, 'ignored_at')
					})
				)
			: null;
	};
	const immichOf = (person: string) => {
		const link = immichLinks.get(person);
		return link
			? present({
					person: text(link, 'immich_person_id'),
					linked_by: text(link, 'linked_by'),
					linked_at: moment(link, 'linked_at')
				})
			: null;
	};

	const photo = (row: Row) =>
		present({
			id: id(row),
			file: text(row, 'file_path'),
			thumb: text(row, 'thumb_path'),
			// A group photo's 1600 px view beside its larger full picture (docs/dev/02 §2.4.2).
			view: text(row, 'view_path'),
			mime: text(row, 'mime'),
			width: num(row, 'width'),
			height: num(row, 'height'),
			bytes: num(row, 'size_bytes'),
			caption: text(row, 'caption'),
			taken_at: text(row, 'taken_at'),
			// Set on the square a photo is worn through as the avatar (docs/dev/02 §2.14).
			framing_of: text(row, 'framing_of'),
			crop: framingCrop(row),
			// The group photo a profile picture was cut from (docs/dev/02 §2.14).
			cut_from: text(row, 'cut_from'),
			// The circle role a circle's photo shows (docs/dev/02 §2.4.2).
			role: text(row, 'circle_role'),
			// When the household made it one of the person's favourites (docs/dev/02 §2.14).
			pinned_at: moment(row, 'pinned_at'),
			visibility: text(row, 'visibility'),
			author: text(row, 'created_by'),
			created_at: moment(row, 'created_at')
		});

	const people = t('contact').map((c) => {
		const person = id(c);
		return present({
			id: person,
			display_name: text(c, 'display_name'),
			first_name: text(c, 'first_name'),
			last_name: text(c, 'last_name'),
			nickname: text(c, 'nickname'),
			prefix: text(c, 'prefix'),
			suffix: text(c, 'suffix'),
			former_name: text(c, 'former_name'),
			gender: text(c, 'gender'),
			pronouns: text(c, 'pronouns'),
			job_title: text(c, 'job_title'),
			company: text(c, 'company'),
			description: text(c, 'description'),
			...birthOf(c),
			birthday_muted: flag(c, 'birthday_muted') ? true : null,
			deceased: flag(c, 'is_deceased') ? true : null,
			death_date: text(c, 'death_date'),
			how_we_met: text(c, 'how_we_met'),
			met_date: text(c, 'met_date'),
			met_place: text(c, 'met_place'),
			// The household's *no last name* (docs/dev/02 §2.2.4.2), so a restore does not ask again.
			without_last_name_at: moment(c, 'without_last_name_at'),
			avatar: text(c, 'avatar_photo_id'),
			visibility: text(c, 'visibility'),
			author: text(c, 'created_by'),
			archived_at: moment(c, 'archived_at'),
			created_at: moment(c, 'created_at'),
			tags: contactTags.get(person) ?? null,
			// Which person in the household's Immich they are; the photos stay in Immich.
			immich: immichOf(person),
			// And the Immich faces they were said not to be, so a restore does not propose them again.
			immich_ignored: immichIgnoredOf(person),
			fields: (fields.get(person) ?? []).map((f) =>
				present({
					id: id(f),
					kind: text(f, 'kind'),
					label: text(f, 'label'),
					value: text(f, 'value'),
					meta: text(f, 'meta'),
					sort_order: ordinal(f, 'sort_order')
				})
			),
			important_dates: (dates.get(person) ?? []).map((d) =>
				present({
					id: id(d),
					kind: text(d, 'kind'),
					label: text(d, 'label'),
					date: text(d, 'date'),
					recurs_yearly: flag(d, 'recurs_yearly') ? true : null,
					remind: flag(d, 'remind') ? true : null
				})
			),
			notes: (notes.get(person) ?? []).map((n) =>
				present({
					id: id(n),
					title: text(n, 'title'),
					body: text(n, 'body'),
					pinned: flag(n, 'is_pinned') ? true : null,
					visibility: text(n, 'visibility'),
					author: text(n, 'created_by'),
					created_at: moment(n, 'created_at'),
					mentions: noteMentions.get(id(n)) ?? null
				})
			),
			journal: (entries.get(person) ?? []).map((e) =>
				present({
					id: id(e),
					date: text(e, 'entry_date'),
					title: text(e, 'title'),
					body: text(e, 'body'),
					visibility: text(e, 'visibility'),
					author: text(e, 'created_by'),
					created_at: moment(e, 'created_at'),
					subjects: entrySubjects.get(id(e)) ?? null,
					mentions: entryMentions.get(id(e)) ?? null,
					photos: (entryPhotos.get(id(e)) ?? []).map(photo),
					immich_photos: entryImmichPhotos.get(id(e)) ?? null
				})
			),
			interactions: (interactions.get(person) ?? []).map((i) =>
				present({
					id: id(i),
					kind: text(i, 'kind'),
					happened_at: text(i, 'happened_at'),
					title: text(i, 'title'),
					description: text(i, 'description'),
					visibility: text(i, 'visibility'),
					author: text(i, 'created_by'),
					created_at: moment(i, 'created_at'),
					participants: participants.get(id(i)) ?? null
				})
			),
			// Ideas, and what was given to them or received from them (docs/dev/02 §2.25).
			gifts: (gifts.get(person) ?? []).map((g) =>
				present({
					id: id(g),
					state: text(g, 'state'),
					title: text(g, 'title'),
					note: text(g, 'note'),
					url: text(g, 'url'),
					given_on: text(g, 'given_on'),
					occasion: text(g, 'occasion'),
					when_kind: text(g, 'when_kind'),
					when_on: text(g, 'when_on'),
					when_age: num(g, 'when_age'),
					when_checked_on: text(g, 'when_checked_on'),
					visibility: text(g, 'visibility'),
					// Kept from the person it is for (§2.25.10).
					hidden_from_recipient: flag(g, 'hidden_from_recipient'),
					// Who gives or gave it (§2.25.12).
					giver: text(g, 'giver_contact_id'),
					giver_is_household: flag(g, 'giver_is_household'),
					giver_left_name: text(g, 'giver_left_name'),
					co_givers: coGivers.has(id(g))
						? coGivers
								.get(id(g))!
								.map((c) =>
									present({ giver: text(c, 'contact_id'), left_name: text(c, 'left_name') })
								)
						: null,
					stored_at: text(g, 'stored_at'),
					value: num(g, 'value'),
					group: text(g, 'group_id'),
					stock_item: text(g, 'stock_item_id'),
					author: text(g, 'created_by'),
					created_at: moment(g, 'created_at')
				})
			),
			// What the household still owes them, open or ticked (docs/dev/02 §2.26).
			todos: (todos.get(person) ?? []).map((td) =>
				present({
					id: id(td),
					title: text(td, 'title'),
					due_on: text(td, 'due_on'),
					done_at: moment(td, 'done_at'),
					done_on: text(td, 'done_on'),
					done_by: text(td, 'done_by'),
					visibility: text(td, 'visibility'),
					author: text(td, 'created_by'),
					created_at: moment(td, 'created_at')
				})
			),
			// What the household wants to do with them, open, booked or done (docs/dev/02 §2.27).
			plans: (plans.get(person) ?? []).map((p) =>
				present({
					id: id(p),
					title: text(p, 'title'),
					note: text(p, 'note'),
					url: text(p, 'url'),
					when_kind: text(p, 'when_kind'),
					when_on: text(p, 'when_on'),
					when_age: num(p, 'when_age'),
					booked_at: moment(p, 'booked_at'),
					booked_by: text(p, 'booked_by'),
					done_at: moment(p, 'done_at'),
					done_on: text(p, 'done_on'),
					done_by: text(p, 'done_by'),
					moment_id: text(p, 'moment_id'),
					visibility: text(p, 'visibility'),
					// Kept from the person it is with.
					hidden_from_person: flag(p, 'hidden_from_person'),
					author: text(p, 'created_by'),
					created_at: moment(p, 'created_at')
				})
			),
			photos: (galleryPhotos.get(person) ?? []).map(photo)
		});
	});

	const counts: Record<string, number> = {};
	for (const [table, rows] of Object.entries(snapshot.tables)) counts[table] = rows.length;

	return {
		format: ARCHIVE_FORMAT,
		version: ARCHIVE_VERSION,
		exported_at: new Date(exportedAt).toISOString(),
		household: snapshot.householdName,
		counts,
		people,
		members: t('user').map((u) =>
			present({
				id: id(u),
				name: text(u, 'name'),
				email: text(u, 'email'),
				role: text(u, 'role'),
				created_at: moment(u, 'created_at')
			})
		),
		relationship_types: t('relationship_type').map((r) =>
			present({
				id: id(r),
				key: text(r, 'key'),
				forward_label: text(r, 'forward_label'),
				reverse_label: text(r, 'reverse_label'),
				category: text(r, 'category'),
				symmetric: flag(r, 'symmetric') ? true : null,
				sort_order: ordinal(r, 'sort_order')
			})
		),
		tags: t('tag').map((tag) =>
			present({
				id: id(tag),
				name: text(tag, 'name'),
				color: text(tag, 'color'),
				created_at: moment(tag, 'created_at')
			})
		),
		circles: t('circle').map((c) =>
			present({
				id: id(c),
				name: text(c, 'name'),
				kind: text(c, 'kind'),
				description: text(c, 'description'),
				color: text(c, 'color'),
				parent: text(c, 'parent_circle_id'),
				start: text(c, 'start_date'),
				end: text(c, 'end_date'),
				archived_at: moment(c, 'archived_at'),
				visibility: text(c, 'visibility'),
				author: text(c, 'created_by'),
				created_at: moment(c, 'created_at'),
				members: (circleMembers.get(id(c)) ?? []).map((m) =>
					present({
						id: id(m),
						person: id(m, 'contact_id'),
						role: text(m, 'role'),
						// The columns are start_date/end_date; the reader gets the plainer words.
						since: text(m, 'start_date'),
						until: text(m, 'end_date'),
						note: text(m, 'note'),
						author: text(m, 'created_by'),
						created_at: moment(m, 'created_at')
					})
				),
				photos: (circlePhotos.get(id(c)) ?? []).map(photo)
			})
		),
		homes: t('home').map((h) =>
			present({
				id: id(h),
				label: text(h, 'label'),
				value: text(h, 'value'),
				meta: text(h, 'meta'),
				author: text(h, 'created_by'),
				created_at: moment(h, 'created_at'),
				members: homeMembers.get(id(h)) ?? []
			})
		),
		gift_groups: t('gift_group').map((g) =>
			present({
				id: id(g),
				title: text(g, 'title'),
				note: text(g, 'note'),
				url: text(g, 'url'),
				when_kind: text(g, 'when_kind'),
				when_on: text(g, 'when_on'),
				when_age: num(g, 'when_age'),
				occasion: text(g, 'occasion'),
				visibility: text(g, 'visibility'),
				hidden_from_recipients: flag(g, 'hidden_from_recipients'),
				author: text(g, 'created_by'),
				created_at: moment(g, 'created_at')
			})
		),
		gift_stock: t('gift_stock_item').map((s) =>
			present({
				id: id(s),
				title: text(s, 'title'),
				note: text(s, 'note'),
				url: text(s, 'url'),
				value: num(s, 'value'),
				count: num(s, 'count'),
				age_from: num(s, 'age_from'),
				age_to: num(s, 'age_to'),
				bought_on: text(s, 'bought_on'),
				bought_at: text(s, 'bought_at'),
				stored_at: text(s, 'stored_at'),
				ean: text(s, 'ean'),
				description: text(s, 'description'),
				photo: pictureOf(id(s)),
				visibility: text(s, 'visibility'),
				author: text(s, 'created_by'),
				created_at: moment(s, 'created_at')
			})
		),
		occasionPeople: t('gift_occasion_person').map((row) =>
			present({
				occasion: text(row, 'occasion'),
				contactId: id(row, 'contact_id'),
				onList: flag(row, 'on_list'),
				updatedAt: num(row, 'updated_at')
			})
		),
		relationships: t('relationship').map((r) =>
			present({
				id: id(r),
				from: id(r, 'from_contact_id'),
				to: id(r, 'to_contact_id'),
				type: id(r, 'type_id'),
				description: text(r, 'note'),
				since: text(r, 'since_date'),
				until: text(r, 'until_date'),
				parent_kind: text(r, 'parent_kind'),
				status: text(r, 'status'),
				author: text(r, 'created_by'),
				created_at: moment(r, 'created_at')
			})
		),
		activity: t('activity_log').map((a) =>
			present({
				id: id(a),
				action: text(a, 'action'),
				entity_type: text(a, 'entity_type'),
				entity_id: text(a, 'entity_id'),
				person: text(a, 'contact_id'),
				actor: text(a, 'actor_id'),
				summary: text(a, 'summary'),
				visibility: text(a, 'visibility'),
				created_at: moment(a, 'created_at')
			})
		),
		immich_names_ignored: t('immich_name_ignore').map((row) =>
			present({
				person: text(row, 'immich_person_id'),
				ignored_by: text(row, 'ignored_by'),
				ignored_at: moment(row, 'ignored_at')
			})
		),
		address_book_cards: t('contact_source_link').map((row) =>
			present({
				source: text(row, 'source'),
				// The card's key in its address book: its UID, or what stands in for one.
				card: text(row, 'external_uid'),
				state: text(row, 'state'),
				// Only a linked card names somebody; a skipped one names nobody.
				person: text(row, 'contact_id'),
				name: text(row, 'card_name'),
				// The card as it was answered: a different one is a changed card, asked about again.
				hash: text(row, 'card_hash'),
				answered_by: text(row, 'answered_by'),
				answered_at: moment(row, 'answered_at')
			})
		),
		declined_suggestions: t('suggestion_dismissal').map((row) =>
			present({
				id: id(row),
				relation: text(row, 'relation'),
				// The people the claim was about, by id, in the form the claim is keyed by.
				pair: text(row, 'pair_key'),
				declined_by: text(row, 'dismissed_by'),
				declined_at: moment(row, 'dismissed_at')
			})
		),
		command_receipts: t('command_receipt').map((row) =>
			present({
				id: id(row),
				member: text(row, 'member_id'),
				type: text(row, 'type'),
				status: text(row, 'status'),
				// The answer the resend gets, as the JSON it is stored as.
				result: text(row, 'result'),
				claimed_at: moment(row, 'claimed_at'),
				completed_at: moment(row, 'completed_at')
			})
		)
	};
}
