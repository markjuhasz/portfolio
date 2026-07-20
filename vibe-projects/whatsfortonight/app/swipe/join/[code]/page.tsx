'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';

export default function JoinSwipeSessionPage() {
  const params = useParams();
  const router = useRouter();
  const code = params.code as string;
  const [loading, setLoading] = useState(false);
  const [session, setSession] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (code) {
      loadSession();
    }
  }, [code]);

  const loadSession = async () => {
    try {
      const response = await fetch(`/api/swipe-sessions/by-code/${code}`, {
        credentials: 'include',
      });
      if (!response.ok) {
        setError('Session not found');
        return;
      }
      const { session } = await response.json();
      setSession(session);
    } catch (err) {
      setError('Failed to load session');
    }
  };

  const handleJoin = async () => {
    if (!session) return;

    setLoading(true);
    try {
      const response = await fetch(`/api/swipe-sessions/${session.id}/join`, {
        method: 'POST',
        credentials: 'include',
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to join session');
      }

      router.push(`/swipe/${session.id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to join session');
    } finally {
      setLoading(false);
    }
  };

  if (error && !session) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="bg-white rounded-lg p-8 max-w-md w-full text-center">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">Session Not Found</h2>
          <p className="text-gray-600 mb-6">{error}</p>
          <button
            onClick={() => router.push('/swipe/create')}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
          >
            Create New Session
          </button>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-gray-700" role="status" aria-live="polite">Loading...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="bg-white rounded-lg p-8 max-w-md w-full">
        <h1 className="text-3xl font-bold text-gray-900 mb-6 text-center">
          Join Swiping Session
        </h1>
        <div className="bg-blue-50 border-2 border-blue-200 rounded-lg p-4 mb-6 text-center">
          <p className="text-sm text-gray-700 mb-2">Session Code</p>
          <p className="text-3xl font-bold text-blue-800 tracking-wider" aria-label={`Session code: ${code.toUpperCase()}`}>{code.toUpperCase()}</p>
        </div>
        {error && (
          <div 
            className="bg-red-50 border-2 border-red-300 rounded-lg p-3 mb-4 text-red-800 text-sm"
            role="alert"
            aria-live="polite"
          >
            <strong className="font-semibold">Error: </strong>{error}
          </div>
        )}
        <button
          onClick={handleJoin}
          disabled={loading}
          className="w-full bg-blue-600 text-white py-3 rounded-lg font-medium hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 transition-colors disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-gray-400"
          aria-busy={loading}
        >
          {loading ? 'Joining...' : 'Join Session'}
        </button>
      </div>
    </div>
  );
}

