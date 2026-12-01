import NextAuth from 'next-auth';
import GitHub from 'next-auth/providers/github';
import { authBypassed, isAllowed } from '@/lib/auth/allowlist';

declare module 'next-auth' {
  interface Session {
    user: {
      name?: string | null;
      email?: string | null;
      image?: string | null;
      login?: string | null;
    };
  }
}

/**
 * GitHub sign-in, JWT sessions (no database). Only users on
 * ORION_ALLOWED_USERS can sign in; everyone else gets "Access denied".
 *
 * Env: AUTH_SECRET, AUTH_GITHUB_ID, AUTH_GITHUB_SECRET, ORION_ALLOWED_USERS.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [GitHub],
  session: { strategy: 'jwt', maxAge: 7 * 24 * 60 * 60 },
  pages: { signIn: '/', error: '/' },
  callbacks: {
    signIn({ profile }) {
      return isAllowed({
        login: typeof profile?.login === 'string' ? profile.login : null,
        email: typeof profile?.email === 'string' ? profile.email : null,
      });
    },
    jwt({ token, profile }) {
      if (profile && typeof profile.login === 'string') token.login = profile.login;
      return token;
    },
    session({ session, token }) {
      session.user.login = typeof token.login === 'string' ? token.login : null;
      return session;
    },
  },
});

export interface OrionUser {
  name: string | null;
  login: string | null;
  email: string | null;
  image: string | null;
}

/**
 * The signed-in, allowlisted user, or null. Re-checks the allowlist on every
 * call so removing someone from ORION_ALLOWED_USERS takes effect immediately,
 * not only when their session expires.
 */
export async function currentUser(): Promise<OrionUser | null> {
  if (authBypassed()) return { name: 'Local dev', login: 'local-dev', email: null, image: null };
  const session = await auth();
  const user = session?.user;
  if (!user || !isAllowed(user)) return null;
  return { name: user.name ?? null, login: user.login ?? null, email: user.email ?? null, image: user.image ?? null };
}
