import { useEffect, type RefObject } from 'react';

/**
 * Fallback for browsers without `<dialog closedby="any">`, checking pointer coordinates
 * on pointerdown + pointerup so text-selection drags ending on the backdrop do not dismiss.
 */
export function useDialogLightDismiss(
  dialogRef: RefObject<HTMLDialogElement | null>,
  onClose: () => void,
): void {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    if ('closedBy' in HTMLDialogElement.prototype) {
      return () => {
        dialog.removeEventListener('close', handleClose);
      };
    }

    const isOutside = (e: PointerEvent): boolean => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [dialogRef, onClose]);
}

/**
 * Syncs `aria-invalid` and dynamic `aria-describedby` error IDs with `:user-invalid`
 * (and attaches post-interaction class fallbacks if `:user-invalid` is unsupported).
 */
export function useFormAriaValidation(formRef: RefObject<HTMLFormElement | null>): void {
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;

    const supportsUserInvalid =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('selector(:user-invalid)');

    const dirtyState = new WeakMap<
      EventTarget,
      { hasInteracted: boolean; hasBlurred: boolean }
    >();

    const linkError = (el: HTMLElement, shown: boolean) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const ids = (el.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
      else el.removeAttribute('aria-describedby');
    };

    const syncAria = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return;
      if (!target.matches('input, select, textarea')) return;
      const control = target as HTMLInputElement | HTMLTextAreaElement;

      let invalid = false;
      if (supportsUserInvalid) {
        invalid = target.matches(':user-invalid');
      } else {
        const state = dirtyState.get(target);
        if (state?.hasInteracted && state.hasBlurred) {
          invalid = !control.validity.valid;
          target.classList.toggle('user-invalid-fallback', invalid);
        }
      }

      target.setAttribute('aria-invalid', invalid ? 'true' : 'false');
      linkError(target, invalid);
    };

    form.querySelectorAll('input, select, textarea').forEach((el) => {
      el.setAttribute('aria-invalid', 'false');
    });

    const onBlur = (e: Event) => {
      const el = e.target;
      if (el instanceof HTMLElement) {
        const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
        state.hasBlurred = true;
        dirtyState.set(el, state);
      }
      syncAria(el);
    };

    const onInput = (e: Event) => {
      const el = e.target;
      if (el instanceof HTMLElement) {
        const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
        state.hasInteracted = true;
        dirtyState.set(el, state);
      }
      syncAria(el);
    };

    const onInvalid = (e: Event) => {
      const el = e.target;
      if (el instanceof HTMLElement) {
        dirtyState.set(el, { hasInteracted: true, hasBlurred: true });
      }
      syncAria(el);
    };

    const onReset = () => {
      setTimeout(() => {
        form.querySelectorAll('input, select, textarea').forEach((el) => {
          dirtyState.delete(el);
          el.classList.remove('user-invalid-fallback');
          el.setAttribute('aria-invalid', 'false');
          if (el instanceof HTMLElement) linkError(el, false);
        });
      });
    };

    form.addEventListener('blur', onBlur, true);
    form.addEventListener('input', onInput);
    form.addEventListener('change', onBlur, true);
    form.addEventListener('invalid', onInvalid, true);
    form.addEventListener('reset', onReset, true);

    return () => {
      form.removeEventListener('blur', onBlur, true);
      form.removeEventListener('input', onInput);
      form.removeEventListener('change', onBlur, true);
      form.removeEventListener('invalid', onInvalid, true);
      form.removeEventListener('reset', onReset, true);
    };
  }, [formRef]);
}
