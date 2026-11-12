'use client';
import { useCallback, useState } from 'react';
import { ZodError, type ZodType } from 'zod';
import { fieldErrors as zodFieldErrors } from '@pawpilot/shared';
import { ApiClientError } from './api-client';

/**
 * Form submission helper: validates with the shared schema first (instant feedback),
 * then calls the API, mapping server errors back onto fields.
 */
export function useSubmit<I, O>(schema: ZodType<I> | null, action: (input: I) => Promise<O>) {
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<ApiClientError | null>(null);

  const submit = useCallback(
    async (raw: unknown): Promise<O | undefined> => {
      setFormError(null);
      setFieldErrors({});
      let input: I;
      try {
        input = schema ? schema.parse(raw) : (raw as I);
      } catch (e) {
        if (e instanceof ZodError) setFieldErrors(zodFieldErrors(e));
        return undefined;
      }
      setPending(true);
      try {
        return await action(input);
      } catch (e) {
        if (e instanceof ApiClientError) {
          setFieldErrors(e.fields);
          if (!Object.keys(e.fields).length || e.code !== 'VALIDATION_FAILED') setFormError(e);
        } else {
          setFormError(new ApiClientError('INTERNAL', 'Something went wrong. Please try again.'));
        }
        return undefined;
      } finally {
        setPending(false);
      }
    },
    [schema, action],
  );

  return { submit, pending, fieldErrors, formError, setFormError };
}
