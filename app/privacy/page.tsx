import type { Metadata } from 'next';
import Link from 'next/link';
import { APP_NAME } from '@/lib/app-config';
import { ArrowLeft } from 'lucide-react';

export const metadata: Metadata = {
  title: `Privacy Policy — ${APP_NAME}`,
  description: `How ${APP_NAME} collects, uses and protects your data.`,
};

const CONTACT_EMAIL = process.env.NEXT_PUBLIC_PRIVACY_EMAIL || 'support@arkasodhara.tech';

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
        <Link
          href="/login"
          className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to sign in
        </Link>

        <h1 className="text-3xl font-bold tracking-tight">Privacy Policy</h1>
        <p className="mt-2 text-sm text-muted-foreground">Last updated: 8 December 2026</p>

        <div className="prose prose-sm dark:prose-invert mt-8 max-w-none space-y-6 leading-7">
          <section>
            <h2 className="text-lg font-semibold">1. About this app</h2>
            <p>
              {APP_NAME} is a project and task management application used by teams to track
              projects, workstreams, tasks, documents, assets and notifications. This policy
              explains what data the app handles and why.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold">2. Data we collect</h2>
            <ul className="list-disc space-y-1 pl-6">
              <li>
                <strong>Account data:</strong> name, email address, profile photo and role. Accounts
                are created by your organisation&apos;s administrator or through the sign-up form.
              </li>
              <li>
                <strong>Work data:</strong> projects, tasks, comments, documents, assets, status
                changes and activity history that you or your team create in the app.
              </li>
              <li>
                <strong>Uploaded files:</strong> images and documents you attach to tasks or
                projects.
              </li>
              <li>
                <strong>Push notifications:</strong> if you enable notifications, we store a browser
                push subscription and send notifications about assignments, comments and status
                changes.
              </li>
              <li>
                <strong>Technical data:</strong> basic logs such as IP address, browser type and
                error information, used to keep the service secure and working.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold">3. How we use data</h2>
            <p>
              We use this data only to provide and improve the service: to sign you in, show your
              team&apos;s work, deliver notifications, secure the app and respond to support
              requests. We do not sell personal data and we do not use it for advertising.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold">4. Storage and sharing</h2>
            <p>
              Data is stored on servers operated for your organisation and is shared only with
              members of your teams according to their permissions. We may use service providers
              for hosting, email delivery and push notifications; they process data only on our
              instructions. We may disclose data if required by law.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold">5. Retention and deletion</h2>
            <p>
              Team content is kept while your account is active and for as long as needed to operate
              the service. Administrators can remove users and content. To request deletion of your
              account or personal data, use the{' '}
              <Link className="underline" href="/delete-account">
                account deletion page
              </Link>{' '}
              or contact us at the address below; we will respond within a reasonable period and
              delete data unless we are required to keep it by law.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold">6. Children</h2>
            <p>
              The app is intended for workplace use and is not directed to children under 13. We do
              not knowingly collect data from children.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold">7. Security</h2>
            <p>
              Access is protected by authentication and role-based permissions. Data is transmitted
              over HTTPS. No method of transmission or storage is completely secure, but we take
              reasonable steps to protect your information.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold">8. Changes to this policy</h2>
            <p>
              We may update this policy from time to time. The updated version will be posted on
              this page with a new date.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold">9. Contact</h2>
            <p>
              Questions or deletion requests:{' '}
              <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
