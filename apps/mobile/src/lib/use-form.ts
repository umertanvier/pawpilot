import { useCallback, useState } from 'react';
import { ZodError, type ZodType } from 'zod';
import { fieldErrors as zodFieldErrors } from '@pawpilot/shared';
import { ApiError, errorMessage } from './api';

/** Small form helper: shared Zod validation first, then the action; maps server field errors. */
export function useForm<V extends Record<string, unknown>>(initial: V) {
  const [values, setValues] = useState<V>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const set = useCallback(
    <K extends keyof V>(key: K, value: V[K]) => setValues((v) => ({ ...v, [key]: value })),
    [],
  );

  const submit = useCallback(
    async <I, O>(
      schema: ZodType<I> | null,
      action: (input: I) => Promise<O>,
    ): Promise<O | undefined> => {
      setErrors({});
      setFormError(null);
      let input: I;
      try {
        input = schema ? schema.parse(values) : (values as unknown as I);
      } catch (e) {
        if (e instanceof ZodError) setErrors(zodFieldErrors(e));
        return undefined;
      }
      setPending(true);
      try {
        return await action(input);
      } catch (e) {
        if (e instanceof ZodError) setErrors(zodFieldErrors(e));
        else if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields);
        else setFormError(errorMessage(e));
        return undefined;
      } finally {
        setPending(false);
      }
    },
    [values],
  );

  return { values, set, errors, formError, setFormError, pending, submit };
}
