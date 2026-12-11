import Link from "next/link";

import ResetPasswordForm from "@/components/admin/ResetPasswordForm";
import { resolveResetToken } from "@/lib/admin-reset";

export const dynamic = "force-dynamic";

export default async function AdminResetPasswordPage({
  params,
}: {
  // params is a Promise in Next 16.
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const decoded = decodeURIComponent(token);
  const user = await resolveResetToken(decoded);

  return (
    <div className="flex flex-1 items-center justify-center px-6 py-24">
      <div className="w-full max-w-sm border border-[var(--border)] p-8">
        <span className="section-label">Fulfillment</span>
        <h1 className="!text-3xl mt-2 text-[var(--text-primary)]">
          {user ? "Choose a new password" : "This link isn\u2019t working"}
        </h1>

        {user ? (
          <ResetPasswordForm token={decoded} email={user.email} />
        ) : (
          <>
            <p className="mt-6 text-sm leading-relaxed text-[var(--text-body)]">
              It has expired or was already used. Reset links work once, for 30 minutes.
            </p>
            <Link href="/admin/forgot" className="btn-primary mt-6 block w-full text-center">
              Send a new link
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
