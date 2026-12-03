// The one look of a text field (docs/dev/05 §5.7); padding, text size and width are the caller's.

const EDGE = 'rounded-control border border-border-input text-fg placeholder:text-fg-subtle';

/** A field on a card. */
export const FIELD = `field ${EDGE} bg-card`;

/** A field on the page background or a sunken panel, where `bg-bg` would vanish into it. */
export const FIELD_ON_BG = `field ${EDGE} bg-card`;

/** A frame that draws the field's edge and focus ring around a bare input and its neighbours; the surface is the caller's. */
export const FIELD_FRAME = 'field-frame rounded-control border border-border-input';
