import { cn } from "cn";
import type { ComponentProps } from "react";
import { type Gender, isValidGender } from "@/lib/titles/constants";

export function GenderSelect({
  value,
  onValueChange,
  className,
  ...props
}: Omit<ComponentProps<"select">, "value" | "onChange"> & {
  value: Gender;
  onValueChange: (gender: Gender) => void;
}) {
  return (
    <select
      {...props}
      value={value}
      onChange={(e) => {
        if (isValidGender(e.target.value)) {
          onValueChange(e.target.value);
        }
      }}
      className={cn(
        "h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
    >
      <option value="male">Male</option>
      <option value="female">Female</option>
    </select>
  );
}
