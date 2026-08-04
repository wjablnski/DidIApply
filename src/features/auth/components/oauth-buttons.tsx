'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';

import { signInWithOAuthProvider, type OAuthActionState } from '@/features/auth/actions';
import { Button } from '@/components/ui/button';

const initialState: OAuthActionState = {};

/**
 * Google's "G" mark and GitHub's Octicon — inline SVG so the icon carries no
 * network request and each theme-agnostic path can be filled without
 * fighting the design system's dark-mode inversion of raster assets.
 *
 * These are the one deliberate exception to "tokens, never raw hex" (Spec 31
 * §5): the multi-colour Google mark is only itself if `#4285F4` etc. render
 * verbatim, since a provider's brand guidelines are a licensing constraint
 * this codebase doesn't get to reinterpret through the token system.
 */
function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.56c2.08-1.92 3.28-4.74 3.28-8.1z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.77c-.99.66-2.25 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.85A10.99 10.99 0 0 0 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.85z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.05l3.66 2.85C6.71 7.3 9.14 5.38 12 5.38z"
        fill="#EA4335"
      />
    </svg>
  );
}

function GithubIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true" fill="currentColor">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.27-.01-1.17-.02-2.12-3.2.7-3.87-1.36-3.87-1.36-.53-1.33-1.29-1.69-1.29-1.69-1.05-.72.08-.7.08-.7 1.17.08 1.78 1.2 1.78 1.2 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.47.11-3.06 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.77.11 3.06.74.81 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.2.68.8.56C20.21 21.38 23.5 17.08 23.5 12 23.5 5.65 18.35.5 12 .5z" />
    </svg>
  );
}

function OAuthButton({
  provider,
  label,
  icon,
}: {
  provider: 'google' | 'github';
  label: string;
  icon: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(signInWithOAuthProvider, initialState);

  return (
    <form action={formAction}>
      <input type="hidden" name="provider" value={provider} />
      <Button type="submit" variant="outline" className="w-full gap-2" disabled={pending}>
        {icon}
        {label}
      </Button>
      {state.error ? (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

export function OAuthButtons() {
  const t = useTranslations('auth');

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <OAuthButton
          provider="google"
          label={t('oauth.continueWithGoogle')}
          icon={<GoogleIcon />}
        />
        <OAuthButton
          provider="github"
          label={t('oauth.continueWithGithub')}
          icon={<GithubIcon />}
        />
      </div>
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-border" aria-hidden="true" />
        <span className="text-xs text-muted-foreground">{t('oauth.divider')}</span>
        <div className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>
    </div>
  );
}
