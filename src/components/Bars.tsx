type Bar = { name: string; count: number; color?: string | null };

/** Counts side by side. The number is always written, so the bar's colour carries nothing on its own. */
export default function Bars({ bars, empty }: { bars: Bar[]; empty: React.ReactNode }) {
  const most = Math.max(...bars.map(({ count }) => count), 1);
  if (bars.length === 0) return <p className="text-sm text-muted">{empty}</p>;

  return (
    <dl className="space-y-3">
      {bars.map(({ name, count, color }, index) => (
        <div key={index} className="grid grid-cols-[7rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm">
          <dt className="text-muted wrap-anywhere">{name}</dt>
          <dd className="order-last text-right font-medium text-foreground">{count}</dd>
          <dd aria-hidden className="h-4 rounded-sm bg-background">
            <div
              className="h-full rounded-sm border border-foreground/20 bg-primary"
              style={{ width: `${(count / most) * 100}%`, backgroundColor: color || undefined, borderWidth: count ? 1 : 0 }}
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}
