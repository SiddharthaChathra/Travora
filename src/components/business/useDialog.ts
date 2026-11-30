'use client';

import { useEffect, useRef } from 'react';

/** Opens/closes a native <dialog> (focus trap, Esc, backdrop) from a boolean. */
export function useDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return ref;
}
