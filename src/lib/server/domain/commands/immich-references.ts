import { phrase, type Phrase } from '../../../i18n/phrase';
import { TranslatableError } from '../../../i18n/translatable';
import type { Viewer } from '../../access/visibility';
import { afterCommit, PartiallyAppliedError } from './partially-applied';
import { sentImmichAssets, type EntryImmichPhotoDeps } from '../immich/entry-immich-photos';

// The picker's signed tokens are read before the entry is written, so a refusal writes nothing; the entry it lands in, new or joined, refers to the photos, nothing copied and Immich not asked (docs/dev/02 §2.20, docs/dev/04 ADR-132).

/** A pick the entry cannot refer to: Immich left the instance, or a token is not this household's. */
export class ImmichReferenceError extends TranslatableError {
	constructor(reason: Phrase) {
		super(reason, 'ImmichReferenceError');
	}
}

/** Runs `write`, then refers to the photos `tokens` name from the entry it wrote; `deps` is null without Immich, and a pick sent after it was removed is refused with its text. */
export async function writeReferringToImmich<R extends { entryId: string }>(
	deps: EntryImmichPhotoDeps | null,
	viewer: Viewer,
	tokens: readonly string[] | undefined,
	write: () => Promise<R>
): Promise<R> {
	if (!tokens?.length) return write();
	const assetIds = await sentImmichAssets(deps?.signer ?? null, viewer, tokens);
	if (assetIds === 'notConfigured' || !deps) {
		throw new ImmichReferenceError(phrase('errors.photo.immichNotConnected'));
	}
	if (assetIds === 'invalid') throw new ImmichReferenceError(phrase('errors.photo.fromImmichGone'));
	const written = await write();
	const linked = await afterCommit(() =>
		deps.entries.linkOwn(viewer.id, written.entryId, assetIds)
	);
	if (!linked) {
		throw new PartiallyAppliedError(
			new Error(`entry ${written.entryId} was just written, yet is not the author's`)
		);
	}
	return written;
}
