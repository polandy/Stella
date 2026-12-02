import type { SubmitFunction } from '$app/forms';

/** The one thing this needs from the removals store, so the rule is testable without it. */
interface Notifier {
	notify(text: string): void;
}

/** `use:enhance={savedEnhance(removals, t('components.saved'), close)}`: says *Saved* and runs `onSaved` on success, silent on failure; no reload, which would end pending undo windows. */
export function savedEnhance(
	notifier: Notifier,
	savedNotice: string,
	onSaved?: () => void
): SubmitFunction {
	return () =>
		async ({ result, update }) => {
			await update();
			if (result.type !== 'success' && result.type !== 'redirect') return;
			notifier.notify(savedNotice);
			// The section that submitted closes itself; a form that failed stays open with its error.
			onSaved?.();
		};
}
