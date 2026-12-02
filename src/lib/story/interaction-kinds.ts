// One table for the domain's validation and the timeline (docs/dev/02 §2.6); a fixed hue per kind (docs/dev/05 §5.6).

import type { MessageKey } from '../i18n/translate';

/** Every kind an interaction can have, in the order the form offers them. */
export const INTERACTION_KINDS = ['met', 'call', 'video', 'message', 'letter', 'other'] as const;

/** One of `INTERACTION_KINDS`. */
export type InteractionKind = (typeof INTERACTION_KINDS)[number];

/** Whether `value` — a form field, say — is one of `INTERACTION_KINDS`. */
export function isInteractionKind(value: string): value is InteractionKind {
	return (INTERACTION_KINDS as readonly string[]).includes(value);
}

/** How a kind reads on screen. */
export interface KindPresentation {
	/** The message naming the kind; the wording lives in the catalogue (docs/dev/02 §2.19). */
	label: MessageKey;
	/** Decorative, paired with the label; typed as the kind, not `IconName`, so the domain does not import Svelte; `bun run check` still catches a missing icon. */
	icon: InteractionKind;
	/** The kind's semantic colour token (docs/dev/05 §5.6), for the dot and the kind label. */
	accent: string;
}

/** Label, icon and accent per kind — the single table both timeline and stream render from. */
export const KIND_PRESENTATION: Record<InteractionKind, KindPresentation> = {
	met: { label: 'interactions.kind.met', icon: 'met', accent: 'var(--kind-met)' },
	call: { label: 'interactions.kind.call', icon: 'call', accent: 'var(--kind-call)' },
	video: { label: 'interactions.kind.video', icon: 'video', accent: 'var(--kind-video)' },
	message: { label: 'interactions.kind.message', icon: 'message', accent: 'var(--kind-message)' },
	letter: { label: 'interactions.kind.letter', icon: 'letter', accent: 'var(--kind-letter)' },
	other: { label: 'interactions.kind.other', icon: 'other', accent: 'var(--kind-other)' }
};
