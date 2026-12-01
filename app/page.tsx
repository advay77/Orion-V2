import { auth, currentUser } from '@/auth';
import { OrionIDE } from '@/components/orion-ide';
import { SignInScreen } from '@/components/auth/sign-in-screen';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await currentUser();
  if (user) return <OrionIDE user={user} />;

  const { error } = await searchParams;
  const session = await auth().catch(() => null);
  const configured = Boolean(process.env.AUTH_SECRET && process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET);

  return (
    <SignInScreen
      configured={configured}
      // Signed in to GitHub but not (or no longer) on the allowlist, or the sign-in callback refused.
      denied={Boolean(session?.user) || error === 'AccessDenied'}
      signedInAs={session?.user?.login ?? session?.user?.email ?? null}
      failed={Boolean(error) && error !== 'AccessDenied'}
    />
  );
}
