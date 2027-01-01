'use client';

import { useEffect } from 'react';

/** Registra o service worker do PWA — só em produção, para não
 *  interferir no desenvolvimento nem em testes locais. */
export default function RegistrarServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    const registrar = () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        /* PWA é melhoria progressiva: se falhar, o site segue normal. */
      });
    };
    if (document.readyState === 'complete') registrar();
    else window.addEventListener('load', registrar, { once: true });
  }, []);
  return null;
}
