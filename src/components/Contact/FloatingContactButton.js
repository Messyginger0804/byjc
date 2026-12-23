'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { normalizePathname } from '@/lib/routePath';
import { useCancelWhilePending } from '@/hooks/useCancelWhilePending';
import { useScrollDirection } from '@/hooks/useScrollDirection';
import Magnetic from '@/components/Motion/Magnetic';

const loadDialog = () => {
  // Not awaited: the dialog opens with a placeholder until the form is there. Asked for now so they load side by side.
  import('./ContactForm').catch(() => {});
  return import('./ContactDialog');
};
// Warms the code as soon as a pointer, a finger or the keyboard reaches the button. A failure is dealt with on click.
const preload = () => { loadDialog().catch(() => {}); };

/** Floating "Get in touch" button. The dialog itself (ContactDialog.jsx) is loaded on first use. */
export default function FloatingContactButton() {
  const [isOpen, setIsOpen] = useState(false);
  const [Dialog, setDialog] = useState(null);
  const [opener, setOpener] = useState(null);
  const router = useRouter();
  const pathname = normalizePathname(usePathname());
  const { compact } = useScrollDirection({ compactAfter: 200 });
  // Icon-only everywhere; the label is open at the top of the home page and on hover / focus-visible.
  const expanded = pathname === '/' && !compact && !isOpen;
  const showDialog = isOpen && Boolean(Dialog);
  const pending = isOpen && !Dialog;
  // Number of the latest open request. An older one, or one given up, is ignored when its code arrives or fails.
  const request = useRef(0);

  const closeDialog = useCallback(() => {
    request.current += 1;
    setIsOpen(false);
  }, []);

  // A request belongs to the page it was made on.
  const [openPath, setOpenPath] = useState(pathname);
  if (openPath !== pathname) {
    setOpenPath(pathname);
    if (pending) setIsOpen(false);
  }
  useEffect(() => () => { request.current += 1; }, [pathname]);

  // Until the dialog is there to handle Escape itself.
  useCancelWhilePending(pending, closeDialog);

  const openDialog = (event) => {
    if (pending) {
      closeDialog();
      return;
    }
    setOpener(event.currentTarget);
    setIsOpen(true);
    const mine = ++request.current;
    loadDialog().then(
      (mod) => {
        if (mine === request.current) setDialog(() => mod.default);
      },
      // Offline, or a new version was deployed: the contact page has the same form.
      () => {
        if (mine !== request.current) return;
        setIsOpen(false);
        router.push('/contact');
      },
    );
  };

  if (pathname?.startsWith('/contact') && !isOpen) {
    return null;
  }

  return (
    <>
      <div
        className='contact-fab fixed bottom-6 right-6 z-[90] transition-opacity duration-200 sm:bottom-8 sm:right-8'
      >
        <Magnetic strength={0.25}>
          <button
            type='button'
            onClick={openDialog}
            onPointerEnter={preload}
            onFocus={preload}
            className='group/cta relative flex items-center overflow-hidden rounded-full glass p-1.5 shadow-modern transition-shadow duration-300 hover:shadow-glow'
            aria-haspopup='dialog'
            aria-expanded={showDialog}
            aria-controls={showDialog ? 'contact-dialog' : undefined}
            aria-busy={pending}
            aria-label='Get in touch'
          >
            <span className='inline-flex h-10 w-10 items-center justify-center rounded-full bg-signal-cta text-white'>
              <svg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
                <path d='M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'></path>
              </svg>
            </span>
            <span
              aria-hidden='true'
              className={`hidden overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-300 ease-out motion-reduce:transition-none sm:block group-hover/cta:max-w-48 group-hover/cta:opacity-100 group-focus-visible/cta:max-w-48 group-focus-visible/cta:opacity-100 ${
                expanded ? 'max-w-48 opacity-100' : 'max-w-0 opacity-0'
              }`}
            >
              <span className='block pl-2.5 pr-3 text-sm font-semibold text-dark dark:text-white md:text-base'>Get in touch</span>
            </span>
          </button>
        </Magnetic>
      </div>

      {showDialog && <Dialog onClose={closeDialog} returnFocusTo={opener} />}
    </>
  );
}
