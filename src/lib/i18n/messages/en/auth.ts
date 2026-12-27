// Sign-in, first-run setup and the auth shell (docs/dev/02 §2.1).

export const auth = {
	'auth.signIn': 'Sign in',
	'auth.signInTitle': 'Sign in · Stella',
	'auth.signInWithSso': 'Sign in with SSO',
	'auth.or': 'or',
	'auth.email': 'Email',
	'auth.password': 'Password',
	'auth.signedOut': 'You have been signed out.',
	'auth.sessionEnded.notSaved': 'Not saved: you are signed out. Sign in, then save again.',
	'auth.sessionEnded.signIn': 'Sign in',
	'auth.signInAsDemo': 'Sign in as demo user',
	'auth.demoHint': (p: { email: string }) => `Demo data is on (SEED_DEMO). ${p.email}`,
	'auth.invalidInput': 'Please enter a valid email and password.',
	'auth.invalidCredentials': 'Invalid email or password.',
	'auth.tooManyAttempts': 'Too many failed attempts. Please wait a few minutes and try again.',
	'auth.sso.failed': 'Single sign-on failed. Please try again.',
	'auth.sso.notAuthorized': 'Your account is not permitted to sign in here.',
	'auth.sso.removed': 'Your access to this household was removed. Ask one of its admins.',
	'auth.sso.noAccount': 'No account exists for you yet. Ask an admin to invite you.',
	// Said once, after an SSO sign-in took over an existing account (docs/dev/02 §2.1.2).
	'auth.sso.linked':
		'You now sign in with SSO. Any old password, signed-in device, API token or calendar link of this account was removed.',
	'auth.invite.title': 'Join · Stella',
	'auth.invite.heading': 'Join the household',
	'auth.invite.intro': 'You have been invited. Create your account to join.',
	'auth.invite.submit': 'Create account',
	'auth.invite.unusable': 'This invitation can no longer be used. Ask an admin for a new link.',
	'auth.invite.emailTaken': 'An account with this email already exists.',
	'auth.invite.unusableHeading': 'This link does not work',
	'auth.invite.expired': 'This invitation has expired. Ask an admin for a new link.',
	'auth.invite.used': 'This invitation has already been used.',
	'auth.invite.unknown':
		'This invitation does not exist or was revoked. Ask an admin for a new link.',
	'auth.invite.toSignIn': 'Go to sign in',
	'auth.shell.tagline': 'The people in your life, remembered — together.',
	'auth.shell.blurb':
		'One quiet place for what a family knows about the people around it. Written down once, kept by all of you, seen by nobody else.',
	'auth.shell.footer': 'Self-hosted · your hardware · no telemetry',
	'auth.setup.title': 'Set up · Stella',
	'auth.setup.heading': 'Welcome to Stella',
	'auth.setup.intro': 'Create your household and admin account to get started.',
	'auth.setup.householdName': 'Household name',
	'auth.setup.yourName': 'Your name',
	'auth.setup.submit': 'Create household',
	'auth.setup.needHousehold': 'Please name your household.',
	'auth.setup.needName': 'Please enter your name.',
	'auth.setup.needEmail': 'Please enter a valid email.',
	'auth.setup.needPassword': 'Use at least 8 characters.',
	'auth.setup.passwordTooLong': 'Use at most 128 characters.',
	'auth.setup.invalidInput': 'Invalid input.',
	'auth.setup.setupToken': 'Setup token',
	'auth.setup.badToken': 'The setup token is missing or wrong.',
	'auth.setup.alreadyDone': 'Setup has already been completed.'
};

/** The key set every translation of this area has to provide. */
export type AuthMessages = typeof auth;
