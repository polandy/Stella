/** How long a receipt is kept: a device offline longer than this may resend a command, and it is then applied again. */
export const RECEIPT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
