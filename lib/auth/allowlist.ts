/**
 * Who may use Orion. Fail-closed: an empty or missing list lets nobody in.
 *
 * ORION_ALLOWED_USERS is a comma/space separated list of GitHub usernames
 * and/or email addresses, e.g. "octocat, me@example.com".
 */
export function parseAllowlist(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? '')
      .split(/[\s,]+/)
      .map((s) => s.trim().toLowerCase().replace(/^@/, ''))
      .filter(Boolean),
  );
}

export function isAllowed(
  user: { login?: string | null; email?: string | null } | null | undefined,
  raw: string | undefined = process.env.ORION_ALLOWED_USERS,
): boolean {
  if (!user) return false;
  const list = parseAllowlist(raw);
  if (list.size === 0) return false;
  const login = user.login?.toLowerCase();
  const email = user.email?.toLowerCase();
  return Boolean((login && list.has(login)) || (email && list.has(email)));
}

/**
 * Local development only: skip GitHub sign-in so the UI can be worked on
 * without an OAuth app. Ignored in production builds, whatever the env says.
 */
export function authBypassed(): boolean {
  return process.env.NODE_ENV === 'development' && process.env.ORION_AUTH_DISABLED === '1';
}
