import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import type { Gender } from "@/lib/titles/constants";

const GENDER_CONFIG: Record<Gender, { label: string; className: string }> = {
  male: {
    label: "Male",
    className: "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300",
  },
  female: {
    label: "Female",
    className:
      "border-pink-500/30 bg-pink-500/10 text-pink-800 dark:text-pink-300",
  },
};

export function GenderBadge({
  gender,
  className,
}: {
  gender: Gender;
  className?: string;
}) {
  const config = GENDER_CONFIG[gender];
  return (
    <Badge variant="outline" className={cn(config.className, className)}>
      {config.label}
    </Badge>
  );
}
