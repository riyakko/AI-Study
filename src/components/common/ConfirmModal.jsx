import { AlertTriangle } from 'lucide-react';
import Modal from './Modal.jsx';

/**
 * Styled, accessible confirmation dialog replacing native window.confirm().
 */
export default function ConfirmModal({
  open,
  title = 'Are you sure?',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="md"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'btn bg-rose-600 text-white shadow-sm hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-500' : 'btn-primary'}
            onClick={() => {
              onConfirm?.();
              onCancel?.();
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        {danger && (
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
            <AlertTriangle className="h-4 w-4" />
          </span>
        )}
        <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-300">{message}</p>
      </div>
    </Modal>
  );
}
