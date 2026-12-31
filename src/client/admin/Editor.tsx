import { useEffect, useRef, useState } from 'react';
import { NOBODY, type AdminView, type FaceAdjust, type Question } from '../../shared/types';
import { useRun } from './api';
import { loadImage, shrinkPhoto } from './photo';
import { SMASH_SIZE, drawSmash } from './smash';

export function Editor({ view }: { view: AdminView }) {
  const [at, setAt] = useState<[number, number]>([0, 0]);
  const q = view.quiz.rounds[at[0]].questions[at[1]];
  return (
    <>
      <section className="card">
        <label className="stack">Question to edit
          <select value={`${at[0]}:${at[1]}`} onChange={(e) => setAt(e.target.value.split(':').map(Number) as [number, number])}>
            {view.quiz.rounds.map((r, ri) => <optgroup key={r.id} label={r.title}>
              {r.questions.map((x, i) => <option key={x.id} value={`${ri}:${i}`}>{i + 1}. {x.about ? `[${x.about}] ` : ''}{x.text}{x.kind === 'smash' ? ` (${x.parts.map((p) => p.options[p.correct]).join(' + ')})` : ''}</option>)}
            </optgroup>)}
          </select>
        </label>
      </section>
      <Form key={q.id} question={q} at={at} people={view.quiz.people} />
    </>
  );
}

function Form({ question, at, people }: { question: Question; at: [number, number]; people: string[] }) {
  const run = useRun();
  const [q, setQ] = useState<Question>(() => structuredClone(question));
  const [message, setMessage] = useState('');
  const change = (patch: Partial<Question>) => { setQ((old) => ({ ...old, ...patch })); setMessage(''); };
  const setPart = (pi: number, patch: Partial<Question['parts'][number]>) => change({ parts: q.parts.map((p, i) => (i === pi ? { ...p, ...patch } : p)) });

  const upload = async (file: File) => {
    try {
      const r = await run({ type: 'upload', kind: 'question', dataUrl: await shrinkPhoto(file, 1400) });
      if (r.ok) change({ image: r.name, faces: undefined });
    } catch (e) { setMessage((e as Error).message); }
  };
  const save = async () => {
    const r = await run({ type: 'saveQuestion', roundIndex: at[0], questionIndex: at[1], question: q });
    setMessage(r.ok ? 'Saved.' : r.error ?? 'Not saved.');
  };

  return (
    <section className="card form">
      <label>Question<textarea rows={2} value={q.text} onChange={(e) => change({ text: e.target.value })} /></label>
      <div className="parts">
        {q.parts.map((p, pi) => (
          <fieldset key={pi}><legend>{p.label || 'Options'} (select the correct one)</legend>
            {p.options.map((o, i) => (
              <div className="line" key={i}>
                <input type="radio" name={`c${pi}`} aria-label={`Option ${i + 1} is correct`} checked={p.correct === i} onChange={() => setPart(pi, { correct: i })} />
                <input aria-label={`Option ${i + 1}`} value={o} onChange={(e) => setPart(pi, { options: p.options.map((x, xi) => (xi === i ? e.target.value : x)) })} />
              </div>
            ))}
            <label className="line"><input type="radio" name={`c${pi}`} checked={p.correct === NOBODY} onChange={() => setPart(pi, { correct: NOBODY })} /> None of these: only the Nobody knows paddle scores</label>
          </fieldset>
        ))}
      </div>
      {people.length > 0 && (
        <label>Who is it about? They sit it out
          <select value={q.about ?? ''} onChange={(e) => change({ about: e.target.value || undefined })}>
            <option value="">Nobody</option>{people.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
      )}
      <label className="short">Timer in seconds<input type="number" min="5" max="300" value={q.seconds} onChange={(e) => change({ seconds: Number(e.target.value) })} /></label>
      {q.music && <div className="parts">
        <label>Song<input value={q.music.title} onChange={(e) => change({ music: { ...q.music!, title: e.target.value } })} /></label>
        <label>Artist<input value={q.music.artist} onChange={(e) => change({ music: { ...q.music!, artist: e.target.value } })} /></label>
      </div>}
      <label>Shown with the answer (optional)<input value={q.explain ?? ''} onChange={(e) => change({ explain: e.target.value || undefined })} /></label>
      <label>Note for you, never shown on phones<input value={q.hostNote ?? ''} onChange={(e) => change({ hostNote: e.target.value || undefined })} /></label>
      <div className="picture">
        {q.image && <img src={`/media/images/${q.image}`} alt="Current picture" />}
        <div className="line wrap">
          <label className="btn small file">{q.image ? 'Replace picture' : 'Add picture'}<input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} /></label>
          {q.image && <button className="btn small" onClick={() => change({ image: undefined })}>Remove picture</button>}
        </div>
      </div>
      {q.kind === 'smash' && <SmashBuilder q={q} onBuilt={(image, faces) => change({ image, faces })} />}
      <div className="line"><button className="btn brass" onClick={() => void save()}>Save question</button><span role="status">{message}</span></div>
    </section>
  );
}

