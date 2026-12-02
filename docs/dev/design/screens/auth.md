## 5.5.9 Sign-in and setup

### Intent

Get in. The same shell greets a returning member and the first person setting Stella up.

### Rules

- One split shell for sign-in and first-run setup: the brand and one line of promise on a
  sunken panel, the form beside it.
- On a phone the panel shrinks to a header, so the form comes first.
- Sign-in offers **Sign in with SSO** (Authelia) and, if enabled, a local email/password form.
- The demo login sits under them while `SEED_DEMO` is on.
- Setup shows one extra **Setup token** password field above the household name only while the
  operator set `SETUP_TOKEN`; without it the form is unchanged.
- Too many failed sign-ins (or wrong setup tokens) show one plain sentence in the form's error
  slot and nothing else changes; the answer is HTTP 429 with `Retry-After`.

### Why

On a phone the form is what the reader came for, so the brand gives way to it.
