/** For a fake model that only completes: *Ask* never converses, so a call is a wiring mistake. */
export async function notConversing(): Promise<never> {
	throw new Error('This fake model only completes.');
}
