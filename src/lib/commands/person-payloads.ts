import * as v from 'valibot';
import { CONTACT_FIELD_KINDS } from '../people/contact-fields';
import { IMPORTANT_DATE_KINDS } from '../dates/kinds';
import { RecordCountsSchema } from './record-counts';
import { GENDERS } from '../people/gender';
import { CURRENT_RELATIONSHIP_STATUS, RELATIONSHIP_STATUSES } from '../relationships/status';
import { TAG_COLORS } from '../design/tag-colors';
import { ISO_DAY, nonEmpty, optionalText, requiredText, visibility } from './payload-fields';

/** A tag put on a person by name; a name the household has not used yet makes a new tag. */
export const TagAssignSchema = v.object({
	contactId: nonEmpty,
	name: requiredText,
	color: v.optional(v.nullable(v.picklist(TAG_COLORS)), null),
	/** The tag meant, where one was chosen: gone meanwhile, the command is refused and makes none. */
	tagId: v.optional(nonEmpty)
});

/** A tag taken off a person; the last one carrying it takes the tag along (docs/dev/02 §2.8). */
export const TagRemoveSchema = v.object({ contactId: nonEmpty, tagId: nonEmpty });

/** A person put in a circle by name; a name nobody visible uses yet makes a new circle. */
export const CircleJoinSchema = v.object({
	contactId: nonEmpty,
	circleName: requiredText,
	role: optionalText,
	/** The circle meant, where one was chosen: gone meanwhile, the command is refused and makes none. */
	circleId: v.optional(nonEmpty)
});

/** A person taken out of a circle. */
export const CircleLeaveSchema = v.object({ contactId: nonEmpty, circleId: nonEmpty });

/** A link between the person whose page it was entered on and someone else (docs/dev/02 §2.4). */
export const RelationshipAddSchema = v.object({
	contactId: nonEmpty,
	targetId: nonEmpty,
	/** Type *and* side, as the picker encodes them (`encodeRelationshipChoice`). */
	typeChoice: nonEmpty,
	description: optionalText,
	sinceDate: optionalText,
	untilDate: optionalText,
	status: optionalText,
	/** A parent link's kind; absent from an older build, which means biological. */
	parentKind: optionalText
});

/** A link's specifics as they shall read afterwards, one left out being cleared, and its type where that changes (docs/dev/02 §2.4). */
export const RelationshipEditSchema = v.object({
	/** Whose page it is edited from: the side of `typeChoice` is theirs. */
	contactId: nonEmpty,
	relationshipId: nonEmpty,
	typeChoice: optionalText,
	description: optionalText,
	sinceDate: optionalText,
	untilDate: optionalText,
	status: optionalText,
	parentKind: optionalText
});

/** A link entered wrongly, taken back. */
export const RelationshipRemoveSchema = v.object({
	contactId: nonEmpty,
	relationshipId: nonEmpty
});

/** Shared type, status and description, a since day per pair (ADR-118); all or nothing: one person refused and no link is stored. */
export const RelationshipAddManySchema = v.object({
	contactId: nonEmpty,
	/** Type *and* side, as the picker encodes them (`encodeRelationshipChoice`). */
	typeChoice: nonEmpty,
	// A link that exists is current until someone ends it, so "not said" reads as current.
	status: v.optional(
		v.pipe(
			v.nullable(v.picklist(RELATIONSHIP_STATUSES)),
			v.transform((status) => status ?? CURRENT_RELATIONSHIP_STATUS)
		),
		CURRENT_RELATIONSHIP_STATUS
	),
	/** Copied onto each link; editable on its own row afterwards. */
	description: optionalText,
	untilDate: optionalText,
	/** A parent link's kind; absent from an older build, which means biological. */
	parentKind: optionalText,
	/** At least one; a since day the form worked out per pair, or null for none. */
	links: v.pipe(v.array(v.object({ targetId: nonEmpty, sinceDate: optionalText })), v.minLength(1))
});

/** A new person, as the *Add person* form hands them over (docs/dev/02 §2.2). */
export const ContactAddSchema = v.pipe(
	v.object({
		firstName: optionalText,
		lastName: optionalText,
		nickname: optionalText,
		description: optionalText,
		howWeMet: optionalText,
		metPlace: optionalText,
		/** ISO `YYYY-MM-DD`, or `--MM-DD` when the year is not known. */
		birthDate: optionalText,
		/** A `YYYY` worked out from an age alone; absent from an older build, meaning none. */
		birthYearEstimate: optionalText,
		// Left out by a build from before the field, which is the same as none chosen.
		gender: v.optional(v.nullable(v.picklist(GENDERS)), null),
		visibility,
		// "This is me" (docs/dev/02 §2.1.3); absent from an older build, which means no.
		isSelf: v.optional(v.boolean(), false)
	}),
	// A person needs something to be called by (docs/dev/02 §2.2).
	v.check((p) => Boolean(p.firstName || p.lastName || p.nickname))
);

/** A phone number, address or other way to reach a person (docs/dev/02 §2.3). */
export const FieldAddSchema = v.object({
	contactId: nonEmpty,
	kind: v.picklist(CONTACT_FIELD_KINDS),
	label: optionalText,
	value: requiredText
});

/** Worked out on the writer's device so a kept command keeps its year (docs/dev/02 §2.13.1); the use-case judges the age. */
export const BirthEstimateSchema = v.object({
	contactId: nonEmpty,
	year: v.pipe(v.string(), v.regex(/^\d{4}$/))
});

const birthYear = v.pipe(v.string(), v.regex(/^\d{4}$/));

