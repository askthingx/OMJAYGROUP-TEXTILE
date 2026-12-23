'use client';

import { useId } from 'react';
import { useFieldError } from './action-form';
import { useT } from './language-provider';
import { fieldLabel, input } from './styles';
import { useNoAutofill } from './use-no-autofill';

export function Field({ label, noAutofill, ...props }: { label: string; noAutofill?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  const t = useT();
  const id = useId();
  const error = useFieldError(props.name);
  const guard = useNoAutofill(noAutofill);
  return (
    <div>
      <label htmlFor={id} className={fieldLabel}>{label}{props.required && <span aria-hidden className="text-destructive"> *</span>}</label>
      <input {...props} {...guard} id={id} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} className={`${input} disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive`} />
      {error && <p id={`${id}-error`} className="mt-1 text-xs text-destructive">{t(error)}</p>}
    </div>
  );
}
