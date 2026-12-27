// What a device keeps belongs to one member (docs/dev/02 §2.18): another member signing in, or Stella refusing the session, empties it.

/** A page telling the worker which member is signed in. */
export const ANNOUNCE_MEMBER = 'stella:member';

export interface MemberAnnouncement {
	type: typeof ANNOUNCE_MEMBER;
	memberId: string;
}

/** The announcement a page sends for `memberId`. */
export function announceMember(memberId: string): MemberAnnouncement {
	return { type: ANNOUNCE_MEMBER, memberId };
}

/** The member id in a `message` event's data, or null when it is not an announcement; malformed messages are rejected. */
export function readAnnouncedMember(data: unknown): string | null {
	if (typeof data !== 'object' || data === null) return null;
	const message = data as Record<string, unknown>;
	if (message.type !== ANNOUNCE_MEMBER) return null;
	return typeof message.memberId === 'string' && message.memberId !== '' ? message.memberId : null;
}

/** What the worker does when `announced` signs in on a device last bound to `bound` (null: nobody, or emptied since). */
export function bindingFor(bound: string | null, announced: string): 'keep' | 'bind' | 'purge' {
	if (bound === null) return 'bind';
	return bound === announced ? 'keep' : 'purge';
}

/** Set by Stella on its own refusal, so a 401 from a login proxy in front of it is never taken for one. */
export const SESSION_REFUSED_HEADER = 'x-stella-session';
export const SESSION_REFUSED = 'refused';

/** What the verdicts below read of an answer. */
export interface MarkedAnswer {
	status: number;
	headers: Pick<Headers, 'get'>;
}

/** Whether Stella itself says the session is gone (expired, or the member removed), so nothing kept may outlive it. */
export function sessionRefused({ status, headers }: MarkedAnswer): boolean {
	return status === 401 && headers.get(SESSION_REFUSED_HEADER) === SESSION_REFUSED;
}
