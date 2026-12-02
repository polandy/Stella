// The Immich library as `/immich/library` sends it to the picker (docs/dev/02 §2.24.9).

/** One photo the picker offers. */
export interface LibraryPhoto {
	/** Immich's id for the photo, which keys it in the grid and in the picked order. */
	id: string;
	/** When it was taken, as Stella keeps a capture date; null when Immich does not say. */
	takenAt: string | null;
	/** Signed, at Immich's `thumbnail` size: the grid's tile. */
	thumbnailUrl: string;
	/** Signed, at Immich's `preview` size: what the copy is made from. */
	previewUrl: string;
}

/** What the picker shows, or why it shows nothing. */
export type LibraryView =
	| {
			state: 'day';
			/** The day on the camera's clock, `YYYY-MM-DD`. */
			day: string;
			photos: LibraryPhoto[];
			/** The nearest earlier and later day that has photos, or null when there is none. */
			earlier: string | null;
			later: string | null;
	  }
	| {
			state: 'month';
			/** The month on the camera's clock, `YYYY-MM`. */
			month: string;
			/** A page of its photos, oldest first; may be short, or empty, with more to come. */
			photos: LibraryPhoto[];
			/** Where the next page starts, or null once the month is read to its end. */
			nextCursor: string | null;
	  }
	| {
			state: 'album';
			/** Immich's id for the album. */
			album: string;
			/** A page of its photos, oldest first. */
			photos: LibraryPhoto[];
			/** Where the next page starts, or null once the album is read to its end. */
			nextCursor: string | null;
	  }
	| { state: 'found'; photos: LibraryPhoto[] }
	/** The library runs without machine learning, so there is no search by description. */
	| { state: 'searchOff' }
	| { state: 'unreachable' };

/** A month of the timeline and how many assets it holds — videos included, so approximate. */
export interface LibraryMonth {
	/** `YYYY-MM`, on the camera's clock. */
	month: string;
	count: number;
}

/** Months newest first; `forbidden` without `timeline.read`, and the picker then shows days only. */
export type LibraryMonths =
	{ state: 'months'; months: LibraryMonth[] } | { state: 'forbidden' } | { state: 'unreachable' };

/** An album the key's owner has or was shared, as the album list shows it. */
export interface LibraryAlbum {
	id: string;
	name: string;
	/** How many assets it holds — videos included, so approximate. */
	count: number;
	/** The days of its first and last photo, `YYYY-MM-DD`. */
	from: string;
	to: string;
	/** Its cover, signed at `thumbnail` size; null when the cover is not a timeline photo. */
	coverUrl: string | null;
}

/** Albums, last photo first; `forbidden` without `album.read`, and the picker then shows the timeline only. */
export type LibraryAlbums =
	{ state: 'albums'; albums: LibraryAlbum[] } | { state: 'forbidden' } | { state: 'unreachable' };

/** An Immich photo on an entry, kept as a reference (docs/dev/04 ADR-132): URLs signed for the household, or null when Immich is gone. */
export interface EntryImmichPhoto {
	/** Immich's id for the photo, which keys it on the entry. */
	assetId: string;
	thumbnailUrl: string | null;
	previewUrl: string | null;
}
