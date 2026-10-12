"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * The shell every read-only overlay sits in: a 9-slice-style pixel panel, not a
 * SaaS card. Escape closes it, and focus moves inside so the keyboard belongs to
 * the overlay rather than the game while it is open.
 */
export function OverlayFrame({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Phaser's keyboard is bound to the game container, not window, so whatever
    // had the focus must get it back when the overlay goes away — otherwise the
    // focus lands on <body>, keystrokes never reach the container, and the
    // character stays stuck even though the scene has re-enabled its input.
    const previous = document.activeElement;
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [onClose]);

  return (
    <div className="qc-overlay" role="dialog" aria-modal="true" aria-label={title}>
      <div className="qc-overlay__panel qc-pixel">
        <header className="qc-overlay__header">
          <h2 className="qc-overlay__title">{title}</h2>
          <button ref={closeRef} type="button" className="qc-overlay__close" onClick={onClose}>
            CLOSE
          </button>
        </header>
        <div className="qc-overlay__body">{children}</div>
        <footer className="qc-overlay__footer">ESC to close</footer>
      </div>
    </div>
  );
}
