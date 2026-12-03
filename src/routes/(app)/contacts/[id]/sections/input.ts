import type { Remover, Viewer } from '#lib/server/access/visibility.js';
import type { AuthUser } from '#lib/server/auth/accounts.js';
import type { getContact } from '#lib/server/domain/contacts/contacts.js';
import type { PersonViewContext } from '../person-view';
import type { PersonRead } from '../read-person-page';

type Contact = NonNullable<Awaited<ReturnType<typeof getContact>>>;

/** What every section's load part is built from: the eager reads, who asks, and whose page it is. */
export interface SectionInput {
	read: PersonRead;
	ctx: PersonViewContext;
	contact: Contact;
	/** Who owns the person, for what the viewer may do on their page. */
	person: { householdId: string; ownerId: string; visibility: Contact['visibility'] };
	viewer: Viewer;
	user: AuthUser;
	remover: Remover;
}
