import type { Logger } from '../log/logger';

export type LeftFileDeps = {
	media: { delete(path: string): Promise<void> };
	log: Pick<Logger, 'error'>;
};

/** Deletes files whose rows are already gone for good: a failure is logged, and the start-up reconcile removes what is left. Returns the ones that went. */
export async function deleteLeftFiles(
	{ media, log }: LeftFileDeps,
	files: readonly string[]
): Promise<string[]> {
	const gone: string[] = [];
	for (const file of files) {
		try {
			await media.delete(file);
			gone.push(file);
		} catch (err) {
			log.error('deleting a media file failed', { file }, err);
		}
	}
	return gone;
}
