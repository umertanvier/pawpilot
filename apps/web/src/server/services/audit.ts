import 'server-only';
import type { Tx } from '../db';

/**
 * Write an audit entry inside the current transaction via the database's pp_audit()
 * function (which records the real caller and refuses secrets in details).
 */
export async function audit(
  tx: Tx,
  householdId: string | null,
  action: string,
  entityType: string,
  entityId: string | null = null,
  petId: string | null = null,
  details: Record<string, unknown> = {},
): Promise<void> {
  await tx`select public.pp_audit(${householdId}, ${action}, ${entityType}, ${entityId}, ${petId}, ${tx.json(details as never)})`;
}
