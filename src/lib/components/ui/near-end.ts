import type { Attachment } from 'svelte/attachments';

/** Calls `onnear` within 600 px of `root`'s bottom (the viewport when null); attach a fresh one per page, as a new observer reports at once. */
export function nearEnd(
	onnear: () => void,
	{ root = null }: { root?: Element | null; page?: unknown } = {}
): Attachment<HTMLElement> {
	return (foot) => {
		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry?.isIntersecting) onnear();
			},
			{ root, rootMargin: '0px 0px 600px 0px' }
		);
		observer.observe(foot);
		return () => observer.disconnect();
	};
}
