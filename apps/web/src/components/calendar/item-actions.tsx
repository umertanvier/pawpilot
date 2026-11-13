'use client';
import { Check, Clock, SkipForward, Undo2 } from 'lucide-react';
import { NOT_LOGGED_EXPLAINER, type CalendarItemDto } from '@pawpilot/shared';
import { useNow } from '@/lib/use-now';
import { Button } from '../ui/button';
import { useOccurrenceAction } from '../health/bits';

const OPEN = new Set(['scheduled', 'notified', 'acknowledged', 'unanswered', 'overdue']);

/** The buttons for one reminder moment: done / skip / snooze / undo. */
export function ItemActions({
  item,
  onDone,
  compact,
}: {
  item: CalendarItemDto;
  onDone: () => void;
  compact?: boolean;
}) {
  const { act, isBusy, error } = useOccurrenceAction(onDone);
  const now = useNow();
  if (!item.reminderId || !item.canComplete || item.kind === 'appointment') return null;
  const r = item.reminderId;
  const at = item.start;
  const open = OPEN.has(item.status);
  const startsSoon = new Date(at).getTime() <= now + 2 * 3600_000;
  const past = new Date(at).getTime() <= now;
  const doneWord = item.kind === 'medication' ? 'Given' : 'Done';
  const size = 'sm' as const;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {open && startsSoon && (
          <>
            <Button
              size={size}
              loading={isBusy(r, at, 'complete')}
              icon={<Check className="size-4" aria-hidden />}
              onClick={() => act(r, at, 'complete')}
            >
              {doneWord}
            </Button>
            <Button
              size={size}
              variant="secondary"
              loading={isBusy(r, at, 'skip')}
              icon={<SkipForward className="size-4" aria-hidden />}
              onClick={() => act(r, at, 'skip')}
            >
              Skip
            </Button>
            {past && !compact && (
              <>
                <Button
                  size={size}
                  variant="ghost"
                  loading={isBusy(r, at, 'snooze')}
                  icon={<Clock className="size-4" aria-hidden />}
                  onClick={() => act(r, at, 'snooze', { snoozeMinutes: 15 })}
                >
                  In 15 min
                </Button>
                <Button
                  size={size}
                  variant="ghost"
                  onClick={() => act(r, at, 'snooze', { snoozeMinutes: 60 })}
                >
                  In 1 hour
                </Button>
              </>
            )}
          </>
        )}
        {!open && (item.status === 'completed' || item.status === 'skipped') && (
          <Button
            size={size}
            variant="ghost"
            loading={isBusy(r, at, 'reopen')}
            icon={<Undo2 className="size-4" aria-hidden />}
            onClick={() => act(r, at, 'reopen')}
          >
            Undo
          </Button>
        )}
      </div>
      {item.status === 'unanswered' && !compact && (
        <p className="text-sm text-muted">{NOT_LOGGED_EXPLAINER}</p>
      )}
      {error && (
        <p className="text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
