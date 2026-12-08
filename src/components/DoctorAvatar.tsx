import { useState } from 'react';

interface DoctorAvatarProps {
  name: string;
  avatarUrl?: string;
  crop?: 'default' | 'tight';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<DoctorAvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px] rounded-md',
  sm: 'h-9 w-9 text-xs rounded-lg',
  md: 'h-12 w-12 text-sm rounded-lg',
  lg: 'h-16 w-16 text-base rounded-xl',
  xl: 'h-24 w-24 text-xl rounded-xl',
};

function getInitials(name: string): string {
  const cleaned = name.replace(/^dr\.?\s+/i, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function DoctorAvatar({
  name,
  avatarUrl,
  crop = 'default',
  size = 'md',
  className = '',
}: DoctorAvatarProps) {
  const [failed, setFailed] = useState(false);
  const sizeClass = SIZE_CLASSES[size];

  if (!avatarUrl || failed) {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 bg-[#ECEAE4] text-[#111214] font-display font-semibold tracking-tight border border-[#E4E2DC] ${sizeClass} ${className}`}
        aria-hidden="true"
      >
        {getInitials(name)}
      </span>
    );
  }

  return (
    <span
      className={`inline-block shrink-0 overflow-hidden bg-[#ECEAE4] border border-[#E4E2DC] ${sizeClass} ${className}`}
    >
      <img
        src={avatarUrl}
        alt={`Portrait of ${name}`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={
          crop === 'tight'
            ? 'h-full w-full object-cover object-top scale-125 origin-top'
            : 'h-full w-full object-cover object-top'
        }
      />
    </span>
  );
}
