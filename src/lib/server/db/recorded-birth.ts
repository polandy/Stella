import { contact } from './schema';
import { profileBirth } from './profile-birth';

/** The birth date on record (docs/dev/02 §2.13.2): the profile's day, else its estimate. No row counts any more (ADR-152). */
export const recordedBirth = profileBirth.birthDate;

/** What `birthOf` reads, for a query over `contact`. */
export const birthColumns = {
	recordedBirth,
	birthDatePrecision: profileBirth.birthDatePrecision,
	birthYearEstimate: contact.birthYearEstimate
};
