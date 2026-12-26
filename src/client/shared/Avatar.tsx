export function Avatar({ name, photo, size = 44 }: { name: string; photo: string | null; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.42 };
  return photo
    ? <img className="avatar" style={style} src={`/media/uploads/${photo}`} alt="" />
    : <span className="avatar" style={style} aria-hidden="true">{Array.from(name)[0]?.toUpperCase() ?? '?'}</span>;
}
