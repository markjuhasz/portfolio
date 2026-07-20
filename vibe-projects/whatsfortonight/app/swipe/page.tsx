'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function SwipePage() {
  const router = useRouter();
  const [showJoin, setShowJoin] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    setCreating(true);
    setError(null);
    
    try {
      const response = await fetch('/api/swipe-sessions', {
        method: 'POST',
        credentials: 'include',
      });

      if (!response.ok) {
        let errorMessage = 'Failed to create session';
        let errorDetails = '';
        
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorMessage;
          errorDetails = errorData.details ? `\n\nDetails: ${errorData.details}` : '';
        } catch (parseError) {
          // If response isn't JSON, try to get text
          const text = await response.text().catch(() => '');
          if (text) {
            errorMessage = text;
          }
        }

        // Provide more helpful error messages based on status code
        if (response.status === 401) {
          errorMessage = 'You must be logged in to create a session. Please log in and try again.';
        } else if (response.status === 500) {
          errorMessage = `Server error: ${errorMessage}${errorDetails}`;
        }

        throw new Error(errorMessage);
      }

      const data = await response.json();
      
      if (!data.session || !data.session_code) {
        throw new Error('Invalid response from server');
      }

      const { session } = data;
      
      // Redirect immediately to swipe interface
      router.push(`/swipe/${session.id}`);
    } catch (error) {
      console.error('Error creating session:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to create session. Please try again.';
      setError(errorMessage);
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="bg-white rounded-lg p-8 max-w-md w-full">
        <h1 className="text-3xl font-bold text-gray-900 mb-8 text-center">
          Swipe Sessions
        </h1>
        
        {error && (
          <div 
            className="mb-4 bg-red-50 border-2 border-red-300 rounded-lg p-3 text-red-800 text-sm"
            role="alert"
            aria-live="polite"
          >
            <strong className="font-semibold">Error: </strong>{error}
          </div>
        )}
        
        <div className="space-y-4">
          <button
            onClick={handleCreate}
            disabled={creating}
            className="w-full bg-blue-600 text-white py-3 rounded-lg font-medium hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 transition-colors disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-gray-400"
            aria-busy={creating}
          >
            {creating ? 'Creating...' : 'Create Session'}
          </button>
          
          <button
            onClick={() => setShowJoin(!showJoin)}
            className="w-full bg-green-600 text-white py-3 rounded-lg font-medium hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-600 focus:ring-offset-2 transition-colors"
          >
            {showJoin ? 'Hide Join Options' : 'Join Session'}
          </button>
        </div>

        {showJoin && (
          <JoinSessionInterface />
        )}
      </div>
    </div>
  );
}

function JoinSessionInterface() {
  const router = useRouter();
  const [activeSessions, setActiveSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load active sessions on mount
  useEffect(() => {
    loadActiveSessions();
  }, []);

  const loadActiveSessions = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/swipe-sessions/active', {
        credentials: 'include',
      });
      if (response.ok) {
        const data = await response.json();
        setActiveSessions(data.sessions || []);
      }
    } catch (err) {
      console.error('Error loading active sessions:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;

    setJoining(true);
    setError(null);
    
    try {
      // First, get session by code
      const sessionResponse = await fetch(
        `/api/swipe-sessions/by-code/${code.trim().toUpperCase()}`,
        { credentials: 'include' }
      );
      if (!sessionResponse.ok) {
        const errorData = await sessionResponse.json().catch(() => ({ error: 'Failed to join session' }));
        setError(errorData.error || (sessionResponse.status === 401 ? 'You must be logged in to join a session. Please log in and try again.' : 'Session not found. Please check the code and try again.'));
        setJoining(false);
        return;
      }

      const { session } = await sessionResponse.json();
      
      // Join the session
      const joinResponse = await fetch(`/api/swipe-sessions/${session.id}/join`, {
        method: 'POST',
      });

      if (!joinResponse.ok) {
        const errorData = await joinResponse.json();
        setError(errorData.error || 'Failed to join session');
        setJoining(false);
        return;
      }

      // Redirect to swipe interface
      router.push(`/swipe/${session.id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to join session');
      setJoining(false);
    }
  };

  const handleJoinSession = async (sessionId: string) => {
    setJoining(true);
    setError(null);
    
    try {
      const response = await fetch(`/api/swipe-sessions/${sessionId}/join`, {
        method: 'POST',
        credentials: 'include',
      });

      if (!response.ok) {
        const errorData = await response.json();
        setError(errorData.error || 'Failed to join session');
        setJoining(false);
        return;
      }

      router.push(`/swipe/${sessionId}`);
    } catch (err: any) {
      setError(err.message || 'Failed to join session');
      setJoining(false);
    }
  };

  return (
    <div className="mt-6 space-y-4">
      {error && (
        <div 
          className="bg-red-50 border-2 border-red-300 rounded-lg p-3 text-red-800 text-sm"
          role="alert"
          aria-live="polite"
        >
          <strong className="font-semibold">Error: </strong>{error}
        </div>
      )}

      {/* Active Sessions List */}
      {loading ? (
        <div className="text-center py-4 text-gray-700" role="status" aria-live="polite">
          Loading active sessions...
        </div>
      ) : activeSessions.length > 0 ? (
        <div>
          <h2 className="text-lg font-semibold text-gray-900 mb-3">Active Sessions</h2>
          <div className="space-y-2 mb-4">
            {activeSessions.map((session) => (
              <div
                key={session.id}
                className="bg-gray-50 border border-gray-200 rounded-lg p-4 flex items-center justify-between"
              >
                <div>
                  <p className="font-medium text-gray-900">Code: {session.session_code}</p>
                  <p className="text-sm text-gray-600">
                    Created {new Date(session.created_at).toLocaleDateString()}
                  </p>
                </div>
                <button
                  onClick={() => handleJoinSession(session.id)}
                  disabled={joining}
                  className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-600 focus:ring-offset-2 transition-colors disabled:opacity-60 disabled:cursor-not-allowed text-sm font-medium"
                >
                  Join
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Code Entry */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 mb-3">
          {activeSessions.length > 0 ? 'Or enter a code:' : 'Enter Session Code'}
        </h2>
        <form onSubmit={handleJoinByCode} className="space-y-3">
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Enter 6-character code"
            maxLength={6}
            className="w-full px-4 py-2 border-2 border-gray-400 rounded-lg text-gray-900 placeholder:text-gray-500 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors text-center text-2xl font-bold tracking-wider uppercase"
            aria-label="Session code"
          />
          <button
            type="submit"
            disabled={joining || !code.trim()}
            className="w-full bg-green-600 text-white py-3 rounded-lg font-medium hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-600 focus:ring-offset-2 transition-colors disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-gray-400"
            aria-busy={joining}
          >
            {joining ? 'Joining...' : 'Join by Code'}
          </button>
        </form>
      </div>
    </div>
  );
}

