interface BrandMarkProps {
  size?: 'sm' | 'md';
}

export function BrandMark({ size = 'md' }: BrandMarkProps) {
  const box = size === 'sm' ? 'h-8 w-8 rounded-lg text-sm' : 'h-9 w-9 rounded-[10px] text-base';
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <span
        className={`inline-flex items-center justify-center bg-[#111214] text-white font-display font-bold leading-none ${box}`}
        aria-hidden="true"
      >
        *
      </span>
      <span className="font-display font-bold tracking-tight text-[#111214] text-[17px] leading-none">
        MedFlow
        <span className="inline-block ml-0.5 h-1.5 w-1.5 bg-[#1D4ED8] rounded-[2px] align-baseline" aria-hidden="true" />
      </span>
    </span>
  );
}