/** The birthday in the profile (docs/dev/02 §2.13.2): `date` set changes it, null removes it with estimate and switch, left out keeps it; `muted` left out keeps the switch; `estimate` (a year) stands beside a day without a year or alone, null takes it off, left out keeps it; `was` is the birthday the form opened with, refused when it differs from the stored one. */
export const SetBirthdaySchema = v.object({
	contactId: nonEmpty,
	date: v.optional(v.nullable(requiredText)),
	muted: v.optional(v.boolean()),
	estimate: v.optional(v.nullable(birthYear)),
	was: v.optional(v.object({ date: v.nullable(requiredText), estimate: v.nullable(birthYear) }))
});

/** `YYYY-MM-DD` or `--MM-DD` without a year; the use-case judges the day, with a reason to show (docs/dev/02 §2.13). */
export const DateAddSchema = v.object({
	contactId: nonEmpty,
	kind: v.picklist(IMPORTANT_DATE_KINDS),
	label: optionalText,
	date: requiredText,
	recursYearly: v.optional(v.boolean(), true),
	remind: v.optional(v.boolean(), true)
});

/** A text a change may leave out: left out it stays as it is, blank takes it off. */
const changedText = v.optional(
	v.nullable(
		v.pipe(
			v.string(),
			v.trim(),
			v.transform((text) => text || null)
		)
	)
);

/** The parts of a name that change (docs/dev/02 §2.2); a part left out stays as it is on record. */
export const ContactEditNameSchema = v.object({
	contactId: nonEmpty,
	firstName: changedText,
	lastName: changedText,
	nickname: changedText,
	/** *Shown as*; blank follows the parts. */
	displayName: changedText,
	formerName: changedText,
	/** Keeps the replaced last name as the former one, whatever `formerName` says. */
	keepFormerName: v.optional(v.boolean(), false)
});

/** What they do and where (docs/dev/02 §2.2); a part left out stays. */
export const ContactSetJobSchema = v.object({
	contactId: nonEmpty,
	jobTitle: changedText,
	company: changedText
});

/** That a person died, on which day if it is known, or that they did not (docs/dev/02 §2.13.6). */
export const ContactSetDeathSchema = v.object({
	contactId: nonEmpty,
	deceased: v.boolean(),
	day: v.optional(v.nullable(v.pipe(v.string(), v.regex(ISO_DAY))), null)
});

/** A person put out of the way, or back into the lists (docs/dev/02 §2.2). */
export const ContactArchiveSchema = v.object({ contactId: nonEmpty });

/** A person deleted for good; `counts` is what a preview said is lost, absent from the person page (docs/dev/02 §2.28.15). */
export const ContactRemoveSchema = v.object({
	contactId: nonEmpty,
	counts: v.optional(RecordCountsSchema)
});

/** `mergedId` folded into `contactId`; `counts` is what a preview said comes across. */
export const ContactMergeSchema = v.object({
	contactId: nonEmpty,
	mergedId: nonEmpty,
	/** The admin saw that the private record's contents show to everyone. */
	confirmReveal: v.optional(v.boolean(), false),
	counts: v.optional(RecordCountsSchema)
});

/** A field rewritten in place; its kind stays, and so does a label left out (docs/dev/02 §2.3). */
export const FieldEditSchema = v.object({
	contactId: nonEmpty,
	fieldId: nonEmpty,
	label: changedText,
	value: requiredText
});

/** A field taken off a person (docs/dev/02 §2.3). */
export const FieldRemoveSchema = v.object({ contactId: nonEmpty, fieldId: nonEmpty });

/** A moment's text on a person's journal, reworded; only its author may (docs/dev/02 §2.20). */
export const JournalEditSchema = v.object({
	contactId: nonEmpty,
	entryId: nonEmpty,
	body: requiredText,
	title: optionalText
});

/** A moment of the member's own taken off a person's journal; one that holds photos is refused. */
export const JournalRemoveSchema = v.object({ contactId: nonEmpty, entryId: nonEmpty });

/** A note reworded; only its author may (docs/dev/02 §2.5). */
export const NoteEditSchema = v.object({
	contactId: nonEmpty,
	noteId: nonEmpty,
	body: requiredText,
	title: optionalText,
	/** Shared or private from now on; absent leaves the note as it is. */
	visibility: v.optional(v.picklist(['shared', 'private']))
});

/** A person's description, replaced (docs/dev/02 §2.2). */
export const ContactDescribeSchema = v.object({ contactId: nonEmpty, description: requiredText });

/** A person's gender; null clears it (docs/dev/02 §2.2). */
export const ContactSetGenderSchema = v.object({
	contactId: nonEmpty,
	gender: v.nullable(v.picklist(GENDERS))
});

/** A new circle by name, shared with the household. */
export const CircleCreateSchema = v.object({ name: requiredText });

/** A circle's name changed. */
export const CircleRenameSchema = v.object({ circleId: nonEmpty, name: requiredText });

/** One member's role in a circle; empty clears it. */
export const CircleSetRoleSchema = v.object({
	contactId: nonEmpty,
	circleId: nonEmpty,
	role: optionalText
});

/** A note taken off a person; only its author may (docs/dev/02 §2.5). */
export const NoteRemoveSchema = v.object({ contactId: nonEmpty, noteId: nonEmpty });

/** A yearly date taken off a person (docs/dev/02 §2.13). */
export const DateRemoveSchema = v.object({ contactId: nonEmpty, dateId: nonEmpty });

/** A shared home's line, for everyone living there or for this person, who then moves out (docs/dev/02 §2.2). */
export const HomeChangeLineSchema = v.object({
	contactId: nonEmpty,
	homeId: nonEmpty,
	label: changedText,
	value: requiredText,
	scope: v.picklist(['everyone', 'only'])
});
