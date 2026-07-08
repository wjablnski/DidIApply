import { redirect } from 'next/navigation';

/**
 * The app has no marketing landing page yet. Send visitors to the dashboard;
 * middleware redirects unauthenticated users to `/login`.
 */
export default function Home() {
  redirect('/dashboard');
}
