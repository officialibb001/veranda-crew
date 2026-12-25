
export function Pass({ title, line, serial, tag, seed = 1, rows = [] }: { title: string; line: string; serial: string; tag?: string; seed?: number; rows?: [string, string][] }) {
  return <div className="pass"><div className="front">
    <svg viewBox="0 0 300 110" aria-hidden>{Array.from({ length: 9 }, (_, i) => <circle key={i} cx={(seed * 53 + i * 71) % 300} cy={(seed * 31 + i * 47) % 110} r={12 + (seed * 7 + i * 13) % 34} fill="#fff" opacity={.07 + (i % 4) * .05} />)}
      <path d={"M0 " + (60 + seed % 30) + " Q75 " + (seed * 13 % 100) + " 150 62 T300 " + (30 + seed * 7 % 60)} stroke="var(--spark)" strokeWidth="5" fill="none" /></svg>
    {tag && <span className="tag">{tag}</span>}<strong>{title}</strong><span>{line}</span></div>
    <div className="stub"><b>{serial}</b>{rows.map(([k, v]) => <span key={k}><small>{k}</small>{v}</span>)}</div>
  </div>;
}
