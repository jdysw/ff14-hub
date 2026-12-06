import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  MoonStar,
  Snowflake,
  Sun,
  Wind,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type WeatherSymbol = 'sun' | 'moon' | 'cloud' | 'rain' | 'thunder' | 'fog' | 'snow' | 'wind';

export function weatherSymbol(weather: string): WeatherSymbol {
  if (/雷/.test(weather)) return 'thunder';
  if (/雪/.test(weather)) return 'snow';
  if (/雨/.test(weather)) return 'rain';
  if (/风/.test(weather)) return 'wind';
  if (/[雾尘烟]/.test(weather)) return 'fog';
  if (/晴|碧空|热浪/.test(weather)) return 'sun';
  return 'cloud';
}

export function WeatherIcon({
  weather,
  night = false,
  className,
}: Readonly<{ weather?: string; night?: boolean; className?: string }>) {
  let symbol: WeatherSymbol = night ? 'moon' : 'sun';
  if (weather) symbol = weatherSymbol(weather);

  const cls = cn('size-4 shrink-0', className);
  if (symbol === 'sun') return <Sun className={cn(cls, 'text-amber-600')} aria-hidden="true" />;
  if (symbol === 'moon') return <MoonStar className={cn(cls, 'text-indigo-600')} aria-hidden="true" />;
  if (symbol === 'rain') return <CloudRain className={cn(cls, 'text-sky-600')} aria-hidden="true" />;
  if (symbol === 'thunder') return <CloudLightning className={cn(cls, 'text-violet-600')} aria-hidden="true" />;
  if (symbol === 'snow') return <Snowflake className={cn(cls, 'text-cyan-600')} aria-hidden="true" />;
  if (symbol === 'wind') return <Wind className={cn(cls, 'text-teal-600')} aria-hidden="true" />;
  if (symbol === 'fog') return <CloudFog className={cn(cls, 'text-slate-500')} aria-hidden="true" />;
  return <Cloud className={cn(cls, 'text-slate-500')} aria-hidden="true" />;
}
