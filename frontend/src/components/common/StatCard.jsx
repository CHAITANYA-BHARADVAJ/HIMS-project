export function StatCard({ label, value, note }) {
  return (
    <div className="metric-cell">
      <span className="metric-label">{label}</span>
      <div className="metric-value">{value}</div>
      {note && <div className="metric-note">{note}</div>}
    </div>
  );
}
