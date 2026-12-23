'use client';

// For the 404 page. Its code is part of every route's first load, and `next/dynamic` splits a client component
// off only when it is called from one, so this small file is what every route carries instead of HeroCanvas.
import dynamic from 'next/dynamic';

export default dynamic(() => import('./HeroCanvas'));
