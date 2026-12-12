'use client';

import { useEffect, useState, useTransition } from 'react';
import { CircleDotIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';

import type { BoardJob } from '@/types/job';
import type { JobEvent, JobNote } from '@/types/timeline';
import { buildTimeline, eventMessageKey, hasHistory } from '@/features/jobs/lib/timeline';
import { addNote, deleteNote, loadTimeline, updateNote } from '@/features/jobs/timeline-actions';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useNow } from './board-context';

/**
 * A job's history and notes (Spec 13 §5).
 *
 * Loaded when the dialog opens rather than with the board: the board renders
 * every card, and fetching every card's history to show one would be a query per
 * job for data nobody is looking at.
 *
 * **Events are not editable; notes are.** The database enforces that — there is
 * no update policy on `job_events` — and the UI must not offer an affordance the
 * database will refuse.
 */
export function TimelinePanel({ job }: { job: BoardJob }) {
  const t = useTranslations('job.timeline');
  const tStatus = useTranslations('board.status');
  const format = useFormatter();
  const now = useNow();

  const [events, setEvents] = useState<JobEvent[]>([]);
  const [notes, setNotes] = useState<JobNote[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    void loadTimeline(job.id).then((res) => {
      // The dialog can be closed, or another job selected, before this resolves —
      // writing then would show one job's history under another's title.
      if (cancelled) return;
      if (res.events) setEvents(res.events);
      if (res.notes) setNotes(res.notes);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [job.id]);

  function refresh() {
    void loadTimeline(job.id).then((res) => {
      if (res.events) setEvents(res.events);
      if (res.notes) setNotes(res.notes);
    });
  }

  function submitNote() {
    const body = draft.trim();
    if (body === '') return;
    startTransition(async () => {
      const res = await addNote(job.id, body);
      if (res.error) {
        toast.error(t('noteError'));
        return;
      }
      setDraft('');
      toast.success(t('noteAdded'));
      refresh();
    });
  }

  function saveEdit() {
    if (!editing || editing.body.trim() === '') return;
    startTransition(async () => {
      const res = await updateNote(editing.id, editing.body.trim());
      if (res.error) {
        toast.error(t('noteError'));
        return;
      }
      setEditing(null);
      toast.success(t('noteSaved'));
      refresh();
    });
  }

  function removeNote(id: string) {
    startTransition(async () => {
      const res = await deleteNote(id);
      if (res.error) {
        toast.error(t('noteError'));
        return;
      }
      toast.success(t('noteDeleted'));
      refresh();
    });
  }

  const entries = buildTimeline(events, notes);

  /** "3 days ago", localized — `now` comes from the server, never the clock. */
  const relative = (at: string) => {
    const parsed = Date.parse(at);
    return Number.isNaN(parsed) ? '' : format.relativeTime(new Date(parsed), now);
  };

  return (
    <div className="rounded-lg border p-3">
      <span className="text-sm font-medium">{t('title')}</span>

      <div className="mt-3 grid gap-2">
        <Textarea
          rows={2}
          value={draft}
          placeholder={t('notePlaceholder')}
          aria-label={t('addNote')}
          onChange={(e) => setDraft(e.target.value)}
        />
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="outline"
            disabled={pending || draft.trim() === ''}
            onClick={submitNote}
          >
            {pending ? t('adding') : t('addNote')}
          </Button>
        </div>
      </div>

      {loaded && !hasHistory(events, notes) ? (
        <p className="mt-3 text-xs text-muted-foreground">{t('empty')}</p>
      ) : null}

      <ul className="mt-3 grid gap-3">
        {entries.map((entry) => (
          <li key={entry.id} className="flex gap-2 text-sm">
            <CircleDotIcon
              className={
                entry.kind === 'note'
                  ? 'mt-0.5 size-3.5 text-primary'
                  : 'mt-0.5 size-3.5 text-muted-foreground'
              }
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              {entry.kind === 'event' ? (
                <p>
                  {t(`event.${eventMessageKey(entry.event)}`, {
                    from: entry.event.from_status ? tStatus(entry.event.from_status) : '',
                    to: entry.event.to_status ? tStatus(entry.event.to_status) : '',
                  })}
                  {entry.event.automatic ? (
                    <span className="block text-xs text-muted-foreground">
                      {t('automatic')}
                    </span>
                  ) : null}
                </p>
              ) : editing?.id === entry.id ? (
                <div className="grid gap-2">
                  <Textarea
                    rows={3}
                    value={editing.body}
                    aria-label={t('editNote')}
                    onChange={(e) => setEditing({ id: entry.id, body: e.target.value })}
                  />
                  <div className="flex gap-2">
                    <Button size="sm" disabled={pending} onClick={saveEdit}>
                      {t('saveNote')}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                      {t('cancelNote')}
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="break-words whitespace-pre-wrap">{entry.note.body}</p>
              )}

              <p className="mt-0.5 text-xs text-muted-foreground">
                {relative(entry.at)}
                {entry.kind === 'note' && entry.note.updated_at !== entry.note.created_at
                  ? ` · ${t('edited')}`
                  : ''}
              </p>
            </div>

            {/* Only notes get controls. Events are immutable in the database, so
                offering an edit button would be offering something that fails. */}
            {entry.kind === 'note' && editing?.id !== entry.id ? (
              <div className="flex shrink-0 gap-0.5">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('editNote')}
                  onClick={() => setEditing({ id: entry.id, body: entry.note.body })}
                >
                  <PencilIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-destructive"
                  aria-label={t('deleteNote')}
                  onClick={() => removeNote(entry.id)}
                >
                  <Trash2Icon />
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
