import { photoCommandFor, type CommandAnswer, type PhotoCommandType } from '../commands/commands';
import type { KeptPhoto, OutboxItem } from './outbox';
import { failedAt, uncounted } from './outbox-failures';

// Photos are sent one at a time once Stella has their item (docs/dev/02 §2.18.1).

/** The photos a kept item carries: the device's and the Immich ones its text refers to (ADR-132). */
export function keptPhotoCount(
	item: Pick<OutboxItem, 'command' | 'delivered'> & { photos: readonly unknown[] }
): number {
	const { payload } = item.command;
	const referred =
		!item.delivered && 'immichTokens' in payload ? (payload.immichTokens?.length ?? 0) : 0;
	return item.photos.length + referred;
}

/** The same for one photo, which is megabytes rather than a few lines of text. */
export const PHOTO_PATIENCE_MS = 60_000;

/** A 413 comes from the proxy's request cap (`BODY_SIZE_LIMIT`, docs/dev/07) and fails every try, so it is refused `tooLarge`; anything else not Stella's waits (null). */
export function photoAnswer(
	id: string,
	httpStatus: number,
	answer: CommandAnswer | null,
	tooLarge: string
): CommandAnswer | null {
	if (httpStatus === 413) return { id, status: 'refused', reason: tooLarge };
	return answer;
}

/** One photo on its way, sent as `type` and naming the command it follows. */
export interface PhotoUpload {
	parentId: string;
	type: PhotoCommandType;
	photo: KeptPhoto;
}

/** The next photo of `memberId`'s from an item Stella already has, marking it *sending*; null when none. */
export function takePhoto(
	items: readonly OutboxItem[],
	memberId: string
): { items: OutboxItem[]; upload: PhotoUpload } | null {
	const item = items.find(
		(i) => i.memberId === memberId && i.delivered && i.state === 'pending' && i.photos.length > 0
	);
	const type = item && photoCommandFor(item.command.type);
	if (!item || !type) return null;
	return {
		items: items.map((i) => (i === item ? { ...i, state: 'sending' } : i)),
		upload: { parentId: item.command.id, type, photo: item.photos[0] }
	};
}

/** Apply a photo upload's answer (null: none came): *applied* drops it and the item with its last, *refused* keeps the reason, *failed* is counted until stuck, else it waits. */
export function settlePhoto(
	items: readonly OutboxItem[],
	parentId: string,
	photoId: string,
	answer: CommandAnswer | null,
	now: number
): OutboxItem[] {
	const next: OutboxItem[] = [];
	for (const item of items) {
		if (item.command.id !== parentId || item.state !== 'sending') {
			next.push(item);
			continue;
		}
		if (answer?.status === 'applied') {
			const photos = item.photos.filter((p) => p.id !== photoId);
			if (photos.length > 0) next.push({ ...uncounted(item), photos, state: 'pending' });
			continue;
		}
		if (answer?.status === 'refused')
			next.push({ ...item, state: 'refused', reason: answer.reason });
		else if (answer?.status === 'failed') next.push(failedAt(item, now));
		else next.push({ ...item, state: 'pending' });
	}
	return next;
}
