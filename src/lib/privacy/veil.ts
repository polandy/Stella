// A glance over the shoulder shows *that* something private is there, never *what*; it guards the screen, the access layer the data (docs/dev/02 §2.10.1).

/** How long one reveal of everything lasts. */
export const WINDOW_MS = 5 * 60_000;

export interface VeilState {
	/** Entries shown by a tap of their own, until the page is left. */
	readonly tapped: ReadonlySet<string>;
	/** When the window that shows everything ends; null while none is open. */
	readonly openUntil: number | null;
}

/** Everything blurred: how a tab starts, and what locking or the background returns to. */
export const LOCKED: VeilState = { tapped: new Set(), openUntil: null };

/** Whether device unlock can ask for the fingerprint, face or PIN on this device. */
export type UnlockStatus = 'checking' | 'unsupported' | 'none' | 'set-up';

export function windowOpen(state: VeilState, now: number): boolean {
	return state.openUntil !== null && now < state.openUntil;
}

/** Whether a private entry's content is blurred right now. Shared entries never are. */
export function isVeiled(state: VeilState, id: string, enabled: boolean, now: number): boolean {
	if (!enabled) return false;
	return !windowOpen(state, now) && !state.tapped.has(id);
}

/** Shown by its own tap, outside a window: the entry offers a *Hide* beside its mark. */
export function isTapped(state: VeilState, id: string, now: number): boolean {
	return state.tapped.has(id) && !windowOpen(state, now);
}

export function showOne(state: VeilState, id: string): VeilState {
	return { ...state, tapped: new Set(state.tapped).add(id) };
}

export function hideOne(state: VeilState, id: string): VeilState {
	const tapped = new Set(state.tapped);
	tapped.delete(id);
	return { ...state, tapped };
}

export function openWindow(state: VeilState, now: number): VeilState {
	return { ...state, openUntil: now + WINDOW_MS };
}

/** A tap shows an entry until the page is left; the window goes on across pages. */
export function leavePage(state: VeilState): VeilState {
	return { ...state, tapped: new Set() };
}

/** The header lock tapped again, or Stella sent to the background: nothing stays open. */
export function lockAll(): VeilState {
	return LOCKED;
}

/** With device unlock set up here its check first, then everything shows for the window; without it a tap. */
export function revealPath(unlock: UnlockStatus): 'verify' | 'tap' {
	return unlock === 'set-up' ? 'verify' : 'tap';
}

/** Whole seconds the window has left, rounded up so an open window never reads 0:00. */
export function secondsLeft(state: VeilState, now: number): number {
	if (!windowOpen(state, now) || state.openUntil === null) return 0;
	return Math.ceil((state.openUntil - now) / 1000);
}

/** `4:59`, as the header lock says it. */
export function timeLeftLabel(seconds: number): string {
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const FILLER = 'loremipsumdolorsitametconsecteturadipiscingelitseddoeiusmodtemporincididunt';
const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' '
};

/** The words of rendered Markdown, with its tags dropped and a block ending as a line break. */
function textOf(html: string): string {
	return html
		.replace(/<\/(p|li|h\d|blockquote|pre)>\s*/gi, '\n')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<[^>]*>/g, '')
		.replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (entity, name: string) => {
			if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? entity;
			const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
			return String.fromCodePoint(code);
		})
		.trim();
}

/** Same length and shape, none of the words, so blurred it looks like the entry and find-in-page cannot land on the real text. */
export function placeholderFor(text: string | null | undefined): string {
	if (!text) return '';
	let next = 0;
	return Array.from(textOf(text), (char) =>
		/\s/.test(char) ? char : FILLER[next++ % FILLER.length]
	).join('');
}
