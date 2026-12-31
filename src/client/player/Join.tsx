import { useRef, useState, type FormEvent } from 'react';
import { MAX_NAME } from '../../shared/types';
import { post } from './session';

export function Join({ onJoined, notice }: { onJoined: (token: string) => void; notice: string }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice);
  // Stays the same across retries, so a dropped reply can't join you twice.
  const joinId = useRef(`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Enter a name.');
    setBusy(true);
    setError('');
    try { onJoined((await post<{ token: string }>('/api/join', { name, joinId: joinId.current })).token); }
    catch (err) { setError((err as Error).message); setBusy(false); }
  };

  return (
    <main className="screen join">
      <h1 className="logo">Pub Quiz</h1>
      <form className="mat" onSubmit={submit}>
        <label className="field">Pick a name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME} autoComplete="off" autoCapitalize="words" enterKeyHint="done" />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn big" disabled={busy}>{busy ? 'Joining…' : 'Join the quiz'}</button>
      </form>
    </main>
  );
}
