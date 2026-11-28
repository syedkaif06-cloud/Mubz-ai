import React from 'react';

interface MubzLogoProps {
  size?: 'sm' | 'lg';
}

export const MubzLogo: React.FC<MubzLogoProps> = ({ size = 'sm' }) => {
  const dim = size === 'lg' ? 'w-14 h-14' : 'w-8 h-8';
  const glow =
    size === 'lg'
      ? 'shadow-[0_0_32px_rgba(56,189,248,0.38)]'
      : 'shadow-[0_0_14px_rgba(56,189,248,0.28)]';

  return (
    <div
      className={`${dim} ${glow} relative inline-flex items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-600 p-0.5 shrink-0`}
      aria-hidden="true"
    >
      <div className="w-full h-full rounded-[14px] bg-gradient-to-b from-sky-400/90 to-blue-600 flex items-center justify-center">
        <svg
          viewBox="0 0 32 32"
          fill="none"
          className={size === 'lg' ? 'w-8 h-8' : 'w-4 h-4'}
        >
          <rect
            x="5"
            y="8"
            width="22"
            height="16"
            rx="6"
            fill="#0B1220"
            fillOpacity="0.88"
          />
          <circle cx="12" cy="16" r="2.2" fill="#38BDF8" />
          <circle cx="20" cy="16" r="2.2" fill="#38BDF8" />
          <path
            d="M16 4V8"
            stroke="#E0F2FE"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
};
