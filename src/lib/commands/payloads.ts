import * as v from 'valibot';
import { isTakenAt } from '../media/taken-at';
import { INTERACTION_KINDS } from '../story/interaction-kinds';
import type { CommandType } from './commands';
import {
	GiftAddSchema,
	GiftAssignSchema,
	GiftMoveSchema,
	GiftAnswerWhenSchema,
	GiftEditSchema,
	GiftGroupAddRecipientsSchema,
	GiftGroupAddSchema,
	GiftGroupAssignGiverSchema,
	GiftGroupEditSchema,
	GiftGroupGiftSchema,
	GiftGroupRefSchema,
	GiftMarkBoughtSchema,
	GiftMarkGivenSchema,
	GiftRemoveSchema,
	TodoAddSchema,
	TodoEditSchema,
	TodoRefSchema
} from './gift-todo-payloads';
import {
	StockAddSchema,
	StockAssignSchema,
	StockEditSchema,
	StockPictureSchema,
	StockRemoveSchema
} from './stock-payloads';
import {
	PlanAddSchema,
	PlanAnswerWhenSchema,
	PlanEditSchema,
	PlanRefSchema
} from './plan-payloads';
import {
	CommandIdSchema,
	immichTokens,
	ISO_DAY,
	nonEmpty,
	optionalText,
	replaces,
	requiredText,
	visibility
} from './payload-fields';
import {
	BirthEstimateSchema,
	SetBirthdaySchema,
	CircleJoinSchema,
	CircleLeaveSchema,
	ContactAddSchema,
	ContactEditNameSchema,
	ContactArchiveSchema,
	ContactMergeSchema,
	ContactRemoveSchema,
	ContactSetDeathSchema,
	ContactSetJobSchema,
	DateAddSchema,
	FieldAddSchema,
	FieldEditSchema,
	DateRemoveSchema,
	FieldRemoveSchema,
	NoteRemoveSchema,
	JournalEditSchema,
	JournalRemoveSchema,
	NoteEditSchema,
	ContactDescribeSchema,
	ContactSetGenderSchema,
	CircleCreateSchema,
	CircleRenameSchema,
	CircleSetRoleSchema,
	HomeChangeLineSchema,
	RelationshipAddManySchema,
	RelationshipAddSchema,
	RelationshipEditSchema,
	RelationshipRemoveSchema,
	TagAssignSchema,
	TagRemoveSchema
} from './person-payloads';

// One Valibot schema per command, used by `POST /api/commands` and by the form action alike (docs/dev/04 §4.11.2); gift, to-do, plan and person schemas live in their own files.

/** A person named for the first time in a moment, with what tells them apart (docs/dev/02 §2.2.3). */
export const MomentNewPersonSchema = v.object({
	/** Made on the device and used inside a mention token (`newPersonMentionId(key)`), so only the characters a token's id may use. */
	key: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,64}$/)),
	firstName: requiredText,
	lastName: optionalText,
	description: optionalText
});

/** A moment as the composer hands it over (docs/dev/02 §2.22.1). */
export const MomentCaptureSchema = v.object({
	/** Markdown body with typed `@Handle`s and/or canonical mention tokens. */
	body: requiredText,
	/** ISO `YYYY-MM-DD` day the moment is about — the writer's day, not the arrival's. */
	entryDate: v.pipe(v.string(), v.regex(ISO_DAY)),
	visibility,
	/** Mentioned as `@{contact:new:<key>}` until Stella has them; a bare display name is what an older build queued, found by its `@Handle`. */
	newPeople: v.optional(v.array(v.union([requiredText, MomentNewPersonSchema])), []),
	/** Lands in their journal without an `@` (docs/dev/02 §2.20); absent, the first person mentioned is the anchor, as an older queued moment sends none. */
	anchorId: v.optional(nonEmpty),
	/** Further people beside the anchor (docs/dev/02 §2.20.3); an older queued moment sends none. */
	subjectIds: v.optional(v.array(nonEmpty)),
	/** The outing idea the moment tells of (docs/dev/02 §2.27.8): it links to it once saved. */
	planId: v.optional(nonEmpty),
	immichTokens,
	replaces
});

/** A note on a person (docs/dev/02 §2.5), as the person page's note form hands it over. */
export const NoteAddSchema = v.object({
	contactId: nonEmpty,
	/** Markdown with typed `@Handle`s and/or canonical mention tokens. */
	body: requiredText,
	visibility,
	isPinned: v.optional(v.boolean(), false),
	replaces
});

/** A call, visit or other touchpoint with a person (docs/dev/02 §2.6). */
export const InteractionLogSchema = v.object({
	contactId: nonEmpty,
	kind: v.picklist(INTERACTION_KINDS),
	/** ISO `YYYY-MM-DD`. */
	happenedAt: v.pipe(v.string(), v.regex(ISO_DAY)),
	title: v.optional(v.nullable(v.pipe(v.string(), v.trim())), null),
	description: v.optional(v.nullable(v.pipe(v.string(), v.trim())), null),
	visibility,
	participantIds: v.optional(v.array(nonEmpty), []),
	replaces
});

/** An entry written on a person's journal page (docs/dev/02 §2.20); its photos follow it. */
export const JournalWriteSchema = v.object({
	contactId: nonEmpty,
	/** ISO `YYYY-MM-DD` day the entry is about. */
	entryDate: v.pipe(v.string(), v.regex(ISO_DAY)),
	title: optionalText,
	/** Markdown with typed `@Handle`s and/or canonical mention tokens. */
	body: requiredText,
	visibility,
	immichTokens
});

