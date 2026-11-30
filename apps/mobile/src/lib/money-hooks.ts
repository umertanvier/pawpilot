import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { PetDto } from '@pawpilot/shared';
import { errorMessage } from './api';
import { useAuth } from './auth';
import { moneyAccess } from './money';
import { petsApi } from './pets';

/** Loads data whenever the screen comes into focus, along with the household's money access. */
export function useMoneyScreen<T>(load: (pets: PetDto[]) => Promise<T>, deps: unknown[] = []) {
  const { me } = useAuth();
  const [pets, setPets] = useState<PetDto[] | null>(null);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const p = await petsApi.list();
      setPets(p);
      setData(await load(p));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  return {
    access: pets && me ? moneyAccess(me, pets) : null,
    me,
    pets,
    data,
    setData,
    error,
    setError,
    reload,
  };
}
