"use client";

import { Printer } from "lucide-react";

export default function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
      <Printer size={15} aria-hidden /> {label}
    </button>
  );
}
