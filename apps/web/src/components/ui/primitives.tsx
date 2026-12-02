import type { ButtonHTMLAttributes, ReactNode } from 'react';

/**
 * Composable shadcn/ui-inspired neutral studio primitives (zinc-950/900 hairline borders,
 * tactile hardware active states, zero generic blue/neon gradients).
 */
interface StudioButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'active' | 'danger' | 'ghost';
  size?: 'xs' | 'sm';
}

export function StudioButton({
  variant = 'default',
  size = 'sm',
  className = '',
  ...props
}: StudioButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400 disabled:pointer-events-none disabled:opacity-40 cursor-pointer';

  const sizes = {
    xs: 'h-6 px-2 text-[11px]',
    sm: 'h-8 px-3 text-xs',
  };

  const variants = {
    default: 'border border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 hover:text-white',
    primary: 'bg-[#fafafa] text-[#09090b] hover:bg-zinc-200 font-semibold',
    active: 'border border-[#f97316]/60 bg-[#f97316]/15 text-[#fb923c] hover:bg-[#f97316]/25',
    danger: 'border border-red-500/40 bg-red-500/15 text-red-300 hover:bg-red-500/25',
    ghost: 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100',
  };

  return (
    <button
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

export function StudioCard({
  title,
  action,
  children,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-zinc-800/90 bg-[#09090b] p-3">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          {title}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function StatusLed({ color }: { color: 'emerald' | 'amber' | 'orange' | 'zinc' }) {
  const map = {
    emerald: 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]',
    amber: 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.75)]',
    orange: 'bg-[#f97316] shadow-[0_0_6px_rgba(249,115,22,0.75)]',
    zinc: 'bg-zinc-600',
  };
  return <span className={`inline-block h-1.5 w-1.5 rounded-full ${map[color]}`} />;
}
