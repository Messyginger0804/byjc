import { useEffect } from 'react';

/** Whether a click on `event.target` takes this tab to another page. */
function leavesThePage(event) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = event.target.closest?.('a[href]');
  if (!link || link.target === '_blank') return false;
  return /^https?:$/.test(link.protocol) && !link.getAttribute('href').startsWith('#');
}

/**
 * While something the visitor asked for is still loading, gives it up on Escape, or on following a link: the new
 * page may take a while to arrive, and what was asked for here must not happen in the meantime.
 */
export function useCancelWhilePending(pending, cancel) {
  useEffect(() => {
    if (!pending) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') cancel();
    };
    const onClick = (event) => {
      if (leavesThePage(event)) cancel();
    };
    window.addEventListener('keydown', onKeyDown);
    // Capture: the router's own handler cancels the browser's navigation before the event bubbles up here.
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('click', onClick, true);
    };
  }, [pending, cancel]);
}
