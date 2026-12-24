import { createHash } from 'node:crypto';
import { subjectKeyOf } from './subjects';

// What one save put into a journal entry, so its undo takes nothing else (docs/dev/02 §2.28.1).

export interface PhotoShape {
	sizeBytes: number | null;
	width: number | null;
	height: number | null;
}

/** What one save put into an entry; a digest, so no text is kept beside the entry. */
export interface Written {
	digest: string;
	photos: readonly PhotoShape[];
	immichAssetIds: readonly string[];
}

export interface HeldEntry {
	subjectKey: string;
	title: string | null;
	body: string;
	photos: readonly PhotoShape[];
	immichAssetIds: readonly string[];
}

/** The text and whom it is about; the day cannot be edited, so it is not part of it. */
export const entryDigest = (body: string, subjectIds: readonly string[]): string =>
	digestOf(body, subjectKeyOf(subjectIds));

const digestOf = (body: string, subjectKey: string): string =>
	createHash('sha256')
		.update(JSON.stringify([subjectKey, body]))
		.digest('hex');

/** No title, the same text and people, and no photo beyond the save's own. */
export function holdsOnly(held: HeldEntry, written: Written): boolean {
	const same = (a: PhotoShape, b: PhotoShape) =>
		a.sizeBytes === b.sizeBytes && a.width === b.width && a.height === b.height;
	const unmatched = [...written.photos];
	const ownPhotos = held.photos.every((photo) => {
		const at = unmatched.findIndex((one) => same(one, photo));
		return at >= 0 && unmatched.splice(at, 1).length === 1;
	});
	return (
		held.title === null &&
		digestOf(held.body, held.subjectKey) === written.digest &&
		ownPhotos &&
		held.immichAssetIds.every((id) => written.immichAssetIds.includes(id))
	);
}
