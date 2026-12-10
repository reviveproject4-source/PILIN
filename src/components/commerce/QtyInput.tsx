'use client';

import React, { useEffect, useState } from 'react';
import { formatQty, parseQty } from '@/domains/commerce/quantity';

/** Isian jumlah yang menerima desimal dengan koma atau titik (11,8). */
export function QtyInput({
  value,
  onChange,
  className,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  className?: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(formatQty(value));

  // Bila jumlah diubah dari luar (mis. kembali ke 1 setelah item ditambahkan), ikuti.
  useEffect(() => {
    if (parseQty(text) !== value) setText(formatQty(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      disabled={disabled}
      onChange={e => {
        const raw = e.target.value.replace(/[^0-9.,]/g, '');
        setText(raw);
        const n = parseQty(raw);
        if (n !== null) onChange(n);
      }}
      onBlur={() => {
        const n = parseQty(text);
        setText(formatQty(n ?? value));
      }}
      className={className}
    />
  );
}
