import React, { useState } from 'react';
import { Cpu } from 'lucide-react';

interface HardwareImageProps {
  src: string;
  alt: string;
  fallbackTitle: string;
  aspectClass?: string;
}

export const HardwareImage: React.FC<HardwareImageProps> = ({
  src,
  alt,
  fallbackTitle,
  aspectClass = 'aspect-video',
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`${aspectClass} w-full rounded-lg bg-slate-100 border border-slate-200 flex flex-col items-center justify-center p-4 text-center`}
      >
        <Cpu className="w-7 h-7 text-slate-400 mb-2" aria-hidden="true" />
        <span className="text-xs font-medium text-slate-600">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <div className={`${aspectClass} w-full rounded-lg overflow-hidden bg-slate-100 border border-slate-200`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
};
