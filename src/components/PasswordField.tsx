"use client";
import { useState } from "react";

export function PasswordField({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  const id = `f-${props.name}`;
  return (
    <div style={{ display: "grid", gap: ".35rem" }}>
      <label htmlFor={id}>{label}</label>
      <div className="pw">
        <input id={id} required type={show ? "text" : "password"} autoCapitalize="none" spellCheck={false} {...props} />
        <button type="button" aria-label={`${show ? "Hide" : "Show"} ${label.toLowerCase()}`} aria-pressed={show} onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
      </div>
    </div>
  );
}
