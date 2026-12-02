import type { UnitOfWork } from '../unit-of-work';

/** A unit of work that only runs the work, for tests whose fakes have nothing to roll back. */
export const passThroughUnitOfWork: UnitOfWork = { run: (work) => work() };
