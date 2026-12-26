import { useRef, useState, type FormEvent } from 'react';
import { MAX_NAME, MAX_TEAM_SIZE } from '../../shared/types';
import { PhotoPicker } from './PhotoPicker';
import { post } from './session';

export function Join({ onJoined, notice }: { onJoined: (token: string) => void; notice: string }) {
  const [name, setName] = useState('');
  const [size, setSize] = useState(4);
  const [photo, setPhoto] = useState<string | null>(null);
  const [noPhoto, setNoPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice);
  // Stays the same across retries, so a dropped reply can't create the team twice.
  const joinId = useRef(`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Enter a team name.');
    if (!photo && !noPhoto) return setError('Add a team picture.');
    setBusy(true);
    setError('');
    try { onJoined((await post<{ token: string }>('/api/join', { name, size, photo, joinId: joinId.current })).token); }
    catch (err) { setError((err as Error).message); setBusy(false); }
  };

  return (
    <main className="screen join">
      <h1 className="logo">Pub Quiz</h1>
      <form className="mat" onSubmit={submit}>
        <label className="field">Team name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME} autoComplete="off" autoCapitalize="words" enterKeyHint="done" />
        </label>
        <fieldset className="field">
          <legend>How many of you?</legend>
          <div className="sizes">
            {Array.from({ length: MAX_TEAM_SIZE }, (_, i) => i + 1).map((n) => (
              <button type="button" key={n} aria-pressed={size === n} onClick={() => setSize(n)}>{n}</button>
            ))}
          </div>
        </fieldset>
        <div className="field">Team picture
          {photo && <img className="preview" src={photo} alt="Your team" />}
          <PhotoPicker onPhoto={(p) => { setPhoto(p); setError(''); }} disabled={busy} />
          {!photo && <label className="check"><input type="checkbox" checked={noPhoto} onChange={(e) => setNoPhoto(e.target.checked)} />Join without a picture</label>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn big" disabled={busy}>{busy ? 'Joining…' : 'Join the quiz'}</button>
      </form>
    </main>
  );
}
