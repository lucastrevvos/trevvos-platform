'use client';
import { useEffect, useState } from 'react';

export function Environment() {
  const [label, setLabel] = useState('');
  useEffect(() => {
    const host = location.hostname;
    if (host === 'admin.trevvos.com.br') setLabel('Produção');
    if (host.startsWith('ca-trevvos-admin-br-dev.')) setLabel('Homologação');
  }, []);
  return label ? <span className="stage">{label}</span> : null;
}
