import type { Review } from '#lib/assistant/review.js';
import { ulid } from 'ulid';
import type { ComposerEvent, ComposerState } from './composer-state';

// What a member had in Home's composer when a link led away from it, handed back on *Back* (docs/dev/02 §2.22.1); held in memory only, never in the browser's storage.

export interface LeftComposer {
	state: ComposerState;
	review: Review | null;
	/** On a phone: the sheet showed the suggestions rather than the field. */
	onSuggestions: boolean;
	/** An undo still running, for the next composer to take over; only across the width switch. */
	undo: HandOver | null;
}

type Dispatch = (event: ComposerEvent) => Promise<void>;

/** What a composer's undo still has to say goes to the composer that replaced it. */
export class HandOver {
	#next: Dispatch | null = null;

	constructor(private readonly current: () => ComposerState) {}

	/** Null while this composer is still the one to answer. */
	forward(event: ComposerEvent): Promise<void> | null {
		return this.#next?.(event) ?? null;
	}

	/** Sends what is still to come to `next`, and says how the composer stands by now. */
	handOver(carried: ComposerState, next: Dispatch): ComposerState {
		this.#next = next;
		// The undo may have answered before `next` was there.
		return { ...betweenComposers(this.current()), startDay: carried.startDay };
	}
}

/** Without what belongs to the moment of leaving. */
function betweenComposers(state: ComposerState): ComposerState {
	return { ...state, fresh: 0, active: null, creating: null, error: null };
}

/** Whether words or photos are in the composer: what a member would call a draft. */
export function holdsDraft(state: ComposerState): boolean {
	return state.body.trim() !== '' || state.photos.length > 0 || state.immichTokens.length > 0;
}

/** The composer as it can be opened again, or null while its moment is on its way to Stella. */
export function leftComposer(
	state: ComposerState,
	{ day, undo, ...beside }: Omit<LeftComposer, 'state'> & { day: string | null }
): LeftComposer | null {
	// One on its way to Stella would come back as a second draft of the same moment.
	if (state.sending) return null;
	const undoing = state.result?.status === 'undoing';
	return {
		...beside,
		undo: undoing ? undo : null,
		state: {
			...betweenComposers(state),
			startDay: day ?? state.startDay,
			// Without its answer the list would say *undoing* for good.
			result: undoing && !undo ? null : state.result
		}
	};
}

/** The last composer left, for the visit and the member it belongs to. */
export class LeftComposers {
	#last: { key: string; userId: string; left: LeftComposer } | null = null;

	/** Holds `left` and names it for the page's history entry; null when there is nothing to hold. */
	leave(userId: string, left: LeftComposer | null): string | null {
		if (!left || !holdsDraft(left.state)) return null;
		this.#last = { key: ulid(), userId, left };
		return this.#last.key;
	}

	/** Hands it back once; another member's is forgotten. */
	take(userId: string, key: string | null): LeftComposer | null {
		const last = this.#last;
		if (!last || last.key !== key) return null;
		this.#last = null;
		return last.userId === userId ? last.left : null;
	}
}
