import { addableFieldKinds } from '#lib/people/contact-fields.js';
import { shownNameIsChosen } from '#lib/people/display-name.js';
import { IMPORTANT_DATE_KINDS } from '#lib/dates/kinds.js';
import { INTERACTION_KINDS } from '#lib/server/domain/interactions/interactions.js';
import { TAG_COLORS } from '#lib/design/tag-colors.js';
import type { Translate } from '#lib/i18n/translate.js';
import { birthdayOf, fieldView } from '../person-view';
import { lastNameChips } from '../read-person-page';
import type { SectionInput } from './input';

/** The identity card: who they are and what its forms offer. Always loaded with the page. */
export function headSection({ read, contact, viewer, user }: SectionInput, t: Translate) {
	return {
		contact,
		// A shown name a member chose does not follow its parts; the name editor says so (§2.2).
		shownNameChosen: shownNameIsChosen(contact),
		// Last names (docs/dev/02 §2.2.4.5, §2.2.4.6): this person's proposal and whom a given name is offered on to.
		lastNameHelp: {
			chips: lastNameChips(read.surnameHelp.proposal, t),
			passOn: read.surnameHelp.passOn,
			family: read.surnameHelp.family
		},
		...birthdayOf(contact, read.dates),
		dates: read.dates,
		fields: read.fields.map(fieldView),
		// The addresses they share with others, and whom with (docs/dev/02 §2.2).
		homes: read.homes,
		tags: read.tags,
		circles: read.contactCircles,
		// Roles already used per circle, so joining one offers what that circle calls its people.
		circleRolesByName: read.circleRolesByName,
		interactionKinds: INTERACTION_KINDS,
		dateKinds: IMPORTANT_DATE_KINDS,
		// A second school stage would replace the first unseen, so the one there is edited instead (§2.3).
		fieldKinds: addableFieldKinds(read.fields),
		tagColors: TAG_COLORS,
		// The gallery offers caption/remove only on your own photos; deleting a person is admin-only, archiving everyone's (docs/dev/02 §2.2).
		viewerId: viewer.id,
		isAdmin: user.role === 'admin'
	};
}
