'use client';
import { Pencil, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { convertWeight, formatDateUS, weightInputSchema, type WeightDto } from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { SelectField, TextField } from '../ui/field';

/** Weight history with a simple trend line drawn from real entries only. */
export function WeightSection({
  petId,
  weights,
  unit,
  canEdit,
  today,
}: {
  petId: string;
  weights: WeightDto[];
  unit: 'lb' | 'kg';
  canEdit: boolean;
  today: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<WeightDto | null>(null);
  const [formKey, setFormKey] = useState(0);
  const { submit, pending, fieldErrors, formError } = useSubmit(weightInputSchema, (input) =>
    editing
      ? apiFetch(`/weights/${editing.id}`, { method: 'PATCH', body: input })
      : apiFetch(`/pets/${petId}/weights`, { body: input }),
  );
  const points = [...weights]
    .reverse()
    .map((w) => ({ date: w.measuredOn, v: convertWeight(w.weight, w.unit, unit) }));

  return (
    <div className="flex flex-col gap-5">
      {points.length >= 2 && <Trend points={points} unit={unit} />}
      {weights.length === 0 ? (
        <p className="text-[15px] text-muted">No weights recorded yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {weights.slice(0, 12).map((w) => (
            <li key={w.id} className="flex items-center gap-3 py-2.5">
              <span className="w-28 text-[15px] text-muted tabular">
                {formatDateUS(w.measuredOn)}
              </span>
              <span className="flex-1 text-[15px] font-semibold text-ink tabular">
                {convertWeight(w.weight, w.unit, unit)} {unit}
                {w.notes && <span className="ml-2 font-normal text-muted">· {w.notes}</span>}
              </span>
              {canEdit && (
                <>
                  <button
                    type="button"
                    className="grid size-10 place-items-center rounded-md hover:bg-surface-muted"
                    aria-label={`Edit weight from ${formatDateUS(w.measuredOn)}`}
                    onClick={() => {
                      setEditing(w);
                      setFormKey((k) => k + 1);
                    }}
                  >
                    <Pencil className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="grid size-10 place-items-center rounded-md hover:bg-surface-muted"
                    aria-label={`Delete weight from ${formatDateUS(w.measuredOn)}`}
                    onClick={async () => {
                      await apiFetch(`/weights/${w.id}`, { method: 'DELETE' }).catch(() => {});
                      router.refresh();
                    }}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <form
          key={formKey}
          noValidate
          className="grid grid-cols-2 gap-3 rounded-lg bg-surface-muted p-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const ok = await submit({
              measuredOn: String(f.get('measuredOn')),
              weight: Number(f.get('weight')),
              unit: String(f.get('unit')),
              notes: String(f.get('notes') ?? '') || null,
            });
            if (ok) {
              setEditing(null);
              setFormKey((k) => k + 1);
              router.refresh();
            }
          }}
        >
          {formError && (
            <div className="col-span-2">
              <Alert tone="danger">{formError.message}</Alert>
            </div>
          )}
          <div className="col-span-2">
            <TextField
              label="Date"
              name="measuredOn"
              type="date"
              max={today}
              defaultValue={editing?.measuredOn ?? today}
              error={fieldErrors.measuredOn}
            />
          </div>
          <TextField
            label="Weight"
            name="weight"
            type="number"
            step="0.1"
            min={0}
            inputMode="decimal"
            defaultValue={editing ? String(editing.weight) : ''}
            error={fieldErrors.weight}
          />
          <SelectField label="Unit" name="unit" defaultValue={editing?.unit ?? unit}>
            <option value="lb">lb</option>
            <option value="kg">kg</option>
          </SelectField>
          <input type="hidden" name="notes" defaultValue={editing?.notes ?? ''} />
          <div className="col-span-2 flex gap-2">
            <Button type="submit" loading={pending}>
              {editing ? 'Save' : 'Add weight'}
            </Button>
            {editing && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setEditing(null);
                  setFormKey((k) => k + 1);
                }}
              >
                Cancel
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

function Trend({ points, unit }: { points: { date: string; v: number }[]; unit: string }) {
  const W = 560,
    H = 120,
    P = 8;
  const vs = points.map((p) => p.v);
  const min = Math.min(...vs),
    max = Math.max(...vs);
  const span = max - min || 1;
  const xy = points.map(
    (p, i) =>
      [
        P + (i * (W - 2 * P)) / (points.length - 1),
        H - P - ((p.v - min) / span) * (H - 2 * P),
      ] as const,
  );
  const first = points[0]!,
    last = points[points.length - 1]!;
  return (
    <figure>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-28 w-full"
        role="img"
        aria-label={`Weight went from ${first.v} ${unit} on ${formatDateUS(first.date)} to ${last.v} ${unit} on ${formatDateUS(last.date)}.`}
      >
        <polyline
          points={xy.map((p) => p.join(',')).join(' ')}
          fill="none"
          stroke="var(--pp-primary)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {xy.map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={3.5}
            fill="var(--pp-surface)"
            stroke="var(--pp-primary)"
            strokeWidth={2}
          />
        ))}
      </svg>
      <figcaption className="flex justify-between text-xs text-muted tabular">
        <span>
          {formatDateUS(first.date)} · {first.v} {unit}
        </span>
        <span>
          {formatDateUS(last.date)} · {last.v} {unit}
        </span>
      </figcaption>
    </figure>
  );
}
