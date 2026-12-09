import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Mail, ShieldCheck } from 'lucide-react';
import { APP_NAME } from '@/lib/app-config';

export const metadata: Metadata = {
  title: `Delete account — ${APP_NAME}`,
  description: `Request deletion of your ${APP_NAME} account and personal data.`,
};

const CONTACT_EMAIL = process.env.NEXT_PUBLIC_PRIVACY_EMAIL || 'support@arkasodhara.tech';

export default function DeleteAccountPage() {
  return (
    <main className="min-h-[100dvh] bg-background text-foreground px-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto max-w-3xl py-10 sm:py-14">
        <Link
          href="/login"
          className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to sign in
        </Link>

        <h1 className="text-3xl font-bold tracking-tight">Delete your account</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {APP_NAME} accounts are managed by your organisation. You can request deletion of your
          account and personal data at any time.
        </p>

        <div className="mt-8 space-y-6">
          <section className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-primary" />
              <h2 className="text-lg font-semibold">How to request deletion</h2>
            </div>
            <ol className="mt-3 list-decimal space-y-2 pl-6 text-sm leading-6 text-muted-foreground">
              <li>
                Send an email from the address registered on your {APP_NAME} account to{' '}
                <a className="font-medium text-foreground underline" href={`mailto:${CONTACT_EMAIL}?subject=Delete%20my%20Arkasodhara%20Tracker%20account`}>
                  {CONTACT_EMAIL}
                </a>
                .
              </li>
              <li>
                Use the subject <strong className="text-foreground">“Delete my Arkasodhara Tracker account”</strong>.
              </li>
              <li>
                Include your full name and the email address used for the account. We may reply to
                verify that the request comes from the account owner.
              </li>
            </ol>
            <p className="mt-3 text-sm text-muted-foreground">
              We process verified requests within 7 days.
            </p>
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <h2 className="text-lg font-semibold">What is deleted</h2>
            </div>
            <ul className="mt-3 list-disc space-y-2 pl-6 text-sm leading-6 text-muted-foreground">
              <li>Your account, profile, name, email, avatar and login credentials.</li>
              <li>Your team and project memberships.</li>
              <li>Your push notification subscriptions, personal access tokens and sessions.</li>
            </ul>
            <p className="mt-3 text-sm text-muted-foreground">
              Work you created inside a team (tasks, comments, documents, uploaded files) belongs to
              that team’s workspace and may remain visible to other members. Ask your team admin if
              you also need that content removed.
            </p>
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="text-lg font-semibold">Retention</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Deleted account data is removed from active systems immediately after verification.
              Encrypted backups may retain it for up to 30 days before rotation. We may keep limited
              records where required by law or to resolve disputes.
            </p>
          </section>

          <p className="text-sm text-muted-foreground">
            For details about how data is handled, see the{' '}
            <Link href="/privacy" className="text-foreground underline">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </div>
    </main>
  );
}
