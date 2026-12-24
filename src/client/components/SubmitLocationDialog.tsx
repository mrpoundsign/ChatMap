import { useEffect, useRef } from 'react';
import type { LocationPrecision, ViewerRegistrationInfo } from '../../shared/types.js';
import { useDialogLightDismiss } from '../utils/dialogHelpers.js';
import { RegistrationForm } from './RegistrationForm.js';

interface SubmitLocationDialogProps {
  open: boolean;
  slug: string;
  maxPrecision: LocationPrecision;
  requireApproval: boolean;
  liveSessionActive: boolean;
  existingRegistration?: ViewerRegistrationInfo | null;
  viewerToken?: string | null;
  onClose: () => void;
  onSubmitted: (result: {
    status: string;
    message: string;
    viewerToken?: string;
  }) => void;
  onDeleted?: () => void;
}

export function SubmitLocationDialog({
  open,
  slug,
  maxPrecision,
  requireApproval,
  liveSessionActive,
  existingRegistration = null,
  viewerToken = null,
  onClose,
  onSubmitted,
  onDeleted,
}: SubmitLocationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const isEditing = Boolean(existingRegistration && viewerToken);

  useDialogLightDismiss(dialogRef, onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="chatmap-dialog"
      aria-labelledby="submit-pin-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h1 id="submit-pin-title">
          {isEditing ? 'Update Your Map Registration' : 'Put Yourself on the Map'}
        </h1>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onClose}
          aria-label="Close dialog"
        >
          Close
        </button>
      </div>

      <RegistrationForm
        slug={slug}
        maxPrecision={maxPrecision}
        requireApproval={requireApproval}
        liveSessionActive={liveSessionActive}
        existingRegistration={existingRegistration}
        viewerToken={viewerToken}
        resetSignal={open}
        variant="dialog"
        onCancel={onClose}
        onSubmitted={(res) => {
          onSubmitted(res);
          onClose();
        }}
        onDeleted={() => {
          onDeleted?.();
          onClose();
        }}
      />
    </dialog>
  );
}
