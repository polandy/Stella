import { eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { DescriptionFormStore } from '../domain/household/description-form';
import { household } from './schema';
import type * as schema from './schema';

// Drizzle adapter for the DescriptionFormStore port.
export function createDrizzleHouseholdRepository(
	db: BunSQLiteDatabase<typeof schema>
): DescriptionFormStore {
	return {
		async descriptionFormOf(householdId: string) {
			const row = db
				.select({ form: household.descriptionForm })
				.from(household)
				.where(eq(household.id, householdId))
				.get();
			return row?.form ?? null;
		},

		async saveDescriptionForm(householdId: string, form: string | null) {
			db.update(household)
				.set({ descriptionForm: form })
				.where(eq(household.id, householdId))
				.run();
		}
	};
}
