import type { Locale } from '../../../i18n/locales';
import type { IncomingCard, StellaPerson } from '../../../import-match/card';
import type { Conflict } from '../../../import-match/merge-plan';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import { activityRecord } from '../activity/activity';
import type { ContactReviewWriter } from '../import/contact-review';
import type { ImportWording } from '../import/monica/plan';
import { completionOf, isCompleting } from '../import/review-cards';
import type { AvatarUpload } from '../media/avatars';
import { cardPicture, markPicture, storablePicture } from './card-photo';
import { NOBODY_NEW } from './card-read';
import { asStellaPerson } from './linked-person';
import type { NextcloudStore, StoredConflict } from './store';
import type { SyncConflict, SyncConflictKind } from './sync-plan';

// Either answer writes the person out at the next sync: Stella's side onto the card, or nothing at all when the card's was taken (docs/dev/02 §2.16.3).

export interface ConflictAnswerDeps {
	store: NextcloudStore;
	writer: ContactReviewWriter;
	setAvatar(uploader: Viewer, contactId: string, upload: AvatarUpload): Promise<string>;
	clock: Clock;
	ids: IdGenerator;
}

export interface ConflictAnswer {
	viewer: Viewer;
	contactId: string;
	kind: SyncConflictKind;
	take: 'stella' | 'card';
	wording: Pick<ImportWording, 'fieldLabel'>;
	locale: Locale;
}

/** The conflicts waiting about people `viewer` may browse, oldest first. */
export const waitingConflicts = (
	deps: Pick<ConflictAnswerDeps, 'store'>,
	viewer: Viewer
): Promise<StoredConflict[]> => deps.store.conflicts(viewer);

/** A waiting conflict as its page shows it; a picture conflict with both pictures. */
export interface ConflictToShow {
	contactId: string;
	displayName: string;
	conflict: SyncConflict;
	/** Stella's picture of them, for a picture conflict. */
	stellaPhotoId: string | null;
	/** The card's picture as a data URL, for a picture conflict: it is only on the card. */
	cardPicture: string | null;
}

/** The conflicts waiting about people `viewer` may browse, ready to be shown, oldest first. */
export async function conflictsToShow(
	deps: Pick<ConflictAnswerDeps, 'store'>,
	viewer: Viewer
): Promise<ConflictToShow[]> {
	const shown: ConflictToShow[] = [];
	for (const { contactId, displayName, conflict } of await deps.store.conflicts(viewer)) {
		const row = { contactId, displayName, conflict, stellaPhotoId: null, cardPicture: null };
		const linked =
			conflict.kind === 'photo' ? await deps.store.linkedCard(viewer, contactId) : null;
		if (!linked) {
			shown.push(row);
			continue;
		}
		const picture = cardPicture(linked.card.vcard);
		const person = (await deps.store.linkedPeople(viewer, linked.source)).get(linked.card.uid);
		shown.push({
			...row,
			stellaPhotoId: person?.avatar?.photoId ?? null,
			cardPicture: picture ? `data:${picture.mime};base64,${picture.base64}` : null
		});
	}
	return shown;
}

/** A card saying what the person holds but for the conflict's fact, which it says the card's way. */
function cardSaying(person: StellaPerson, conflict: Conflict): IncomingCard {
	const card: IncomingCard = {
		key: person.id,
		hash: '',
		firstName: person.firstName,
		lastName: person.lastName,
		displayName: person.displayName,
		nickname: null,
		company: null,
		jobTitle: null,
		birthday: person.birthday,
		emails: [],
		phones: [],
		addresses: [],
		urls: [],
		tags: [],
		photo: null
	};
	return conflict.kind === 'birthday'
		? { ...card, birthday: conflict.card }
		: { ...card, [conflict.kind]: conflict.card };
}

/** How an answer went: `gone` when no longer waiting or its person is out of reach, `unstorable` when the card's picture cannot be kept, so it still waits. */
export type ConflictAnswerOutcome = 'answered' | 'gone' | 'unstorable';

/** Answer one waiting conflict. */
export async function answerConflict(
	deps: ConflictAnswerDeps,
	answer: ConflictAnswer
): Promise<ConflictAnswerOutcome> {
	const { viewer, contactId, kind } = answer;
	const waiting = (await deps.store.conflicts(viewer)).find(
		(c) => c.contactId === contactId && c.conflict.kind === kind
	);
	const linked = waiting ? await deps.store.linkedCard(viewer, contactId) : null;
	if (!waiting || !linked) return 'gone';

	if (answer.take === 'stella' && kind === 'photo') {
		// Chosen over whatever the card shows now, also a picture Stella cannot store.
		await deps.store.saveCard(viewer.householdId, linked.source, {
			...linked.card,
			vcard: markPicture(linked.card.vcard)
		});
	}

	if (answer.take === 'card') {
		const { conflict } = waiting;
		if (conflict.kind === 'photo') {
			const picture = cardPicture(linked.card.vcard);
			const storable = picture ? storablePicture(picture) : null;
			if (picture && !storable) return 'unstorable';
			if (storable) {
				const { bytes, width, height } = storable;
				await deps.setAvatar(viewer, contactId, { image: bytes, thumb: bytes, width, height });
			}
		} else {
			const person = (await deps.store.linkedPeople(viewer, linked.source)).get(linked.card.uid);
			if (!person) return 'gone';
			const now = deps.clock.now();
			const stella = asStellaPerson(person);
			const completion = completionOf(cardSaying(stella, conflict), stella, [conflict.kind], {
				ids: deps.ids,
				now,
				wording: answer.wording,
				locale: answer.locale
			});
			if (isCompleting(completion)) {
				const audit = activityRecord(
					deps,
					viewer,
					{
						kind: 'contacts.reviewed',
						people: 0,
						completed: 1,
						source: linked.source,
						visibility: 'shared',
						locale: answer.locale
					},
					now
				);
				await deps.writer.applyReview(
					viewer,
					{ newPeople: NOBODY_NEW, completions: [completion], links: [], at: now },
					audit
				);
			}
		}
	}

	await deps.store.removeConflict(viewer, contactId, kind);
	// Out of step on purpose: the next sync writes the person as they now are.
	await deps.store.setStellaHash(viewer.householdId, linked.source, linked.card.href, null);
	return 'answered';
}
