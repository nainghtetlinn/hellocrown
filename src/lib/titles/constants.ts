export type Gender = "male" | "female";

export type TitleDraft = {
  name: string;
  gender: Gender;
};

export const PRESET_TITLES: readonly TitleDraft[] = [
  { name: "King", gender: "male" },
  { name: "Queen", gender: "female" },
  { name: "Prince", gender: "male" },
  { name: "Princess", gender: "female" },
  { name: "Mr. Popular", gender: "male" },
  { name: "Ms. Popular", gender: "female" },
] as const;

export function isValidGender(value: unknown): value is Gender {
  return value === "male" || value === "female";
}
