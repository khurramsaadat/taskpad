"use client";

interface Props {
  version: string;
  onClose: () => void;
}

export default function WhatsNew({ version, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-[var(--color-card)] p-5 shadow-2xl">
        <h2 className="mb-1 text-lg font-bold">What&apos;s new in {version}</h2>
        <p className="mb-3 text-xs text-[var(--color-muted)]">Shown once. Turn this off in Settings → Features.</p>
        <ul className="mb-4 space-y-1 text-sm text-[var(--color-ink-soft)]">
          <li>• Paste, drop or insert screenshots straight into a note</li>
          <li>• Resize, rotate and crop images inside the card</li>
          <li>• Undo now edits the text instead of the note</li>
          <li>• Escape no longer throws away a draft mid-sentence</li>
        </ul>
        <button onClick={onClose} className="w-full rounded-lg bg-[var(--color-ink)] px-3 py-2 text-sm font-medium text-[var(--color-paper)]">Got it</button>
      </div>
    </div>
  );
}
