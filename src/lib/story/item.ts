import type { Author } from '#lib/story/author.js';
import type { InteractionKind } from '#lib/story/interaction-kinds.js';
import type { EntryImmichPhoto } from '#lib/immich/library.js';
import type { SubjectFace } from '#lib/story/subjects.js';
import type { GiverView } from '#lib/gifts/giver.js';

// Client-safe, so the component and both server routes share one shape without the server's Markdown renderer in the bundle.

/** Fields every story item carries, whoever wrote it. */
interface StoryItemBase {
	id: string;
	/** The day it is about, ISO `YYYY-MM-DD`. */
	day: string;
	recordedAt: number;
	visibility: 'shared' | 'private';
	/** Whether the viewer wrote it. */
	mine: boolean;
	/** Whether *Remove* is offered: the author, or an admin on a shared item (docs/dev/03 §3.7). */
	removable: boolean;
	/** Who wrote it: "you", a member's first name, or null when nobody can be named. */
	author: Author | null;
}

/** A journal entry: someone wrote about this person on that day. */
export interface StoryJournalItem extends StoryItemBase {
	kind: 'journal';
	title: string | null;
	/** Server-rendered, already-safe Markdown (docs/dev/02 §2.5). */
	bodyHtml: string;
	photos: string[];
	/** The Immich photos it refers to, shown through the signed proxy (docs/dev/04 ADR-132). */
	immichPhotos: EntryImmichPhoto[];
	/** Whom it is about, the anchor first (docs/dev/02 §2.20.3). */
	subjects: SubjectFace[];
	/** Whether *Edit* is offered: the author alone, as on the journal page (docs/dev/02 §2.20). */
	editable: boolean;
	/** The stored body for the editor — its author's alone, null for anyone else's. */
	bodyForEdit: string | null;
	/** Whom each mention in the body names, so the editor shows them as handles. */
	mentionNames: Record<string, string>;
}

/** An interaction: someone was in touch with this person on that day. */
export interface StoryInteractionItem extends StoryItemBase {
	kind: 'interaction';
	interactionKind: InteractionKind;
	/** Whether *Edit* is offered: the author alone (docs/dev/03 §3.7). */
	editable: boolean;
	title: string | null;
	description: string | null;
	participants: { contactId: string; displayName: string }[];
}

/** Changed and removed on the Gifts card, so the story offers no removal (docs/dev/02 §2.25). */
export interface StoryGiftItem extends StoryItemBase {
	kind: 'gift';
	giftState: 'given' | 'received';
	title: string;
	/** A preset key or free text; the timeline words a preset in the reader's language. */
	occasion: string | null;
	/** Who gave it, as the reader may know them: *Received from Sandra* (§2.25.3). */
	giver: GiverView;
}

/** Unticking here reopens it on the card, removing erases it; whoever may see it may do either; the author is who ticked it (docs/dev/02 §2.26). */
export interface StoryTodoItem extends StoryItemBase {
	kind: 'todo';
	title: string;
}

/** Changed on the Outings card, so no removal here; the author is who ticked it (docs/dev/02 §2.27.8). */
export interface StoryPlanItem extends StoryItemBase {
	kind: 'plan';
	title: string;
	/** The moment written about it, when the viewer may see that moment too. */
	momentId: string | null;
}

export type StoryItemView =
	StoryJournalItem | StoryInteractionItem | StoryGiftItem | StoryTodoItem | StoryPlanItem;

/** Where each source resumes; mirrors the domain's `StoryResume` across the wire. */
export type StoryResumeView = { day: string; recordedAt: number } | 'top' | 'finished';

export interface StoryCursorView {
	journal: StoryResumeView;
	interactions: StoryResumeView;
	gifts: StoryResumeView;
	todos: StoryResumeView;
	plans: StoryResumeView;
}

export interface StoryPageView {
	items: StoryItemView[];
	nextCursor: StoryCursorView | null;
}
