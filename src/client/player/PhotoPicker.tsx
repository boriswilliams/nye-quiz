import { useState } from 'react';
import { shrinkPhoto } from '../shared/photo';

/** Uses the phone's own camera app, because in-page camera access needs HTTPS. */
export function PhotoPicker({ onPhoto, disabled }: { onPhoto: (dataUrl: string) => void; disabled?: boolean }) {
  const [error, setError] = useState('');
  const pick = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setError('');
    try { onPhoto(await shrinkPhoto(file)); } catch (e) { setError((e as Error).message); }
  };
  return (
    <>
      <div className="photo-buttons">
        <label className={`btn ${disabled ? 'off' : ''}`}>Take a photo
          <input type="file" accept="image/*" capture="user" disabled={disabled} onChange={(e) => void pick(e.currentTarget)} />
        </label>
        <label className={`btn plain ${disabled ? 'off' : ''}`}>Choose a photo
          <input type="file" accept="image/*" disabled={disabled} onChange={(e) => void pick(e.currentTarget)} />
        </label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
