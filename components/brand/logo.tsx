import Image from 'next/image';
import { cn } from '@/lib/utils';

type LogoVariant = 'mark' | 'wordmark' | 'stacked';
type LogoTheme = 'light' | 'dark' | 'auto';

type LogoProps = {
  variant?: LogoVariant;
  theme?: LogoTheme;
  className?: string;
  priority?: boolean;
  /** Mark size in px. */
  size?: number;
};

const MARK_SRC = {
  light: '/brand/dineloop-app-icon.png',
  dark: '/brand/dineloop-mark.png',
} as const;

/**
 * DineLoop brand logo.
 * - mark: icon only
 * - wordmark: icon + DineLoop name
 * - stacked: icon above DineLoop name
 * theme=auto follows html[data-theme] via CSS (no layout shift / no hydration mismatch).
 */
export function Logo({
  variant = 'wordmark',
  theme = 'auto',
  className,
  priority = false,
  size = 40,
}: LogoProps) {
  const name = (
    <span
      className={cn(
        'font-serif font-semibold leading-none tracking-tight',
        variant === 'stacked' ? 'text-[1.15em]' : 'text-[1.35em]',
      )}
    >
      DineLoop
    </span>
  );

  const markImg = (tone: 'light' | 'dark', decorative: boolean) => (
    <Image
      src={MARK_SRC[tone]}
      alt={decorative ? '' : 'DineLoop'}
      aria-hidden={decorative ? true : undefined}
      width={size}
      height={size}
      priority={priority}
      className="shrink-0 rounded-[22%]"
      style={{ width: size, height: size }}
    />
  );

  const inner = (tone: 'light' | 'dark') => {
    if (variant === 'mark') {
      return markImg(tone, false);
    }
    if (variant === 'stacked') {
      return (
        <span className={cn('inline-flex flex-col items-center gap-2', className)}>
          {markImg(tone, true)}
          {name}
        </span>
      );
    }
    return (
      <span className={cn('inline-flex items-center gap-2.5', className)}>
        {markImg(tone, true)}
        {name}
      </span>
    );
  };

  if (theme === 'light' || theme === 'dark') {
    return (
      <span
        aria-label="DineLoop"
        className={cn(
          'inline-flex items-center',
          theme === 'dark' ? 'text-[#F7F1E8]' : 'text-[#2A1F1A]',
          variant === 'mark' ? className : undefined,
        )}
      >
        {inner(theme)}
      </span>
    );
  }

  // auto: render both tones; CSS shows the active one for html[data-theme].
  return (
    <span aria-label="DineLoop" className={cn('inline-flex items-center', variant === 'mark' ? className : undefined)}>
      <span className="logo-theme-light inline-flex items-center text-[#2A1F1A]">{inner('light')}</span>
      <span className="logo-theme-dark hidden items-center text-[#F7F1E8]">{inner('dark')}</span>
    </span>
  );
}

/** Small "Powered by DineLoop" footer for guest/café-facing pages. */
export function PoweredByDineLoop({
  className,
  tone = 'auto',
}: {
  className?: string;
  tone?: 'light' | 'dark' | 'auto';
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-center gap-2 text-[11px] font-medium tracking-wide',
        tone === 'dark' ? 'text-white/70' : tone === 'light' ? 'text-muted' : 'text-muted',
        className,
      )}
    >
      <span>Powered by</span>
      <Logo variant="wordmark" theme={tone} size={16} className="text-[11px]" />
    </div>
  );
}
