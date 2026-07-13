import { useState } from "react";
import { Music } from "lucide-react";

interface CoverImageProps {
  src: string | undefined;
  alt: string;
  className?: string;
  rounded?: "sm" | "md" | "full";
}

const roundedClass: Record<NonNullable<CoverImageProps["rounded"]>, string> = {
  sm: "rounded-sm",
  md: "rounded-md",
  full: "rounded-full",
};

export default function CoverImage({
  src,
  alt,
  className = "",
  rounded = "md",
}: CoverImageProps) {
  const [failed, setFailed] = useState(false);
  const showFallback = !src || failed;

  if (showFallback) {
    return (
      <div
        className={`flex items-center justify-center bg-panel-hover text-text-faint ${roundedClass[rounded]} ${className}`}
      >
        <Music className="h-2/5 w-2/5" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${roundedClass[rounded]} object-cover ${className}`}
    />
  );
}
