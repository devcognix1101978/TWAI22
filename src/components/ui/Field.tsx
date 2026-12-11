"use client";
import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { cn } from "./cn";
import { Icon } from "./Icon";

const control =
  "h-10 w-full rounded-md border border-line-strong bg-surface-2 px-3 text-sm text-fg placeholder:text-fg-muted " +
  "transition-colors duration-fast hover:border-fg-muted focus:border-focus focus:outline-none focus-visible:outline-2 " +
  "disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-bear";

export function FieldShell({
  id,
  label,
  hint,
  error,
  children,
  className,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[12px] font-medium text-fg-secondary">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-err`} className="text-[12px] text-bear" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-[12px] text-fg-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  wrapperClassName?: string;
  mono?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, wrapperClassName, className, id, mono, ...rest },
  ref,
) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <FieldShell id={fid} label={label} hint={hint} error={error} className={wrapperClassName}>
      <input
        ref={ref}
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${fid}-err` : hint ? `${fid}-hint` : undefined}
        className={cn(control, mono && "num", className)}
        {...rest}
      />
    </FieldShell>
  );
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: ReactNode;
  hint?: ReactNode;
  options: { value: string; label: string; disabled?: boolean }[];
  wrapperClassName?: string;
  hideLabel?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, options, wrapperClassName, className, id, hideLabel, ...rest },
  ref,
) {
  const auto = useId();
  const fid = id ?? auto;
  const sel = (
    <div className="relative">
      <select
        ref={ref}
        id={fid}
        aria-label={hideLabel && typeof label === "string" ? label : undefined}
        aria-describedby={hint ? `${fid}-hint` : undefined}
        className={cn(control, "appearance-none pr-9", className)}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <Icon name="chevronDown" size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg-muted" />
    </div>
  );
  if (hideLabel) return <div className={wrapperClassName}>{sel}</div>;
  return (
    <FieldShell id={fid} label={label} hint={hint} className={wrapperClassName}>
      {sel}
    </FieldShell>
  );
});

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
  tone = "brand",
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: ReactNode;
  disabled?: boolean;
  tone?: "brand" | "danger";
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <span id={`${id}-l`} className="text-sm font-medium text-fg">
          {label}
        </span>
        {description ? (
          <p id={`${id}-d`} className="mt-0.5 text-[12px] text-fg-muted">
            {description}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-l`}
        aria-describedby={description ? `${id}-d` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-pill border transition-colors duration-base disabled:opacity-50",
          checked
            ? tone === "danger"
              ? "border-bear bg-bear/80"
              : "border-brand-primary bg-brand-primary"
            : "border-line-strong bg-surface-3",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-base ease-standard",
            checked ? "translate-x-[22px]" : "translate-x-[3px]",
          )}
        />
        <span className="sr-only">{checked ? "On" : "Off"}</span>
      </button>
    </div>
  );
}
