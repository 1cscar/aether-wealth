import React, { useEffect, useState } from 'react';

interface AssetAvatarProps {
  logoUrl?: string;
  symbol: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_MAP = {
  sm: 'w-7 h-7 text-[10px] rounded-lg',
  md: 'w-9 h-9 text-[11px] rounded-xl',
  lg: 'w-11 h-11 text-[12px] rounded-xl',
};

export const AssetAvatar: React.FC<AssetAvatarProps> = ({
  logoUrl,
  symbol,
  color = '#5e6ad2',
  size = 'md',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  const cls = SIZE_MAP[size];

  if (logoUrl && !failed) {
    return (
      <div
        className={`${cls} shrink-0 overflow-hidden border border-hairline flex items-center justify-center`}
        style={{ backgroundColor: 'var(--avatar-bg)' }}
      >
        <img
          src={logoUrl}
          alt={symbol}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${cls} shrink-0 flex items-center justify-center font-mono-num font-semibold border`}
      style={{
        backgroundColor: `${color}18`,
        borderColor: `${color}40`,
        color,
      }}
    >
      {symbol.slice(0, 4)}
    </div>
  );
};
