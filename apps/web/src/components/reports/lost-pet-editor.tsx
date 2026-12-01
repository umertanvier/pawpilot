'use client';
import { Download, Link2 } from 'lucide-react';
import { useState } from 'react';
import { lostPackUpdateSchema, type LostPackDto } from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useNow } from '@/lib/use-now';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { CheckboxField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { ReportContentView } from './report-view';
import { DownloadLink, ReportShareDialog } from './share-dialog';

export function LostPetEditor({ initial, timezone }: { initial: LostPackDto; timezone: string }) {
  const [pack, setPack] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [sharing, setSharing] = useState(false);
  const { submit, pending, fieldErrors, formError } = useSubmit(lostPackUpdateSchema, (input) =>
    apiFetch<LostPackDto>(`/pets/${pack.petId}/lost-pet`, { method: 'PATCH', body: input }),
  );
  const reload = async () => setPack(await apiFetch<LostPackDto>(`/pets/${pack.petId}/lost-pet`));
  const nowMs = useNow();
  const active = pack.shareLinks.filter(
    (l) => !l.revokedAt && new Date(l.expiresAt).getTime() > nowMs,
  );

  return (
    <div className="flex flex-col gap-6">
      <Alert tone="warning" title="Act quickly">
        Also call your microchip registry, local shelters and animal control, and check with
        neighbors. PawPilot doesn’t track pets’ locations.
      </Alert>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        {pack.canEdit ? (
          <Card>
            <CardHeader
              title="Details"
              description="Only what you choose appears on the flyer and link."
            />
            <form
              noValidate
              className="flex flex-col gap-4"
              onSubmit={async (e) => {
                e.preventDefault();
                setSaved(false);
                const f = new FormData(e.currentTarget);
                const r = await submit({
                  lastSeen: String(f.get('lastSeen') ?? ''),
                  identifyingInfo: String(f.get('identifyingInfo') ?? ''),
                  extraContact: String(f.get('extraContact') ?? ''),
                  showMicrochip: f.get('showMicrochip') === 'on',
                  showOwnerPhone: f.get('showOwnerPhone') === 'on',
                  showOwnerEmail: f.get('showOwnerEmail') === 'on',
                  showEmergencyContacts: f.get('showEmergencyContacts') === 'on',
                });
                if (r) {
                  setPack(r);
                  setSaved(true);
                }
              }}
            >
              {formError && <Alert tone="danger">{formError.message}</Alert>}
              {saved && <Alert tone="success">Saved. The flyer is up to date.</Alert>}
              <TextField
                label="Where and when last seen"
                name="lastSeen"
                defaultValue={pack.lastSeen ?? ''}
                maxLength={300}
                placeholder="Elm Park near the pond, Tuesday around 6 pm"
                error={fieldErrors.lastSeen}
              />
              <TextAreaField
                label="How to recognize them"
                name="identifyingInfo"
                defaultValue={pack.identifyingInfo ?? ''}
                maxLength={1000}
                hint="Collar, markings, behavior (shy, friendly, don’t chase)."
                error={fieldErrors.identifyingInfo}
              />
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-1 text-[15px] font-semibold text-ink">
                  Show on the flyer
                </legend>
                <CheckboxField
                  name="showOwnerPhone"
                  defaultChecked={pack.showOwnerPhone}
                  label="My phone number"
                />
                <CheckboxField
                  name="showOwnerEmail"
                  defaultChecked={pack.showOwnerEmail}
                  label="My email address"
                />
                <CheckboxField
                  name="showEmergencyContacts"
                  defaultChecked={pack.showEmergencyContacts}
                  label="Emergency contacts from the Emergency Pet Card"
                />
                <CheckboxField
                  name="showMicrochip"
                  defaultChecked={pack.showMicrochip}
                  label="The microchip number (otherwise just “Microchipped”)"
                />
              </fieldset>
              <TextField
                label="Another way to reach you (optional)"
                name="extraContact"
                defaultValue={pack.extraContact ?? ''}
                maxLength={120}
                placeholder="Text Sam at 555-0101"
                error={fieldErrors.extraContact}
              />
              <div className="flex justify-end">
                <Button type="submit" loading={pending}>
                  Save
                </Button>
              </div>
            </form>
          </Card>
        ) : (
          <Alert tone="info">
            Only people allowed to edit {pack.petName}’s records can change this pack.
          </Alert>
        )}
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <DownloadLink href={`/api/v1/pets/${pack.petId}/lost-pet/file`}>
              <Download className="size-4" aria-hidden /> Download flyer (PDF)
            </DownloadLink>
            {pack.canShare && (
              <Button
                variant="secondary"
                onClick={() => setSharing(true)}
                icon={<Link2 className="size-4" aria-hidden />}
              >
                {active.length ? `Links (${active.length} on)` : 'Make a link to post'}
              </Button>
            )}
          </div>
          <Card>
            <ReportContentView content={pack.content} />
          </Card>
        </div>
      </div>
      {sharing && (
        <ReportShareDialog
          title="Link to post publicly"
          description="A page anyone with the link can open — for neighborhood groups, social media or posters with a QR code."
          createPath={`/pets/${pack.petId}/lost-pet/share`}
          links={pack.shareLinks}
          timezone={timezone}
          defaultDays="30"
          downloadsLabel="Let people download the flyer"
          warning={
            <Alert tone="warning" title="Before you post">
              The page shows {pack.petName}’s photo and the contact details you chose to anyone who
              has the link. We’ll ask for your password first. Turn the link off when {pack.petName}{' '}
              is home.
            </Alert>
          }
          onClose={() => setSharing(false)}
          onChanged={() => void reload()}
        />
      )}
    </div>
  );
}
