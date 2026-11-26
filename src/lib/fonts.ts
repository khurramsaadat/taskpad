// Fonts offered in the browser, where installed fonts cannot be enumerated.
// The desktop app adds the real Windows font families via list_system_fonts.
export const CURATED_FONTS = [
  "Shadows Into Light Two",
  "Segoe Print",
  "Segoe Script",
  "Ink Free",
  "Comic Sans MS",
  "Lucida Handwriting",
  "Jokerman",
  "Brush Script MT",
  "Freestyle Script",
  "Bradley Hand ITC",
];

export const DEFAULT_FONT = "Shadows Into Light Two";

export function cleanFontName(value: string): string {
  return value.replace(/["';<>]/g, "").trim();
}

// Icon and symbol fonts render glyphs instead of letters, so keep them out
// of the picker; they are a common accidental choice on Windows.
export function isTextFont(value: string): boolean {
  return !/icon|symbol|wingding|webding|dingbat|emoji|marlett/i.test(value);
}

export function fontStack(value: string): string {
  return `"${cleanFontName(value)}", cursive`;
}

export function applyHandFont(value: string): void {
  if (typeof document === "undefined") return;
  document.documentElement.style.setProperty("--font-hand", fontStack(value));
}
