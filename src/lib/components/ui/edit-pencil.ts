// The pencil comes first in the markup: Chromium keeps a break opportunity where an out-of-flow box sits, so after the last word it could wrap alone (docs/dev/05 §5.7).

/** The value: an inline box with room for the pencil after its last word. */
export const VALUE_WITH_PENCIL = 'relative pr-4';

/** The pencil in that room; `.edit-pencil` (app.css) decides when it shows. */
export const PENCIL_AT_VALUE_END = 'edit-pencil absolute right-0 bottom-[0.2em]';

/** For a value laid out as a flex row (`dot-line`): a flex item, since out of flow it misses the last line. */
export const PENCIL_IN_ROW = 'edit-pencil inline-block align-baseline ms-1';
