import type { Review } from '#lib/assistant/review.js';
import { ulid } from 'ulid';
import type { ComposerState } from './composer-state';

// What a member had in Home's composer when a link led away from it, handed back on *Back* (docs/dev/02 §2.22.1); held in memory only, never in the browser's storage.

export interface LeftComposer {
	state: ComposerState;
	review: Review | null;
	/** On a phone: the sheet showed the suggestions rather than the field. */
	onSuggestions: boolean;
}

/** Whether words or photos are in the composer: what a member would call a draft. */
export function holdsDraft(state: ComposerState): boolean {
	return state.body.trim() !== '' || state.photos.length > 0 || state.immichTokens.length > 0;
}

/** The composer as it can be opened again, or null while its moment is on its way to Stella. */
export function leftComposer(
	state: ComposerState,
	{ day, ...beside }: Omit<LeftComposer, 'state'> & { day: string | null }
): LeftComposer | null {
	// One on its way to Stella would come back as a second draft of the same moment.
	if (state.sending) return null;
	return {
		...beside,
		state: {
			...state,
			startDay: day ?? state.startDay,
			result: state.result?.status === 'undoing' ? null : state.result,
			fresh: 0,
			active: null,
			creating: null,
			error: null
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
