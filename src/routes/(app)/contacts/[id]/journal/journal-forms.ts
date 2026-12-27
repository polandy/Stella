import * as v from 'valibot';

// The shapes the journal page posts, apart from the command it writes with.

const PhotoShapeSchema = v.object({ sizeBytes: v.number(), width: v.number(), height: v.number() });
/** What the composer's undo says its save put into the entry (docs/dev/02 §2.28.1). */
export const WrittenSchema = v.pipe(
	v.string(),
	v.parseJson(),
	v.object({
		digest: v.string(),
		photos: v.array(PhotoShapeSchema),
		immichTokens: v.array(v.string())
	})
);

// Only the posted shape: blank text is the use-case's to refuse with its own sentence; a form the page would never post gets the general one.
export const EditSchema = v.object({
	id: v.string(),
	title: v.optional(v.pipe(v.string(), v.trim())),
	body: v.string(),
	subjectIds: v.array(v.string()),
	removePhotoIds: v.array(v.string()),
	unlinkImmichAssetIds: v.array(v.string()),
	addedPhotoIds: v.array(v.string()),
	addedAssetIds: v.array(v.string())
});