const BLANK: FaceAdjust = { src: '', zoom: 1, x: 0, y: 0 };

function SmashBuilder({ q, onBuilt }: { q: Question; onBuilt: (image: string, faces: Question['faces']) => void }) {
  const run = useRun();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [faces, setFaces] = useState<[FaceAdjust, FaceAdjust]>([q.faces?.left ?? BLANK, q.faces?.right ?? BLANK]);
  const [images, setImages] = useState<(HTMLImageElement | null)[]>([null, null]);
  const [note, setNote] = useState('');
  const drag = useRef<{ side: 0 | 1; x: number; y: number } | null>(null);
  const [left, right] = [faces[0].src, faces[1].src];

  useEffect(() => {
    let live = true;
    void Promise.all([left, right].map((s) => (s ? loadImage(`/media/faces/${s}`).catch(() => null) : null))).then((r) => { if (live) setImages(r); });
    return () => { live = false; };
  }, [left, right]);
  useEffect(() => { drawSmash(canvas.current!.getContext('2d')!, [[images[0], faces[0]], [images[1], faces[1]]]); }, [images, faces]);

  const set = (side: number, patch: (f: FaceAdjust) => Partial<FaceAdjust>) =>
    setFaces((old) => old.map((f, i) => (i === side ? { ...f, ...patch(f) } : f)) as [FaceAdjust, FaceAdjust]);
  const pick = async (side: number, file: File) => {
    try {
      const r = await run({ type: 'upload', kind: 'face', dataUrl: await shrinkPhoto(file, 1400) });
      if (r.ok) set(side, () => ({ ...BLANK, src: r.name! }));
    } catch (e) { setNote((e as Error).message); }
  };
  const build = async () => {
    const r = await run({ type: 'upload', kind: 'question', dataUrl: canvas.current!.toDataURL('image/jpeg', 0.88) });
    if (r.ok) { onBuilt(r.name!, { left: faces[0], right: faces[1] }); setNote('Picture made. Save the question to keep it.'); }
  };
  return (
    <fieldset className="smash"><legend>Facesmash builder</legend>
      <p className="muted">Drag each half to line up the eyes and mouth.</p>
      <canvas ref={canvas} width={SMASH_SIZE} height={SMASH_SIZE}
        onPointerDown={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          drag.current = { side: e.clientX - b.left < b.width / 2 ? 0 : 1, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const w = e.currentTarget.getBoundingClientRect().width;
          const dx = (e.clientX - d.x) / w, dy = (e.clientY - d.y) / w;
          drag.current = { ...d, x: e.clientX, y: e.clientY };
          set(d.side, (f) => ({ x: f.x + dx, y: f.y + dy }));
        }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
      <div className="parts">
        {(['Left', 'Right'] as const).map((label, side) => (
          <div key={label} className="side">
            <label className="btn small file">{label} photo<input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pick(side, f); }} /></label>
            {([['zoom', 'Zoom', 1, 8], ['x', 'Left and right', -4, 4], ['y', 'Up and down', -4, 4]] as const).map(([k, text, min, max]) => (
              <label key={k}>{text}<input type="range" min={min} max={max} step="0.01" value={faces[side][k]} disabled={!faces[side].src} onChange={(e) => { const v = Number(e.target.value); set(side, () => ({ [k]: v })); }} /></label>
            ))}
          </div>
        ))}
      </div>
      <div className="line"><button className="btn" disabled={!images[0] || !images[1]} onClick={() => void build()}>Use this picture</button><span role="status">{note}</span></div>
    </fieldset>
  );
}
