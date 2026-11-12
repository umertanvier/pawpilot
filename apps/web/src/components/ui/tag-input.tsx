'use client';
import { X } from 'lucide-react';
import { useId, useState } from 'react';

/** Accessible list editor: type a value and press Enter (or comma) to add it. */
export function TagInput({
  label,
  value,
  onChange,
  hint,
  error,
  placeholder,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  hint?: string;
  error?: string;
  placeholder?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim().replace(/,$/, '').trim();
    if (v && !value.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...value, v]);
    setDraft('');
  };
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
      </label>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={`${label} list`}>
          {value.map((t) => (
            <li
              key={t}
              className="inline-flex items-center gap-1 rounded-full bg-peach px-3 py-1 text-sm font-medium text-ink"
            >
              {t}
              <button
                type="button"
                onClick={() => onChange(value.filter((x) => x !== t))}
                className="grid size-6 place-items-center rounded-full hover:bg-surface"
                aria-label={`Remove ${t}`}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          id={id}
          value={draft}
          placeholder={placeholder}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) =>
            e.target.value.endsWith(',')
              ? (setDraft(e.target.value), setTimeout(add))
              : setDraft(e.target.value)
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
          className="min-h-12 w-full rounded-md border border-line bg-surface px-3.5 text-base text-ink"
        />
        <button
          type="button"
          onClick={add}
          className="min-h-12 shrink-0 rounded-md border border-line bg-surface px-4 text-[15px] font-semibold text-ink hover:bg-surface-muted"
        >
          Add
        </button>
      </div>
      {hint && !error && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
