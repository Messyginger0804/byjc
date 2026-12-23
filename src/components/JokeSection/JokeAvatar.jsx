'use client';

import Image from 'next/image';
import styles from './joke.module.css';

export default function JokeAvatar({ avatarSrc, onError }) {
  return (
    // A new image is a new element, so the pop plays again.
    <div key={avatarSrc} className={`relative h-28 w-28 flex-shrink-0 md:h-36 md:w-36 ${styles.avatar}`}>
      <Image
        src={avatarSrc}
        alt="JC's reaction"
        fill
        className="object-contain drop-shadow-lg"
        onError={onError}
        unoptimized
      />
    </div>
  );
}
