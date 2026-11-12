import type { Metadata } from 'next';
import { ProfileForm } from '@/components/app/settings-forms';
import { SettingsPage } from '@/components/app/settings-page';
import { ImageUploader } from '@/components/pets/photo-uploader';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const { me } = await requirePageUser();
  const initials = (me.displayName || me.fullName || me.email)
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <SettingsPage
      title="Profile"
      description="How you appear to your household, and your local settings."
    >
      <section aria-labelledby="photo-title" className="flex flex-wrap items-center gap-5">
        <h2 id="photo-title" className="sr-only">
          Profile photo
        </h2>
        {me.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- private, auth-checked image route
          <img
            src={me.avatarUrl}
            alt="Your profile photo"
            width={80}
            height={80}
            className="size-20 rounded-full object-cover"
          />
        ) : (
          <div
            aria-hidden
            className="flex size-20 items-center justify-center rounded-full bg-peach text-2xl font-bold text-primary-strong"
          >
            {initials}
          </div>
        )}
        <ImageUploader
          endpoint="/api/v1/me/photo"
          hasPhoto={Boolean(me.avatarUrl)}
          inputId="profile-photo"
          chooseLabel="Choose a profile photo"
        />
      </section>
      <ProfileForm me={me} />
    </SettingsPage>
  );
}
