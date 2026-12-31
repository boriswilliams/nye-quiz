/** A coloured circle with the first letter of the name. */
export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">{Array.from(name)[0]?.toUpperCase() ?? '?'}</span>;
}
