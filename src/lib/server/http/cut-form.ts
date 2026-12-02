import * as v from 'valibot';
import type { CutProfilePictureInput } from '../domain/media/cuts';

// A picture cut from a group photo (docs/dev/02 §2.14): photo and person, the square in full-picture pixels, and that square rendered at 1024 px with its thumbnail; sent by the circle lightbox and the person page.

const Id = v.pipe(v.string(), v.minLength(1));
const Measure = v.pipe(v.string(), v.transform(Number), v.number());

/** Null when it is not one. */
export async function readCutForm(form: FormData): Promise<CutProfilePictureInput | null> {
	const image = form.get('image');
	const thumb = form.get('thumb');
	if (!(image instanceof File) || !(thumb instanceof File)) return null;
	const parsed = v.safeParse(
		v.object({
			photoId: Id,
			contactId: Id,
			cropX: Measure,
			cropY: Measure,
			cropSize: Measure,
			width: Measure,
			height: Measure
		}),
		Object.fromEntries(
			['photoId', 'contactId', 'cropX', 'cropY', 'cropSize', 'width', 'height'].map((key) => [
				key,
				form.get(key)
			])
		)
	);
	if (!parsed.success) return null;
	const f = parsed.output;
	return {
		photoId: f.photoId,
		contactId: f.contactId,
		crop: { x: f.cropX, y: f.cropY, size: f.cropSize },
		upload: {
			image: new Uint8Array(await image.arrayBuffer()),
			thumb: new Uint8Array(await thumb.arrayBuffer()),
			width: f.width,
			height: f.height
		}
	};
}
