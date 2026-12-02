// Whether a member has written anything private: the device-unlock hint on Home waits for it, as there is nothing to unlock before (docs/dev/02 §2.10.1).

export interface PrivateEntryReads {
	/** True when the member authored a private note, moment or touchpoint. */
	hasPrivateEntry(memberId: string): Promise<boolean>;
}
