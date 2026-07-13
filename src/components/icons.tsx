import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  ListMusic,
  Heart,
  Volume1,
  Volume2,
  VolumeX,
  ChevronDown,
  Captions,
} from "lucide-react";

export function PlayIcon({ className = "h-4 w-4" }: { className?: string }) {
  return <Play className={className} fill="currentColor" />;
}
export function PauseIcon({ className = "h-4 w-4" }: { className?: string }) {
  return <Pause className={className} fill="currentColor" />;
}
export function PrevIcon({ className = "h-5 w-5" }: { className?: string }) {
  return <SkipBack className={className} fill="currentColor" />;
}
export function NextIcon({ className = "h-5 w-5" }: { className?: string }) {
  return <SkipForward className={className} fill="currentColor" />;
}
export function ShuffleIcon({ className = "h-4 w-4" }: { className?: string }) {
  return <Shuffle className={className} />;
}
export function RepeatIcon({ className = "h-4 w-4" }: { className?: string }) {
  return <Repeat className={className} />;
}
export function RepeatOneIcon({ className = "h-4 w-4" }: { className?: string }) {
  return <Repeat1 className={className} />;
}
export function QueueIcon({ className = "h-4 w-4" }: { className?: string }) {
  return <ListMusic className={className} />;
}
export function HeartIcon({ filled, className = "h-4 w-4" }: { filled: boolean; className?: string }) {
  return <Heart className={className} fill={filled ? "currentColor" : "none"} />;
}
export function VolumeIcon({ volume, className = "h-4 w-4" }: { volume: number; className?: string }) {
  const Icon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  return <Icon className={`${className} text-text-subtle`} />;
}
export function ChevronDownIcon({ className = "h-5 w-5" }: { className?: string }) {
  return <ChevronDown className={className} />;
}
export function LyricsIcon({ className = "h-5 w-5" }: { className?: string }) {
  return <Captions className={className} />;
}
