'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import siteMetadata from '@/utils/metaData';
import { restoreFocus, trapDialogFocus } from '@/lib/modalFocus';

const ContactForm = dynamic(() => import('@/components/Contact/ContactForm'), {
  loading: () => (
    <div className="w-full animate-pulse space-y-6 p-6 md:p-8">
      <div className="h-6 w-1/3 rounded bg-dark/10 dark:bg-light/10" />
      <div className="h-12 w-full rounded-2xl bg-dark/10 dark:bg-light/10" />
      <div className="h-12 w-full rounded-2xl bg-dark/10 dark:bg-light/10" />
      <div className="h-32 w-full rounded-2xl bg-dark/10 dark:bg-light/10" />
      <div className="h-14 w-full rounded-full bg-dark/10 dark:bg-light/10" />
    </div>
  ),
});

const tabs = [
  { id: 'message', label: 'Send message' },
  { id: 'book', label: 'Book time' },
];

/**
 * The dialog behind the floating contact button, loaded by it on first use. While it is in the page it locks body
 * scroll, traps focus and closes on Escape; when it goes, focus returns to `returnFocusTo`.
 *
 * @param {{ onClose: () => void, returnFocusTo: HTMLElement | null }} props
 */
export default function ContactDialog({ onClose, returnFocusTo }) {
  const [activeTab, setActiveTab] = useState('message');
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
      else trapDialogFocus(event, dialogRef.current);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', onKeyDown);
      restoreFocus(returnFocusTo);
    };
  }, [onClose, returnFocusTo]);

  return (
    <div onClick={onClose} className='fixed inset-0 z-[120] flex items-end justify-center bg-ink/60 p-3 backdrop-blur-sm sm:items-center sm:p-6'>
      <div
        id='contact-dialog'
        ref={dialogRef}
        tabIndex={-1}
        role='dialog'
        aria-modal='true'
        aria-label='Contact JC'
        onClick={(e) => e.stopPropagation()}
        className='glass w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-[2rem] !bg-paper/95 p-5 text-dark shadow-glow outline-none dark:!bg-ink-2/95 dark:text-white sm:p-8'
      >
        <div className='mb-6 flex items-start justify-between gap-4'>
          <div>
            <p className='eyebrow !text-accent dark:!text-accent-bright'>Contact</p>
            <h2 className='mt-2 text-2xl font-bold tracking-tight sm:text-3xl'>Let&apos;s talk about your project</h2>
            <p className='mt-2 max-w-xl text-sm opacity-75 sm:text-base'>
              Send a message if you want to start the conversation, or jump straight to a booking slot if you want time on the calendar.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type='button'
            onClick={onClose}
            className='inline-flex h-11 w-11 items-center justify-center rounded-full border border-dark/10 text-xl transition-colors hover:bg-dark/5 dark:border-white/10 dark:hover:bg-white/10'
            aria-label='Close contact dialog'
          >
            ×
          </button>
        </div>

        <div className='mb-6 inline-flex rounded-full border border-dark/10 p-1 dark:border-white/10' role='group' aria-label='Contact method'>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type='button'
              aria-pressed={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-full px-4 py-2 text-sm font-bold transition-colors sm:px-5 ${
                activeTab === tab.id
                  ? 'bg-signal-cta text-white'
                  : 'text-dark/70 hover:text-accent dark:text-white/70 dark:hover:text-accent-bright'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'message' ? (
          <ContactForm showBookingLink={false} className='p-6 md:p-8' />
        ) : (
          <div className='glass rounded-[2rem] p-6 md:p-8'>
            <div className='max-w-xl'>
              <h3 className='text-xl font-bold text-accent dark:text-accent-bright'>Book an appointment</h3>
              <p className='mt-3 text-sm leading-relaxed opacity-80 sm:text-base'>
                Pick a time that works for you and I&apos;ll meet you there. Use the booking page to lock in a quick intro call, project discussion, or follow-up session.
              </p>
            </div>

            <div className='mt-6 flex flex-col gap-4 sm:flex-row'>
              <a
                href={siteMetadata.booking}
                target='_blank'
                rel='noopener noreferrer'
                className='bg-signal-cta rounded-full px-6 py-4 text-center font-semibold shadow-glow transition-shadow hover:shadow-modern'
              >
                Open booking page
              </a>
              <button
                type='button'
                onClick={() => setActiveTab('message')}
                className='rounded-full border-2 border-dark/10 px-6 py-4 font-semibold transition-colors hover:border-accent hover:text-accent dark:border-white/10 dark:hover:border-accent-bright dark:hover:text-accent-bright'
              >
                Send a message instead
              </button>
            </div>
            <p className='mt-5 text-sm opacity-80'>
              Hiring for a project?{' '}
              <a
                href={siteMetadata.company}
                target='_blank'
                rel='noopener noreferrer'
                className='font-semibold text-accent underline underline-offset-4 dark:text-accent-bright'
              >
                Work with me at DFW Software Consulting &#8599;
                <span className='sr-only'> (opens in a new tab)</span>
              </a>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
