"use client";

import { cn } from "cn";
import { UserRound } from "lucide-react";
import { useState } from "react";

export function CandidatePhoto({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasError = failedSrc === src;

  if (hasError) {
    return (
      <div
        className={cn(
          "flex aspect-square w-full items-center justify-center bg-muted text-muted-foreground",
          className,
        )}
      >
        <UserRound className="size-10" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailedSrc(src)}
      className={cn("aspect-square w-full bg-muted object-cover", className)}
    />
  );
}
