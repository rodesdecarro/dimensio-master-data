import type { CSSProperties } from 'react';
import type { Rich } from '../domain/template';

/** Renders styled template output. Plain React text nodes only: no HTML is ever interpreted. */
export function RichText({ value, className }: { value: Rich; className?: string }) {
  return (
    <span className={className}>
      {value.map((s, i) => {
        if (!s.bold && !s.italic && !s.underline && !s.color) return <span key={i}>{s.text}</span>;
        const style: CSSProperties = {
          fontWeight: s.bold ? 600 : undefined,
          fontStyle: s.italic ? 'italic' : undefined,
          textDecoration: s.underline ? 'underline' : undefined,
          color: s.color,
        };
        return (
          <span key={i} style={style}>
            {s.text}
          </span>
        );
      })}
    </span>
  );
}
