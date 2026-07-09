import { redirect } from 'next/navigation';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { signOut } from '@/features/auth/actions';
import { ModeToggle } from '@/components/shared/mode-toggle';
import { EnvBadge } from '@/components/shared/env-badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export default async function DashboardPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Middleware already guards this route; this is a defensive fallback.
  if (!user) redirect('/login');

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">DidIApply</h1>
            <EnvBadge />
          </div>
          <p className="text-sm text-muted-foreground">Signed in as {user.email}</p>
        </div>
        <div className="flex items-center gap-2">
          <ModeToggle />
          <form action={signOut}>
            <Button type="submit" variant="outline">
              Sign out
            </Button>
          </form>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Your board is coming next</CardTitle>
          <CardDescription>
            The Kanban board (Spec 04) lands in Phase 4. Foundation, auth, and the data model are in
            place.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Next up: the parse-job API (Phase 3), then the Kanban board and job detail dialog.
        </CardContent>
      </Card>
    </main>
  );
}
