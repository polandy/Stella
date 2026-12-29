// The picture slot of the stock form, and what saving does with it (docs/dev/02 §2.25.17); pure.

import { decodeDataUrl } from '../media/data-url';
import type { KeptPhoto } from '../pwa/outbox';
import { NO_PICTURE, shownPicture, type PictureState } from './code-form';

/** A picture picked in the form; `parentId` is the `stock.pictureFor` it follows on an existing item. */
export interface PickedPicture {
	photo: KeptPhoto;
	parentId: string;
}

export type PictureChange =
	{ kind: 'none' } | ({ kind: 'set' } & PickedPicture) | { kind: 'remove' };

/** The slot of an item that has the picture `id`, or none; also the slot after a pick. */
export const pictureSlot = (id: string | null): PictureState => ({
	...NO_PICTURE,
	own: id !== null
});

/** The photos that follow a new item's add. */
export function keptPictures(slot: PictureState, picked: PickedPicture | null): KeptPhoto[] {
	return slot.own && picked ? [picked.photo] : [];
}

/** The suggestion on show, processed like a picked file; one that cannot be read never stops the save. */
export async function suggestedPictures(
	slot: PictureState,
	id: string,
	render: (file: Blob) => Promise<Omit<KeptPhoto, 'id'>>,
	report = (error: unknown) => console.error('Could not keep the suggested picture:', error)
): Promise<KeptPhoto[]> {
	if (shownPicture(slot) !== 'suggestion') return [];
	try {
		const { bytes, mime } = decodeDataUrl(slot.suggestion!);
		return [{ id, ...(await render(new Blob([bytes], { type: mime }))) }];
	} catch (error) {
		report(error);
		return [];
	}
}

/** What saving an existing item sends about its picture. */
export function pictureChange(
	slot: PictureState,
	picked: PickedPicture | null,
	storedId: string | null
): PictureChange {
	if (slot.own) return picked ? { kind: 'set', ...picked } : { kind: 'none' };
	return storedId === null ? { kind: 'none' } : { kind: 'remove' };
}

/** Of several picks in one form only the latest still lands, and none after it closed. */
export function pickTurns() {
	let latest = 0;
	let closed = false;
	return {
		/** Starts a pick: whether it may still land, or null when the form is closed. */
		next(): (() => boolean) | null {
			if (closed) return null;
			const mine = ++latest;
			return () => !closed && mine === latest;
		},
		close(): void {
			closed = true;
		}
	};
}
