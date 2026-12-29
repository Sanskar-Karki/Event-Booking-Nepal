"use client";

import Link from "next/link";
import { forwardRef } from "react";
import { useReady } from "./early";

type Variant = "primary" | "secondary" | "ghost" | "danger";

/**
 * primary: the one main action on a screen (blue). secondary: outlined. ghost: quiet text. danger: red, for removing.
 * With href it is a link that looks like a button. One that sends a form waits until the page can take the form: sent
 * earlier, the browser would only load the page again, without what was typed.
 */
export const Button = forwardRef<HTMLButtonElement, {
  variant?: Variant;
  size?: "sm" | "lg";
  block?: boolean;
  start?: boolean;
  icon?: React.ReactNode;
  end?: React.ReactNode;
  href?: string;
  /** Only with href, for example "_blank" for a printout */
  target?: string;
  rel?: string;
  children?: React.ReactNode;
  className?: string;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className">>(function Button({ variant = "secondary", size, block, start, icon, end, href, target, rel, children, className = "", type = "button", disabled, ...rest }, ref) {
  const wait = !useReady() && type === "submit";
  const cls = ["btn", `btn-${variant}`, size && `btn-${size}`, block && "btn-block", start && "btn-start", className].filter(Boolean).join(" ");
  if (href)
    return (
      <Link href={href} className={cls} target={target} rel={rel ?? (target === "_blank" ? "noopener" : undefined)} aria-disabled={disabled || undefined} onClick={rest.onClick as unknown as React.MouseEventHandler<HTMLAnchorElement>}>
        {icon}
        {children}
        {end}
      </Link>
    );
  return (
    <button ref={ref} type={type} className={cls} disabled={disabled || wait} data-wait={wait || undefined} {...rest}>
      {icon}
      {children}
      {end}
    </button>
  );
});

/** A button with only an icon. The label is read out instead. */
export const IconButton = forwardRef<HTMLButtonElement, { label: string; small?: boolean; children: React.ReactNode; className?: string } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className" | "aria-label">>(function IconButton({ label, small, children, className = "", type = "button", ...rest }, ref) {
  return (
    <button ref={ref} type={type} aria-label={label} title={label} className={`icon-btn${small ? " icon-btn-sm" : ""} ${className}`} {...rest}>
      {children}
    </button>
  );
});
