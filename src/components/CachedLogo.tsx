import React from 'react';
import { ShortcutCategory } from '../types';
import { useCachedLogo } from '../services/logoCacheService';
import { ShortcutIcon } from './ShortcutIcon';

interface CachedLogoProps {
  logoUrl?: string;
  target?: string;
  title: string;
  icon?: string;
  category: ShortcutCategory;
  imgClassName?: string;
  iconClassName?: string;
}

export const CachedLogo: React.FC<CachedLogoProps> = React.memo(({
  logoUrl,
  target,
  title,
  icon,
  category,
  imgClassName = 'w-full h-full object-contain rounded-xl pointer-events-none',
  iconClassName = 'w-6 h-6 text-slate-700 dark:text-zinc-200',
}) => {
  const { src, onError } = useCachedLogo(logoUrl, target, category);

  if (src) {
    return (
      <img
        src={src}
        alt={title}
        decoding="async"
        draggable={false}
        onError={onError}
        className={imgClassName}
      />
    );
  }

  return (
    <ShortcutIcon
      name={icon || title}
      category={category}
      className={iconClassName}
    />
  );
});
