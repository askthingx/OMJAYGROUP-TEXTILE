'use client';

import { useId, useState } from 'react';
import { useFieldError } from './action-form';
import { Icon } from './icons';
import { useT } from './language-provider';
import { fieldLabel, input } from './styles';
import { useNoAutofill } from './use-no-autofill';

export function PasswordField({ label, noAutofill, hint, ...props }: { label: string; noAutofill?: boolean; hint?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'id'>) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  const t = useT();
  const error = useFieldError(props.name);
  const guard = useNoAutofill(noAutofill);
  return (
    <div>
      <label htmlFor={id} className={fieldLabel}>{label}{props.required && <span aria-hidden className="text-destructive"> *</span>}</label>
      <div className="relative">
        <input {...props} {...guard} id={id} type={visible ? 'text' : 'password'} maxLength={72} aria-invalid={Boolean(error)} className={`${input} pr-10 aria-invalid:border-destructive`} />
        <button type="button" onClick={() => setVisible((v) => !v)} aria-label={t(visible ? 'hidePassword' : 'showPassword')} aria-pressed={visible} className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground">
          <Icon name={visible ? 'eyeOff' : 'eye'} />
        </button>
      </div>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="mt-1 text-xs text-destructive">{t(error)}</p>}
    </div>
  );
}
