'use client';

import { LogOut } from 'lucide-react';
import { signOutAction } from '@/app/auth-actions';
import type { OrionUser } from '@/auth';

/** Avatar + sign out. A plain form post, so it works even before JS loads. */
export function UserMenu({ user }: { user: OrionUser }) {
  const label = user.login ? `@${user.login}` : (user.name ?? 'Signed in');
  // Local dev bypass (ORION_AUTH_DISABLED, development only): there is no session to end.
  if (user.login === 'local-dev') {
    return <span className="text-[13px] text-warn-fg">Local dev · sign-in off</span>;
  }
  return (
    <form action={signOutAction} className="flex items-center gap-2">
      <span className="hidden sm:flex items-center gap-2 text-[13px] text-muted-foreground" title={label}>
        {user.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- tiny GitHub avatar; next/image would need remote config
          <img src={user.image} alt="" width={24} height={24} className="size-6 rounded-full border border-orion-hairline" />
        ) : (
          <span aria-hidden="true" className="size-6 rounded-full bg-orion-raised" />
        )}
        <span className="max-w-[120px] truncate">{label}</span>
      </span>
      <button
        type="submit"
        aria-label="Sign out"
        title="Sign out"
        className="size-10 rounded-[10px] border border-input flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-orion-elevated transition-colors"
      >
        <LogOut className="size-4" aria-hidden="true" />
      </button>
    </form>
  );
}
