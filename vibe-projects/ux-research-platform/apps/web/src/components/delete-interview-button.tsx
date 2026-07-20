'use client';

type Props = {
  interviewId: string;
};

export function DeleteInterviewButton({ interviewId }: Props) {
  const handleClick = async () => {
    const ok = confirm(
      "Delete this interview? This will also remove its transcript and highlights. This cannot be undone."
    );
    if (!ok) return;

    const res = await fetch(`/api/v1/interviews/${interviewId}/delete`, {
      method: "POST"
    });

    if (!res.ok) {
      alert("Something went wrong while deleting the interview. Please try again.");
      return;
    }

    if (typeof window !== "undefined") {
      window.history.back();
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className="rounded-full border border-red-500/70 px-3 py-1 text-xs font-medium text-red-300 hover:bg-red-500/10"
    >
      Delete interview
    </button>
  );
}

