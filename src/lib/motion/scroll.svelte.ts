import { prefersReducedMotion } from 'svelte/motion';
import { glideToOpenedForm, scrollTopToShow, scrollBehavior } from './motion';

// Measures and scrolls by the rules in `motion.ts` (docs/dev/05 §5.11): opened forms take the cursor, `bringCardIntoView` is the same glide for the jump bar.

/** Under the scroll padding (the sticky jump bar) and above a phone's keyboard; `#content` in the shell, the window otherwise. */
function visibleBand(node: HTMLElement): { viewTop: number; viewBottom: number } {
	const scroller = node.closest<HTMLElement>('#content');
	const keyboardTop = window.visualViewport
		? window.visualViewport.offsetTop + window.visualViewport.height
		: window.innerHeight;
	if (!scroller) return { viewTop: 0, viewBottom: keyboardTop };
	const rect = scroller.getBoundingClientRect();
	const padding = parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0;
	return { viewTop: rect.top + padding, viewBottom: Math.min(rect.bottom, keyboardTop) };
}

/** Never `scrollIntoView`: it scrolls every ancestor and on a phone carries the sticky bars off the top; outside the shell the document scrolls. */
export function scrollToShow(node: HTMLElement, block: 'start' | 'nearest') {
	const scroller =
		node.closest<HTMLElement>('#content') ?? document.scrollingElement ?? document.documentElement;
	const rect = node.getBoundingClientRect();
	const top = scrollTopToShow({
		scrollTop: scroller.scrollTop,
		maxScrollTop: scroller.scrollHeight - scroller.clientHeight,
		...visibleBand(node),
		element: {
			top: rect.top,
			bottom: rect.bottom,
			marginTop: parseFloat(getComputedStyle(node).scrollMarginTop) || 0
		},
		block
	});
	if (top === scroller.scrollTop) return;
	scroller.scrollTo({ top, behavior: scrollBehavior(prefersReducedMotion.current) });
}

/** The page glides `card`'s top to just under the bar; at once with reduced motion. */
function glideCardToTop(card: HTMLElement) {
	scrollToShow(card, 'start');
}

/** Glides the card when `glideToOpenedForm` asks and focuses `field` without a jump of its own; returns whether it glided, for `settleOpenedForm`. */
export function showOpenedForm(card: HTMLElement, field: HTMLElement | null | undefined): boolean {
	const glides = bringCardIntoView(card);
	field?.focus({ preventScroll: true });
	return glides;
}

/** By the rule a form opens by (`glideToOpenedForm`), also for the jump bar's links; returns whether the page glided. */
export function bringCardIntoView(card: HTMLElement): boolean {
	const glides = glideToOpenedForm({
		cardTop: card.getBoundingClientRect().top,
		...visibleBand(card)
	});
	if (glides) glideCardToTop(card);
	return glides;
}

/** A glided card glides again, since near the page foot the first glide stopped before the form lengthened the page; a still card brings the whole form into view. */
export function settleOpenedForm(
	card: HTMLElement | null | undefined,
	form: HTMLElement | null | undefined,
	glided: boolean
): void {
	if (glided) {
		if (card) glideCardToTop(card);
		return;
	}
	if (form) scrollToShow(form, 'nearest');
}