/** Carries no bytes: checks the person once, each photo follows as a `gallery.photo` (docs/dev/02 §2.14). */
export const GalleryAddSchema = v.object({
	contactId: nonEmpty,
	visibility
});

/** Carries no bytes: checks circle and role once, each photo follows as a `circleGallery.photo`; whether the circle has the role is the use-case's to judge. */
export const CircleGalleryAddSchema = v.object({
	circleId: nonEmpty,
	/** One of the circle's roles, or null for the circle as a whole. */
	role: optionalText,
	visibility
});

/** Multipart beside its command (`parentId`); the wire's nulls are dropped on the way to `PhotoPayload`. */
export const PhotoWireSchema = v.object({
	parentId: CommandIdSchema,
	image: v.instance(Uint8Array),
	thumb: v.instance(Uint8Array),
	// A large circle photo's 1600 px view (docs/dev/02 §2.4.2); every other photo is its own view.
	view: v.nullish(v.instance(Uint8Array)),
	width: v.pipe(v.number(), v.integer(), v.minValue(1)),
	height: v.pipe(v.number(), v.integer(), v.minValue(1)),
	// From EXIF on the phone (docs/dev/02 §2.14); none is normal, one that does not read is refused, plausibility is the use-case's to judge.
	takenAt: v.nullish(v.pipe(v.string(), v.check(isTakenAt)))
});

/** Every command's payload schema, by command. */
export const COMMAND_PAYLOAD_SCHEMAS = {
	'moment.capture': MomentCaptureSchema,
	'moment.photo': PhotoWireSchema,
	'note.add': NoteAddSchema,
	'interaction.log': InteractionLogSchema,
	'gift.add': GiftAddSchema,
	'gift.edit': GiftEditSchema,
	'gift.markGiven': GiftMarkGivenSchema,
	'gift.markBought': GiftMarkBoughtSchema,
	'gift.assign': GiftAssignSchema,
	'gift.move': GiftMoveSchema,
	'gift.answerWhen': GiftAnswerWhenSchema,
	'gift.remove': GiftRemoveSchema,
	'giftGroup.add': GiftGroupAddSchema,
	'giftGroup.addRecipients': GiftGroupAddRecipientsSchema,
	'giftGroup.edit': GiftGroupEditSchema,
	'giftGroup.assignGiver': GiftGroupAssignGiverSchema,
	'giftGroup.markBought': GiftGroupRefSchema,
	'giftGroup.dissolve': GiftGroupRefSchema,
	'giftGroup.detach': GiftGroupGiftSchema,
	'giftGroup.removeOpen': GiftGroupRefSchema,
	'stock.add': StockAddSchema,
	'stock.edit': StockEditSchema,
	'stock.remove': StockRemoveSchema,
	'stock.assign': StockAssignSchema,
	'stock.pictureFor': StockPictureSchema,
	'stock.photo': PhotoWireSchema,
	'stock.photoRemove': StockPictureSchema,
	'todo.add': TodoAddSchema,
	'todo.tick': TodoRefSchema,
	'todo.edit': TodoEditSchema,
	'todo.untick': TodoRefSchema,
	'todo.remove': TodoRefSchema,
	'plan.add': PlanAddSchema,
	'plan.book': PlanRefSchema,
	'plan.done': PlanRefSchema,
	'plan.edit': PlanEditSchema,
	'plan.unbook': PlanRefSchema,
	'plan.reopen': PlanRefSchema,
	'plan.answerWhen': PlanAnswerWhenSchema,
	'plan.again': PlanRefSchema,
	'plan.remove': PlanRefSchema,
	'tag.assign': TagAssignSchema,
	'circle.join': CircleJoinSchema,
	'relationship.add': RelationshipAddSchema,
	'relationship.addMany': RelationshipAddManySchema,
	'contact.add': ContactAddSchema,
	'journal.write': JournalWriteSchema,
	'field.add': FieldAddSchema,
	'date.add': DateAddSchema,
	'contact.birthEstimate': BirthEstimateSchema,
	'contact.setBirthday': SetBirthdaySchema,
	'contact.editName': ContactEditNameSchema,
	'contact.setJob': ContactSetJobSchema,
	'contact.setDeath': ContactSetDeathSchema,
	'contact.archive': ContactArchiveSchema,
	'contact.restore': ContactArchiveSchema,
	'contact.remove': ContactRemoveSchema,
	'contact.merge': ContactMergeSchema,
	'field.edit': FieldEditSchema,
	'field.remove': FieldRemoveSchema,
	'note.remove': NoteRemoveSchema,
	'journal.edit': JournalEditSchema,
	'journal.remove': JournalRemoveSchema,
	'note.edit': NoteEditSchema,
	'contact.describe': ContactDescribeSchema,
	'contact.setGender': ContactSetGenderSchema,
	'circle.create': CircleCreateSchema,
	'circle.rename': CircleRenameSchema,
	'circle.setRole': CircleSetRoleSchema,
	'date.remove': DateRemoveSchema,
	'home.changeLine': HomeChangeLineSchema,
	'relationship.edit': RelationshipEditSchema,
	'relationship.remove': RelationshipRemoveSchema,
	'circle.leave': CircleLeaveSchema,
	'tag.remove': TagRemoveSchema,
	'gallery.add': GalleryAddSchema,
	'gallery.photo': PhotoWireSchema,
	'circleGallery.add': CircleGalleryAddSchema,
	'circleGallery.photo': PhotoWireSchema
} as const satisfies Record<CommandType, v.GenericSchema>;
