import type { EntryImmichPhoto } from '../../../immich/library';
import { LIBRARY_PICK_LIMIT } from '../../../immich/library-pick';
import { immichMediaUrl } from '../../../immich/media-url';
import type { Viewer } from '../../access/visibility';
import type { ImmichMediaSigner } from './signed-media';

// References to Immich assets, never copies (ADR-132): a signed token proves Stella listed the photo, and taking one off never reaches Immich.

/** One reference on an entry. */
export interface EntryImmichPhotoRef {
	journalEntryId: string;
	assetId: string;
}

/** The author's own entries' references, as editing them needs. */
export interface OwnEntryImmichPhotos {
	/** Refer to the assets from the entry when `authorId` wrote it; false when it is not theirs. */
	linkOwn(authorId: string, entryId: string, assetIds: readonly string[]): Promise<boolean>;
	/** Drop the reference when `authorId` wrote the entry; false when there was none. */
	unlinkOwn(authorId: string, entryId: string, assetId: string): Promise<boolean>;
}

/** The references a reader may see. */
export interface EntryImmichPhotoReads {
	/** The references on `entryIds` about the person (anyone when null), visible to the viewer, oldest first. */
	listOfEntries(
		viewer: Viewer,
		contactId: string | null,
		entryIds: readonly string[]
	): Promise<EntryImmichPhotoRef[]>;
}

/** Reading an entry's references, signed for the reader; `signer` is null without Immich. */
export interface EntryImmichPhotoReadDeps {
	reads: EntryImmichPhotoReads;
	signer: ImmichMediaSigner | null;
}

export interface EntryImmichPhotoDeps {
	entries: OwnEntryImmichPhotos;
	signer: ImmichMediaSigner;
}

export type LinkOutcome = 'linked' | 'notConfigured' | 'invalid' | 'gone';

/** Every token must be one Stella signed for the household and still valid; `deps` is null without Immich. */
export async function linkImmichPhotosToOwnEntry(
	deps: EntryImmichPhotoDeps | null,
	viewer: Viewer,
	input: { entryId: string; tokens: readonly string[] }
): Promise<LinkOutcome> {
	if (!deps) return 'notConfigured';
	if (input.tokens.length === 0 || input.tokens.length > LIBRARY_PICK_LIMIT) return 'invalid';
	const assetIds: string[] = [];
	for (const token of input.tokens) {
		const verified = await deps.signer.verify(token);
		if (!verified.ok) return 'invalid';
		const { media } = verified;
		if (media.kind !== 'library' || media.householdId !== viewer.householdId) return 'invalid';
		assetIds.push(media.assetId);
	}
	return (await deps.entries.linkOwn(viewer.id, input.entryId, assetIds)) ? 'linked' : 'gone';
}

/** Each token must be a `library` token for the household; an expired one counts, as the outbox may send a day later (ADR-132). */
export async function sentImmichAssets(
	signer: ImmichMediaSigner | null,
	viewer: Viewer,
	tokens: readonly string[]
): Promise<string[] | 'notConfigured' | 'invalid'> {
	if (!signer) return 'notConfigured';
	const assetIds: string[] = [];
	for (const token of tokens) {
		const verified = await signer.verify(token);
		if (!verified.ok && verified.reason === 'invalid') return 'invalid';
		const { media } = verified;
		if (media.kind !== 'library' || media.householdId !== viewer.householdId) return 'invalid';
		assetIds.push(media.assetId);
	}
	return assetIds;
}

/** Take a reference off the author's own entry. Immich is not asked: the photo stays there. */
export function unlinkImmichPhotoFromOwnEntry(
	deps: Pick<EntryImmichPhotoDeps, 'entries'>,
	authorId: string,
	input: { entryId: string; assetId: string }
): Promise<boolean> {
	return deps.entries.unlinkOwn(authorId, input.entryId, input.assetId);
}

/** The references by entry, signed for the household; without Immich they stay unsigned. */
export async function signEntryImmichPhotos(
	signer: ImmichMediaSigner | null,
	viewer: Viewer,
	refs: readonly EntryImmichPhotoRef[]
): Promise<Map<string, EntryImmichPhoto[]>> {
	const byEntry = new Map<string, EntryImmichPhoto[]>();
	for (const ref of refs) {
		const photo = await signedPhoto(signer, viewer, ref.assetId);
		byEntry.set(ref.journalEntryId, [...(byEntry.get(ref.journalEntryId) ?? []), photo]);
	}
	return byEntry;
}

async function signedPhoto(
	signer: ImmichMediaSigner | null,
	viewer: Viewer,
	assetId: string
): Promise<EntryImmichPhoto> {
	if (!signer) return { assetId, thumbnailUrl: null, previewUrl: null };
	const photo = { kind: 'library', householdId: viewer.householdId, assetId } as const;
	const [thumbnail, preview] = await Promise.all([
		signer.sign({ ...photo, size: 'thumbnail' }),
		signer.sign({ ...photo, size: 'preview' })
	]);
	return {
		assetId,
		thumbnailUrl: immichMediaUrl(thumbnail),
		previewUrl: immichMediaUrl(preview)
	};
}

/** The person's entries among `entryIds` (anyone's when null) with their visible Immich photos, signed. */
export async function immichPhotosOfEntries(
	deps: EntryImmichPhotoReadDeps,
	viewer: Viewer,
	contactId: string | null,
	entryIds: readonly string[]
): Promise<Map<string, EntryImmichPhoto[]>> {
	if (entryIds.length === 0) return new Map();
	const refs = await deps.reads.listOfEntries(viewer, contactId, entryIds);
	return signEntryImmichPhotos(deps.signer, viewer, refs);
}
