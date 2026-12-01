import { ShieldCheck } from 'lucide-react';
import { signInWithGitHub, signOutAction } from '@/app/auth-actions';
import { Wordmark } from '@/components/run/brand';
import { ThemeToggle } from '@/components/theme-toggle';

function GitHubIcon() {
  return (
    <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

interface SignInScreenProps {
  configured: boolean;
  denied: boolean;
  failed: boolean;
  signedInAs: string | null;
}

export function SignInScreen({ configured, denied, failed, signedInAs }: SignInScreenProps) {
  return (
    <div className="min-h-screen flex flex-col">
      <div className="flex justify-end p-5">
        <ThemeToggle />
      </div>
      <main className="flex-1 flex items-center justify-center px-6 pb-16">
        <div className="w-full max-w-[420px] flex flex-col gap-8">
          <div className="flex flex-col gap-4">
            <Wordmark size="lg" />
            <h1 className="font-display text-[34px] leading-tight font-semibold tracking-[-0.01em]">Sign in to run Orion</h1>
            <p className="text-muted-foreground leading-relaxed">
              Runs spend real model credits, so Orion is limited to approved GitHub accounts.
            </p>
          </div>

          {denied && (
            <div role="alert" className="p-4 rounded-xl border border-bad-border bg-bad-bg text-bad-fg text-sm leading-relaxed flex flex-col gap-3">
              <span>
                {signedInAs ? <>@{signedInAs} is </> : 'That GitHub account is '}
                not on this Orion&apos;s access list. Ask the owner to add you, or sign in with a different account.
              </span>
              {signedInAs && (
                <form action={signOutAction}>
                  <button type="submit" className="underline underline-offset-2 font-medium">
                    Sign out
                  </button>
                </form>
              )}
            </div>
          )}
          {failed && !denied && (
            <div role="alert" className="p-4 rounded-xl border border-bad-border bg-bad-bg text-bad-fg text-sm">
              Sign-in didn&apos;t complete. Please try again.
            </div>
          )}

          {configured ? (
            <form action={signInWithGitHub}>
              <button
                type="submit"
                className="w-full h-12 rounded-xl bg-foreground text-background font-semibold text-[15px] flex items-center justify-center gap-2.5 hover:opacity-90 transition"
              >
                <GitHubIcon />
                Continue with GitHub
              </button>
            </form>
          ) : (
            <div className="p-4 rounded-xl border border-warn-border bg-warn-bg text-warn-fg text-sm leading-relaxed">
              Sign-in isn&apos;t set up yet. Set <code className="font-mono">AUTH_SECRET</code>,{' '}
              <code className="font-mono">AUTH_GITHUB_ID</code>, <code className="font-mono">AUTH_GITHUB_SECRET</code> and{' '}
              <code className="font-mono">ORION_ALLOWED_USERS</code> (see SETUP_GUIDE.md).
            </div>
          )}

          <p className="flex items-start gap-2 text-[13px] text-orion-dim leading-relaxed">
            <ShieldCheck className="size-4 mt-0.5 shrink-0" aria-hidden="true" />
            Orion only reads your public GitHub profile (username, name, avatar, email) to check access. No repository access.
          </p>
        </div>
      </main>
    </div>
  );
}
