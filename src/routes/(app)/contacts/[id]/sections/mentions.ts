import type { Viewer } from '#lib/server/access/visibility.js';
import { listMentionedIn } from '#lib/server/domain/mentions/mentioned-in.js';
import type { AppServices } from '#lib/server/services/app-services.js';
import { mentionedInView, type PersonViewContext } from '../person-view';

/** Where others name them (docs/dev/02 §2.20.1): a promise the page does not wait for, the card fills in after it. */
export function mentionsSection(
	{ notes }: Pick<AppServices, 'notes'>,
	viewer: Viewer,
	contactId: string,
	ctx: PersonViewContext
) {
	return {
		mentionedIn: listMentionedIn(notes.mentionedInDeps, viewer, contactId).then((references) =>
			references.map((reference) => mentionedInView(reference, ctx))
		)
	};
}
