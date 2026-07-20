import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { isCaseStudiesAuthenticated } from "@/lib/auth/case-studies";
import { LoginForm } from "./LoginForm";

export const metadata = {
  title: "Case studies — Login",
  robots: { index: false, follow: false },
};

export default async function CaseStudiesLoginPage() {
  if (!env.ENABLE_CASE_STUDIES_AUTH) {
    redirect("/case-studies/rms");
  }

  if (await isCaseStudiesAuthenticated()) {
    redirect("/case-studies/rms");
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-sm rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-8">
        <h1 className="font-serif text-2xl text-[var(--text)]">Case studies</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Enter the password to view protected work.
        </p>
        <LoginForm />
      </div>
    </main>
  );
}
