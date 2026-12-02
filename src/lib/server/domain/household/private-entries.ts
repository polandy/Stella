// Whether a member has written anything private: the device-unlock hint on Home waits for it, as there is nothing to unlock before (docs/dev/02 §2.10.1).

/** Port: the member's own private entries, counted by kind only as far as "any". */
export interface PrivateEntryReads {
	/** True when the member authored a private note, moment or touchpoint. */
	hasPrivateEntry(memberId: string): Promise<boolean>;
}
