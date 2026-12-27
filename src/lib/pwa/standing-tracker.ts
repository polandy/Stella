// Where things stand as the worker's answers prove it, in whatever order they arrive (docs/dev/02 §2.18).

import type { Standing } from './reachability';

/** What a request takes when sent, to hand back with what its answer proved. */
export interface SendMark {
	order: number;
	drop: number;
}

/** `tell` hears every change at once, so a page is never told only the latest of two. */
export function standingTracker(tell: (now: Standing) => void) {
	let standing: Standing = 'reachable';
	let sent = 0;
	let dropped = 0;
	/** The newest request that was asked to sign in. */
	let signInSince = 0;

	function note(now: Standing): void {
		if (now === standing) return;
		standing = now;
		tell(now);
	}

	return {
		current: (): Standing => standing,
		mark: (): SendMark => ({ order: ++sent, drop: dropped }),
		note,
		/** The device lost its network: nothing asked for before counts any more. */
		drop(): void {
			dropped += 1;
			note('offline');
		},
		answered(mark: SendMark, now: Standing): void {
			if (mark.drop !== dropped) return;
			if (now === 'signIn') signInSince = Math.max(signInSince, mark.order);
			else if (now === 'reachable' && mark.order < signInSince) return;
			note(now);
		}
	};
}
