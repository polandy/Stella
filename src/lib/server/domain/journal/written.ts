import { createHash } from 'node:crypto';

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
	title: string | null;
	body: string;
	photos: readonly PhotoShape[];
	immichAssetIds: readonly string[];
}

export const bodyDigest = (body: string): string => createHash('sha256').update(body).digest('hex');

/** No title, the same text, and no photo beyond the save's own. */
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
		bodyDigest(held.body) === written.digest &&
		ownPhotos &&
		held.immichAssetIds.every((id) => written.immichAssetIds.includes(id))
	);
}
