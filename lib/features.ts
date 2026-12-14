/**
 * Switches for parts of the app that are built but not in use.
 *
 * Inviting a Guardian by code is off: the "Invite" button in Settings is hidden. Everything behind
 * it (the code routes, the join screen, the Guardian side) is untouched, so setting
 * NEXT_PUBLIC_GUARDIAN_INVITE=1 at build time brings it back.
 */
export const GUARDIAN_INVITE = process.env.NEXT_PUBLIC_GUARDIAN_INVITE === "1";
