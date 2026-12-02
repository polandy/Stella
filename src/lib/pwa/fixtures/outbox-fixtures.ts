import v0 from './outbox-v0.json';

// Each queue a released build left, one per earlier `COMMAND_SCHEMA_VERSION` (docs/dev/08 §8.12); JSON stands in for structured clone, so photo Blobs are left out.
export const OUTBOX_FIXTURES: readonly { version: number; items: readonly unknown[] }[] = [
	{ version: 0, items: v0 }
];
