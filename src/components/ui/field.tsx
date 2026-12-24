'use client';

import { useId } from 'react';
import { useFieldError } from './action-form';
import { useT } from './language-provider';
import { fieldLabel, input } from './styles';
import { useNoAutofill } from './use-no-autofill';

/** A mobile box takes 10 digits and nothing else; a "email or mobile" box stops at 10 once only digits are typed. */
function keepMobile(box: HTMLInputElement, numberOrEmail: boolean) {
  if (!numberOrEmail) box.value = box.value.replace(/\D/g, '').slice(0, 10);
  else if (/^\d{10,}$/.test(box.value)) box.value = box.value.slice(0, 10);
}

export function Field({ label, noAutofill, numberOrEmail, ...props }: { label: string; noAutofill?: boolean; numberOrEmail?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  const t = useT();
  const id = useId();
  const error = useFieldError(props.name);
  const guard = useNoAutofill(noAutofill);
  return (
    <div>
      <label htmlFor={id} className={fieldLabel}>{label}{props.required && <span aria-hidden className="text-destructive"> *</span>}</label>
      <input {...props} onInput={(event) => { if (numberOrEmail || props.name === 'mobile') keepMobile(event.currentTarget, Boolean(numberOrEmail)); props.onInput?.(event); }} {...guard} id={id} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} className={`${input} disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive`} />
      {error && <p id={`${id}-error`} className="mt-1 text-xs text-destructive">{t(error)}</p>}
    </div>
  );
}
