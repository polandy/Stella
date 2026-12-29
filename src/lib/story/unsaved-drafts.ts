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
	/** What was left in the form, below any set aside, which it takes in. */
	read(contactId: string, today: string): UnsavedDraft | null;
	/** Keeps `draft`, or forgets the one kept when nothing is written in it; `hadPhotos`: one brought back had lost some. */
	keep(contactId: string, draft: JournalDraft, now: { today: string; hadPhotos: boolean }): void;
	/** A save was pressed: moves `draft` to a place of its own under `id`, where no form writes; what this returns removes it. */
	startSave(
		contactId: string,
		id: string,
		draft: JournalDraft,
		now: { today: string; hadPhotos: boolean }
	): () => void;
	/** The name under which `startSave` keeps the draft of a save. */
	saveName(contactId: string, id: string): string;
	/** The names of a journal's saves that are running or were cut off, oldest first. */
	saves(contactId: string): string[];
	/** The draft of a save that was cut off, removed from the device; null once the save took it. */
	takeSave(name: string, today: string): UnsavedDraft | null;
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

/** The unsaved moments of `memberId` in `storage`, blind to every other member's. */
export function unsavedDrafts(storage: DraftStorage, memberId: string): UnsavedDrafts {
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
	const saveName = (contactId: string, id: string) => `${mine}saving.${contactId}.${id}`;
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

	const take = (key: string, today: string): UnsavedDraft | null => {
		const held = readAt(key, today);
		if (held) remove(key);
		return held;
	};

	return {
		read(contactId, today) {
			const left = readAt(mine + contactId, today);
			const held = readAt(aside + contactId, today);
			if (!held) return left;
			const both = above(held, left);
			if (writeAt(mine + contactId, both.draft, { today, hadPhotos: both.hadPhotos }))
				remove(aside + contactId);
			return both;
		},
		keep(contactId, draft, now) {
			if (!isWritten(draft)) return remove(mine + contactId);
			writeAt(mine + contactId, draft, now);
		},
		startSave(contactId, id, draft, now) {
			remove(mine + contactId);
			writeAt(saveName(contactId, id), draft, now);
			return () => remove(saveName(contactId, id));
		},
		saveName,
		saves: (contactId) =>
			guarded(
				() =>
					storage
						.keys()
						.filter((key) => key.startsWith(saveName(contactId, '')))
						.sort(),
				[]
			),
		takeSave: take,
		setAside(contactId, draft, now) {
			const held = readAt(aside + contactId, now.today);
			const both = above({ draft, hadPhotos: now.hadPhotos }, held);
			writeAt(aside + contactId, both.draft, { today: now.today, hadPhotos: both.hadPhotos });
		},
		takeSetAside: (contactId, today) => take(aside + contactId, today),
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
