import { redirect } from 'next/navigation';

/**
 * Deep link to a job's detail dialog (Spec 04 §2). We render the dialog over the
 * board, so this route forwards to the board with the job pre-selected.
 */
export default async function JobDeepLinkPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/dashboard?job=${encodeURIComponent(id)}`);
}
