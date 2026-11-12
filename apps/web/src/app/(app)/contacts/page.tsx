import type { Metadata } from 'next';
import { ContactsManager } from '@/components/pets/contacts-manager';
import { PageHeader } from '@/components/ui/card';
import { listContacts } from '@/server/services/contacts';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Vets and contacts' };

export default async function ContactsPage() {
  const { auth, me } = await requirePageUser();
  const contacts = await listContacts(auth);
  const role = me.households[0]!.role;
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Vets and contacts"
        description="Your household’s address book. Pets link to their primary and emergency vet from here."
      />
      <ContactsManager contacts={contacts} canEdit={role === 'owner' || role === 'family'} />
    </div>
  );
}
