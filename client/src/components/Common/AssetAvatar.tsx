import React, { useEffect, useMemo, useState } from 'react';
import {
  buildLogoCandidates,
  resolveTradingViewLogoLive,
} from '../../utils/tradingviewLogo';

interface AssetAvatarProps {
  logoUrl?: string;
  symbol: string;
  categoryId?: string;
  currency?: string;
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
  categoryId,
  currency,
  color = '#5e6ad2',
  size = 'md',
}) => {
  const [liveUrl, setLiveUrl] = useState<string>('');
  const [candidateIdx, setCandidateIdx] = useState<number>(0);

  useEffect(() => {
    let cancelled = false;
    setLiveUrl('');
    setCandidateIdx(0);
    if (!symbol || symbol === '?') return;

    resolveTradingViewLogoLive(symbol, categoryId, currency).then((url) => {
      if (!cancelled && url) {
        setLiveUrl(url);
        setCandidateIdx(0);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [symbol, categoryId, currency]);

  const candidates = useMemo(
    () => buildLogoCandidates(symbol, categoryId, logoUrl, currency, liveUrl),
    [symbol, categoryId, logoUrl, currency, liveUrl],
  );

  useEffect(() => {
    setCandidateIdx(0);
  }, [logoUrl]);

  const activeSrc = candidates[candidateIdx];
  const cls = SIZE_MAP[size];

  if (activeSrc) {
    return (
      <div
        className={`${cls} shrink-0 overflow-hidden border border-hairline flex items-center justify-center`}
        style={{ backgroundColor: 'var(--avatar-bg)' }}
      >
        <img
          key={activeSrc}
          src={activeSrc}
          alt={symbol}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setCandidateIdx((i) => i + 1)}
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
