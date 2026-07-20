import type { Metadata } from "next";
import { requireCaseStudiesAccess } from "@/lib/auth/case-studies";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function ProtectedCaseStudiesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireCaseStudiesAccess();
  return children;
}
