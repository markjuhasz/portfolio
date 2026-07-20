import { Sidebar } from "@/components/layout/Sidebar";

export function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Sidebar />
      <div className="relative min-h-screen">{children}</div>
    </>
  );
}
