import type { LayoutServerLoad } from './$types';

// At the root so the sign-in screens speak the request's language too (docs/dev/02 §2.19).

export const load: LayoutServerLoad = ({ locals }) => ({ locale: locals.locale });
