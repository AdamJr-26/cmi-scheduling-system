import React, { useState } from 'react';
import Image from 'next/image';

export default function ImageWithFallback({ src, fallbackSrc, alt, ...rest }) {
  // Remember which src failed so a new src gets a fresh attempt.
  const [failedSrc, setFailedSrc] = useState(null);
  const showFallback = !src || failedSrc === src;

  return (
    <Image
      alt={alt}
      src={showFallback ? fallbackSrc : src}
      onError={() => setFailedSrc(src)}
      {...rest}
    />
  );
}
