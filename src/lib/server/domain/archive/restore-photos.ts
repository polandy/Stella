import { isSafeMediaPath } from './archive';
import type { RestoreContext } from './restore-context';
import { int, ms, real, record, str, visibilityOf, type Row } from './restore-fields';

// Photos are added as planners meet them and finished once all are in, since a framing needs its photo restored too.

export type PhotoOwner =
	| { contactId: string; journalEntryId: string | null }
	| { circleId: string }
	| { stockItemId: string };

export interface PhotoPlan {
	add: (row: Row, owner: PhotoOwner) => void;
	/** Once every photo is in: the photos (each framing with its photo, each cut-out without a lost source) and the media keys they need. */
	finish: () => { photos: Row[]; mediaPaths: string[] };
}

export function photoPlan(ctx: RestoreContext): PhotoPlan {
	const { warn } = ctx;
	const photos: Row[] = [];
	const mediaPaths = new Set<string>();

	const add = (row: Row, owner: PhotoOwner) => {
		const file = str(row, 'file');
		const thumb = str(row, 'thumb');
		const view = str(row, 'view');
		if (file === null || thumb === null) {
			warn({ code: 'photoWithoutFile' });
			return;
		}
		if (
			!isSafeMediaPath(file) ||
			!isSafeMediaPath(thumb) ||
			(view !== null && !isSafeMediaPath(view))
		) {
			// A path out of the media directory could reach the rest of the disk: refused, not cleaned up.
			warn({ code: 'photoBadPath', file });
			return;
		}
		mediaPaths.add(file);
		mediaPaths.add(thumb);
		if (view !== null) mediaPaths.add(view);
		const crop = record(row.crop);
		photos.push({
			id: str(row, 'id') ?? ctx.ids.next(),
			household_id: ctx.householdId,
			contact_id: 'contactId' in owner ? owner.contactId : null,
			journal_entry_id: 'contactId' in owner ? owner.journalEntryId : null,
			circle_id: 'circleId' in owner ? owner.circleId : null,
			circle_role: 'circleId' in owner ? str(row, 'role') : null,
			gift_stock_item_id: 'stockItemId' in owner ? owner.stockItemId : null,
			created_by: ctx.author(row),
			visibility: visibilityOf(row),
			file_path: file,
			thumb_path: thumb,
			view_path: view,
			mime: str(row, 'mime') ?? 'image/jpeg',
			width: int(row, 'width'),
			height: int(row, 'height'),
			size_bytes: int(row, 'bytes'),
			caption: str(row, 'caption'),
			taken_at: str(row, 'taken_at'),
			framing_of: str(row, 'framing_of'),
			cut_from: str(row, 'cut_from'),
			crop_x: crop ? real(crop, 'x') : null,
			crop_y: crop ? real(crop, 'y') : null,
			crop_size: crop ? real(crop, 'size') : null,
			pinned_at: ms(row, 'pinned_at'),
			created_at: ms(row, 'created_at') ?? ctx.now
		});
	};

	// A framing or cut-out goes with its refused photo; a photo once cut from one stays and forgets it (docs/dev/02 §2.14).
	const finish = () => {
		const photoIds = new Set(photos.filter((p) => p.framing_of === null).map((p) => p.id));
		const kept = photos
			.filter((p) => {
				const framingOf = p.framing_of;
				if (typeof framingOf !== 'string' || photoIds.has(framingOf)) return true;
				mediaPaths.delete(p.file_path as string);
				mediaPaths.delete(p.thumb_path as string);
				return false;
			})
			.map((p) =>
				typeof p.cut_from === 'string' && !photoIds.has(p.cut_from) ? { ...p, cut_from: null } : p
			);
		return { photos: kept, mediaPaths: [...mediaPaths] };
	};

	return { add, finish };
}
