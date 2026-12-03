import type { Viewer } from '#lib/server/access/visibility.js';
import { listMentionedIn } from '#lib/server/domain/mentions/mentioned-in.js';
import type { AppServices } from '#lib/server/services/app-services.js';
import { mentionedInView, type PersonViewContext } from '../person-view';

/** `failed` is the read's own error, so the card can say so instead of vanishing. */
export type MentionedInResult =
	{ status: 'read'; references: ReturnType<typeof mentionedInView>[] } | { status: 'failed' };

/** Where others name them (docs/dev/02 §2.20.1): a promise the page does not wait for, the card fills in after it. */
export function mentionsSection(
	{ notes }: Pick<AppServices, 'notes'>,
	viewer: Viewer,
	contactId: string,
	ctx: PersonViewContext
) {
	return {
		mentionedIn: listMentionedIn(notes.mentionedInDeps, viewer, contactId).then(
			(references): MentionedInResult => ({
				status: 'read',
				references: references.map((reference) => mentionedInView(reference, ctx))
			}),
			(error): MentionedInResult => {
				console.error('Reading "Mentioned in" failed.', error);
				return { status: 'failed' };
			}
		)
	};
}
