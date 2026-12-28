import * as v from 'valibot';
import { broughtBack, EMPTY_DRAFT, type JournalDraft } from './journal-draft';

// The moment typed on a journal page and not saved yet, per member and journal on this device (docs/dev/02 §2.20). Beside the outbox, not in it: what the outbox holds is sent.

/** The part of `localStorage` the drafts need; written before the key press is over, so a reload cannot overtake it. */
export interface DraftStorage extends Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
	keys(): string[];
}

/** What a journal page brings back. */
export interface UnsavedDraft {
	/** Without photos: those are not kept. */
	draft: JournalDraft;
	/** Photos were picked for it, which the form says. */
	hadPhotos: boolean;
}

/** One member's unsaved moments, by the person whose journal each is for. */
export interface UnsavedDrafts {
	/** What was left in the form, below any set aside and any save a reload cut off, which it takes in. */
	read(contactId: string, today: string): UnsavedDraft | null;
	/** Keeps `draft`, or forgets the one kept when nothing is written in it; `hadPhotos`: one brought back had lost some. */
	keep(contactId: string, draft: JournalDraft, now: { today: string; hadPhotos: boolean }): void;
	/** A save was pressed: moves `draft` to a place of its own under `id`, where no form on this page finds it; what this returns removes it. */
	startSave(
		contactId: string,
		id: string,
		draft: JournalDraft,
		now: { today: string; hadPhotos: boolean }
	): () => void;
	/** Holds `draft` where the form's own writes cannot reach it, above any already there. */
	setAside(
		contactId: string,
		draft: JournalDraft,
		now: { today: string; hadPhotos: boolean }
	): void;
	/** What was set aside, removed from the device: the form that takes it keeps it from here on. */
	takeSetAside(contactId: string, today: string): UnsavedDraft | null;
	/** Every draft of this member (sign-out). */
	forgetAll(): void;
}

const StoredDraft = v.object({
	title: v.string(),
	/** With picked people as id tokens, so no name is kept. */
	body: v.string(),
	day: v.pipe(v.string(), v.isoDate()),
	visibility: v.picklist(['shared', 'private']),
	hadPhotos: v.boolean()
});

const isWritten = (draft: JournalDraft) => draft.title.trim() !== '' || draft.body.trim() !== '';

const above = (upper: UnsavedDraft, lower: UnsavedDraft | null): UnsavedDraft => ({
	draft: broughtBack(upper.draft, lower?.draft ?? EMPTY_DRAFT),
	hadPhotos: upper.hadPhotos || (lower?.hadPhotos ?? false)
});

/** The saves this page is working on, by storage key; a reload ends them and so empties it. */
const UNDER_WAY = new Set<string>();

/** The unsaved moments of `memberId` in `storage`, blind to every other member's. */
export function unsavedDrafts(
	storage: DraftStorage,
	memberId: string,
	underWay: Set<string> = UNDER_WAY
): UnsavedDrafts {
	const mine = `stella.draft.${memberId}.`;
	const guarded = <T>(work: () => T, otherwise: T): T => {
		try {
			return work();
		} catch {
			// Blocked, full or unreadable storage: the form works, its text is only not kept.
			return otherwise;
		}
	};
	// Ids hold no dot, so this never names another journal's draft.
	const aside = mine + 'aside.';
	const savesOf = (contactId: string) => `${mine}saving.${contactId}.`;
	const remove = (key: string) => guarded(() => storage.removeItem(key), undefined);
	const readAt = (key: string, today: string): UnsavedDraft | null =>
		guarded(() => {
			const stored = v.safeParse(StoredDraft, JSON.parse(storage.getItem(key) ?? 'null'));
			if (!stored.success) return null;
			const { hadPhotos, day, ...written } = stored.output;
			return {
				draft: { ...EMPTY_DRAFT, ...written, day: day < today ? day : null },
				hadPhotos
			};
		}, null);
	/** False when the device would not take it. */
	const writeAt = (
		key: string,
		draft: JournalDraft,
		{ today, hadPhotos }: { today: string; hadPhotos: boolean }
	): boolean => {
		const stored: v.InferOutput<typeof StoredDraft> = {
			title: draft.title,
			body: draft.body,
			day: draft.day ?? today,
			visibility: draft.visibility,
			hadPhotos: hadPhotos || draft.files.length > 0 || draft.linking.length > 0
		};
		return guarded(() => {
			storage.setItem(key, JSON.stringify(stored));
			return true;
		}, false);
	};

	/** The saves of a journal that a reload cut off. */
	const cutOff = (contactId: string): string[] =>
		guarded(
			() =>
				storage
					.keys()
					.filter((key) => key.startsWith(savesOf(contactId)) && !underWay.has(key))
					.sort(),
			[]
		);

	return {
		read(contactId, today) {
			const left = readAt(mine + contactId, today);
			const waiting = [...cutOff(contactId), aside + contactId];
			const all = waiting.reduce<UnsavedDraft | null>((lower, key) => {
				const held = readAt(key, today);
				return held ? above(held, lower) : lower;
			}, left);
			if (!all || all === left) return left;
			if (writeAt(mine + contactId, all.draft, { today, hadPhotos: all.hadPhotos }))
				waiting.forEach(remove);
			return all;
		},
		keep(contactId, draft, now) {
			if (!isWritten(draft)) return remove(mine + contactId);
			writeAt(mine + contactId, draft, now);
		},
		startSave(contactId, id, draft, now) {
			const key = savesOf(contactId) + id;
			underWay.add(key);
			remove(mine + contactId);
			writeAt(key, draft, now);
			return () => {
				remove(key);
				underWay.delete(key);
			};
		},
		setAside(contactId, draft, now) {
			const held = readAt(aside + contactId, now.today);
			const both = above({ draft, hadPhotos: now.hadPhotos }, held);
			writeAt(aside + contactId, both.draft, { today: now.today, hadPhotos: both.hadPhotos });
		},
		takeSetAside(contactId, today) {
			const held = readAt(aside + contactId, today);
			if (held) remove(aside + contactId);
			return held;
		},
		forgetAll() {
			guarded(() => {
				for (const key of storage.keys()) if (key.startsWith(mine)) storage.removeItem(key);
			}, undefined);
		}
	};
}

/** Reached only when asked: touching it can throw where site data is blocked, which must land inside the guards above. */
export const deviceDrafts: DraftStorage = {
	getItem: (key) => localStorage.getItem(key), // untested: the browser's own storage
	setItem: (key, value) => localStorage.setItem(key, value), // untested: as above
	removeItem: (key) => localStorage.removeItem(key), // untested: as above
	keys: () => Object.keys(localStorage) // untested: as above
};
