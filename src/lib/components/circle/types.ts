import type { ActionData, PageData } from '../../../routes/(app)/circles/[id]/$types';

// Parts read the page's own `load` types, so a field `load` stops sending fails `bun run check`.

/** What the circle page's `load` hands its parts. */
export type CirclePageData = PageData;

/** The result of the page's last form action. */
export type CircleForm = ActionData;

/** One of the circle's photos, in the grid's order, with its role resolved. */
export type CirclePagePhoto = CirclePageData['photos']['photos'][number];

/** Opens the lightbox on `ids[at]`, walking `ids`; `opener` gets focus back if no tile does. */
export type OpenPhotos = (ids: string[], at: number, opener: HTMLElement) => void;
