'use client';
import { US_TIMEZONES } from '@pawpilot/shared';
import { SelectField } from '../ui/field';

export function TimezoneSelect({
  name = 'timezone',
  defaultValue,
  error,
}: {
  name?: string;
  defaultValue: string;
  error?: string;
}) {
  const known = US_TIMEZONES.some((t) => t.id === defaultValue);
  return (
    <SelectField
      label="Time zone"
      name={name}
      defaultValue={defaultValue}
      error={error}
      hint="Reminders arrive at the right local time, including daylight saving changes."
    >
      {!known && <option value={defaultValue}>{defaultValue.replace(/_/g, ' ')}</option>}
      {US_TIMEZONES.map((t) => (
        <option key={t.id} value={t.id}>
          {t.label}
        </option>
      ))}
    </SelectField>
  );
}
