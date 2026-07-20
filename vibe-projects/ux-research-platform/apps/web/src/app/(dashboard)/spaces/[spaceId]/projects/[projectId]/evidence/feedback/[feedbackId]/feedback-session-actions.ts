"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@web/lib/prisma";
import { deleteEmbeddingsByHighlightId } from "@db/rag";

export async function renameFeedbackItem(formData: FormData) {
  const feedbackItemId = formData.get("feedbackItemId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  const title = (formData.get("title") as string)?.trim() || null;
  if (!feedbackItemId || !spaceId || !projectId) return;

  await prisma.feedbackItem.update({
    where: { id: feedbackItemId, projectId },
    data: { title }
  });

  revalidatePath(
    `/spaces/${spaceId}/projects/${projectId}/evidence/feedback/${feedbackItemId}`
  );
}

export async function updateFeedbackSummary(formData: FormData) {
  const feedbackItemId = formData.get("feedbackItemId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  const summaryText = (formData.get("summaryText") as string)?.trim() ?? "";
  if (!feedbackItemId || !spaceId || !projectId) return;

  await prisma.feedbackItem.update({
    where: { id: feedbackItemId, projectId },
    data: { summaryText: summaryText || null }
  });

  revalidatePath(
    `/spaces/${spaceId}/projects/${projectId}/evidence/feedback/${feedbackItemId}`
  );
}

export async function addFeedbackHighlight(formData: FormData) {
  const feedbackItemId = formData.get("feedbackItemId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  const quoteText = (formData.get("quoteText") as string)?.trim();
  if (!feedbackItemId || !spaceId || !projectId || !quoteText) return;

  const row = await prisma.feedbackItem.findFirst({
    where: { id: feedbackItemId, projectId },
    select: { id: true, projectId: true, redactedBodyText: true }
  });
  if (!row || !row.projectId) return;

  const hay = row.redactedBodyText;
  const idx = hay.indexOf(quoteText);

  await prisma.highlight.create({
    data: {
      projectId: row.projectId,
      feedbackItemId: row.id,
      quoteText,
      normalizedText: quoteText,
      startCharIndex: idx >= 0 ? idx : null,
      endCharIndex: idx >= 0 ? idx + quoteText.length : null
    }
  });

  revalidatePath(
    `/spaces/${spaceId}/projects/${projectId}/evidence/feedback/${feedbackItemId}`
  );
}

export async function deleteFeedbackHighlight(formData: FormData) {
  const highlightId = formData.get("highlightId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  const feedbackItemId = formData.get("feedbackItemId") as string;
  if (!highlightId || !spaceId || !projectId || !feedbackItemId) return;

  const highlight = await prisma.highlight.findFirst({
    where: {
      id: highlightId,
      feedbackItemId,
      projectId
    }
  });
  if (!highlight) return;

  await deleteEmbeddingsByHighlightId(prisma, highlightId);

  await prisma.highlight.delete({
    where: { id: highlightId }
  });

  revalidatePath(
    `/spaces/${spaceId}/projects/${projectId}/evidence/feedback/${feedbackItemId}`
  );
}

export async function deleteFeedbackAnalysisChunk(formData: FormData) {
  const chunkId = formData.get("chunkId") as string;
  const spaceId = formData.get("spaceId") as string;
  const projectId = formData.get("projectId") as string;
  const feedbackItemId = formData.get("feedbackItemId") as string;
  if (!chunkId || !spaceId || !projectId || !feedbackItemId) return;

  const chunk = await prisma.analysisChunk.findFirst({
    where: { id: chunkId, feedbackItemId, projectId }
  });
  if (!chunk) return;

  await prisma.analysisChunk.delete({
    where: { id: chunkId }
  });

  revalidatePath(
    `/spaces/${spaceId}/projects/${projectId}/evidence/feedback/${feedbackItemId}`
  );
}
