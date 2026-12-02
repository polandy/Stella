/** Runs one use case as a single all-or-nothing write: when `work` throws, nothing it wrote stays. A use case run inside another joins it. `work` may await only database ports, so no other request slips in between its writes. */
export interface UnitOfWork {
	run<T>(work: () => Promise<T>): Promise<T>;
}
