'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { getDomTranslator } from '@studio/lib/domTranslator';

export function WebLanguageProvider() {
  const pathname = usePathname();

  useEffect(() => {
    getDomTranslator().start();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => getDomTranslator().rescan(), 80);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  return null;
}
