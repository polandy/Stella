import { readTogetherOffers } from '#lib/server/domain/immich/glimpse.js';
import { readImmichLink, readLinkedPerson } from '#lib/server/domain/immich/links.js';
import { togetherCandidates } from '#lib/immich/together.js';
import type { AppServices } from '#lib/server/services/app-services.js';
import { galleryPhotoView } from '../person-view';
import type { SectionInput } from './input';

/** The person's photos (docs/dev/02 §2.14) and which Immich person they are (§2.24.2). */
export async function photosSection(
	{ read, viewer, user, remover, person, contact }: SectionInput,
	{ immich }: Pick<AppServices, 'immich'>
) {
	const immichLinkDeps = immich?.immichLinkDeps;
	const immichLink = immichLinkDeps
		? await readImmichLink(immichLinkDeps, viewer, contact.id)
		: null;
	// Whom photos together are offered with: the viewer's own person and the closest ties, when linked too.
	const immichTogether =
		immichLinkDeps && immichLink
			? await readTogetherOffers(
					immichLinkDeps,
					viewer,
					contact.id,
					togetherCandidates({
						pageContactId: contact.id,
						selfContactId: user.selfContactId,
						ties: read.family.ties
					})
				)
			: [];
	return {
		// Favourites first, already visibility-scoped.
		gallery: read.gallery.map((photo) => galleryPhotoView(photo, remover, person)),
		// Null without Immich; the rest is a promise so a slow or absent Immich never holds the page up (docs/dev/02 §2.24.3, §2.24.8).
		immich: immich ? { linked: immichLink !== null, togetherWith: immichTogether } : null,
		immichPerson: immich && immichLink ? readLinkedPerson(immich, immichLink.immichPersonId) : null,
		// Every group photo they were cut from, now and before (docs/dev/02 §2.14).
		groupPhotos: read.groupPhotos,
		// Their circles' photos a profile picture can be cut from; none means choosing looks as before.
		groupPhotosToCut: read.groupPhotosToCut
	};
}
