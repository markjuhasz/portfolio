"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@web/components/ui/button";

type Props = {
  spaceId: string;
  projectId: string;
};

export function SynthesisNewDocumentButton({ spaceId, projectId }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const onClick = async () => {
    setPending(true);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Untitled executive memo" })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(typeof err?.error === "string" ? err.error : "Could not create document");
      }
      const doc = (await res.json()) as { id: string };
      router.push(
        `/spaces/${spaceId}/projects/${projectId}/outcomes/synthesis/${doc.id}`
      );
      router.refresh();
    } catch (e) {
      console.error(e);
    } finally {
      setPending(false);
    }
  };

  return (
    <Button
      type="button"
      variant="default"
      size="sm"
      className="h-9"
      disabled={pending}
      onClick={onClick}
    >
      {pending ? "Creating…" : "New document"}
    </Button>
  );
}
