import type { SetAction } from '#lib/assistant/preview.js';
import type { Review } from '#lib/assistant/review.js';
import type { JsonCommand } from '#lib/commands/commands.js';
import { type MentionPick } from '#lib/mentions/picks.js';
import type { MomentWritten } from './composer-state';

// What a save with a change set sends, hears back and shows.

/** One row as the saved list names it. */
export interface SetLine {
	action: SetAction | 'moment';
	/** It replaced a value. */
	changes: boolean;
	name: string | null;
	value: string | null;
}

export type SetItems = readonly {
	command: JsonCommand;
	expect: string | null;
	/** What the other items call the person this one adds. */
	as?: string;
}[];

/** The ticked rows as one change set; `keys` and `lines` run beside `items`. */
export interface SetExtras {
	id: string;
	items: SetItems;
	keys: readonly string[];
	lines: readonly SetLine[];
	/** The suggestions the rows came from, to edit again after an undo. */
	review: Review | null;
}

export interface MomentPeople {
	anchorId: string | null;
	subjectIds: readonly string[];
}

/** People recognised in one text; another text names its own. */
export interface PeopleOfText extends MomentPeople {
	body: string;
}

/** *Sort it out*'s additions (docs/dev/02 §2.28.1): the moment's people and the ticked rows. */
export interface SaveExtras extends MomentPeople {
	set: SetExtras;
	/** False when the member unticked the moment: only the rows are saved. */
	moment: boolean;
}

export interface Applying extends SetExtras {
	moment: boolean;
}

export type SetAnswer =
	/** `added`: the id each new person got. */
	| { status: 'applied'; added?: Record<string, string> }
	| { status: 'stale'; items: readonly { index: number; current: string | null }[] }
	| { status: 'refused'; index: number; reason: string }
	/** Nothing is known to be written; `reason` when Stella said one. */
	| { status: 'failed'; reason: string | null };

export interface KeptItem {
	index: number;
	/** The command it was written by. */
	type?: string;
	title: string;
}

export type UndoAnswer =
	| { status: 'undone'; kept: readonly KeptItem[] }
	| { status: 'refused'; reason: string }
	| { status: 'failed' };

/** The moment that came with a set; `pending` until it is saved or kept. */
export type ResultMoment =
	| { state: 'pending' }
	/** `written` is null when Stella did not say what the save wrote. */
	| { state: 'saved'; entryId: string; contactId: string; written: MomentWritten | null }
	| { state: 'kept'; commandId: string };

export interface SetResult {
	id: string;
	lines: readonly SetLine[];
	moment: ResultMoment | null;
	/** What was written, put back into the field by an undo. */
	text: string;
	picks: readonly MentionPick[];
	people: MomentPeople;
	/** The chips as the member left them, to show again after an undo. */
	about: MomentPeople;
	review: Review | null;
	/** An undo that takes the moment first still owes the set. */
	setOwed?: boolean;
	/** An undone moment that is still in `contactId`'s journal. */
	momentLeft: { why: 'changed' | 'failed'; contactId: string } | null;
	/** The device's photos sent with the moment. */
	photos: MomentWritten['photos'];
	status: 'saved' | 'undoing' | 'undone';
	/** What an undo left alone. */
	kept: readonly { name: string | null; title: string }[];
	/** Why the last undo did not go through; `''` when Stella said nothing. */
	error: string | null;
}
