import { useState, type ReactNode } from 'react';
import { Button, Sheet } from './ui';

/** The site's fold: a quiet button that opens its form or text in a sheet. */
export function Fold({ title, children }: { title: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <><Button title={title} kind="quiet" onPress={() => setOpen(true)} /><Sheet open={open} onClose={close} title={title}>{children(close)}</Sheet></>;
}
