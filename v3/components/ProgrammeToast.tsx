"use client";

type Props = {
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
  onClose: () => void;
};

export function ProgrammeToast({ message, undoLabel = "Annuler", onUndo, onClose }: Props) {
  return (
    <div className="v3-toast" role="status">
      <p>{message}</p>
      {onUndo ? (
        <button type="button" className="v3-toast-undo" onClick={onUndo}>
          {undoLabel}
        </button>
      ) : null}
      <button type="button" className="v3-toast-close" onClick={onClose} aria-label="Fermer">
        ×
      </button>
    </div>
  );
}
