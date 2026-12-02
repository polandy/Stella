import { mock } from 'bun:test';

// Preloaded once by `bun test` (bunfig.toml): `mock.module` is process-wide and never reverted, so a per-file stub of `$app/env/private` would make results depend on run order.
mock.module('$app/env/private', () => ({}));
