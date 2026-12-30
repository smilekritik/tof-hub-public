'use client';

import React from 'react';
import type { DialogProps } from '../primitives/types';
import { Modal } from './modal';
import { Button } from '../primitives/button';

export const Dialog: React.FC<DialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  type = 'info',
  variant,
  compact = false,
  isLoading = false,
  appearance,
  viewportTopInset,
}) => {
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const descriptionId = React.useId();
  const resolvedType = variant || type;

  const getButtonVariant = () => {
    switch (resolvedType) {
      case 'danger':
        return 'danger';
      case 'warning':
        return 'gold';
      case 'success':
      case 'info':
      default:
        return 'primary';
    }
  };

  const icon = {
    danger: 'text-[#fca5a5] bg-[#ef4444]/20 border-[#ef4444]/50',
    warning: 'text-[#fde68a] bg-[#f59e0b]/20 border-[#f59e0b]/50',
    success: 'text-[#a7f3d0] bg-[#10b981]/20 border-[#10b981]/50',
    info: 'text-[#7dd3fc] bg-[#2ba6df]/20 border-[#2ba6df]/50',
  }[resolvedType];
  const iconPath = resolvedType === 'success'
    ? 'M5 13l4 4L19 7'
    : resolvedType === 'info'
      ? 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
      : 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z';

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="sm" appearance={appearance} viewportTopInset={viewportTopInset}
      initialFocusRef={cancelRef} closeOnEsc={!isLoading} closeOnBackdropClick={!isLoading}
      aria-describedby={description ? descriptionId : undefined}>
      <Modal.Body className={compact ? 'p-5' : 'p-6'}>
        <div className={compact ? 'flex items-start gap-2.5' : 'flex items-start gap-4'}>
          <div aria-hidden="true" className={`flex items-center justify-center shrink-0 ${icon} ${compact
            ? 'w-5 h-6 bg-transparent!'
            : 'w-10 h-10 rounded-full border'}`}>
            <svg className={compact ? 'size-[18px]' : 'w-5 h-5'} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d={iconPath} />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <Modal.Title className={compact
              ? 'font-sans! text-base! font-semibold! tracking-normal! whitespace-normal! wrap-anywhere'
              : 'text-base font-semibold mb-1 whitespace-normal break-words'}>
              {title}
            </Modal.Title>
            {description && (
              <p id={descriptionId} className="text-sm text-[#9ca3af] leading-relaxed">
                {description}
              </p>
            )}
          </div>
        </div>
      </Modal.Body>
      <Modal.Footer>
        <Button ref={cancelRef} variant="secondary" onClick={onClose} disabled={isLoading}>
          {cancelLabel}
        </Button>
        {onConfirm && (
          <Button
            variant={getButtonVariant()}
            className={compact ? 'shadow-none!' : undefined}
            onClick={onConfirm}
            isLoading={isLoading}
          >
            {confirmLabel}
          </Button>
        )}
      </Modal.Footer>
    </Modal>
  );
};

Dialog.displayName = 'Dialog';
