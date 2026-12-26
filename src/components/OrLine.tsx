/** Words with a line on each side, between two ways to do the same thing. */
export default function OrLine({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
      {children}
    </p>
  );
}
