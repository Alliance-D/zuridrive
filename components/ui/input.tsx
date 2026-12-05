// Input Component

import { useId } from "react";

interface InputProps {
  label?: string;
  error?: string;
  [key: string]: any;
}

export function Input({ label, error, ...props }: InputProps) {
  // Unique per use; a caller's own id wins.
  const generated = useId();
  const id = (props.id as string | undefined) ?? generated;
  return (
    <div>
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">
          {label}
        </label>
      )}
      <input
        className={`w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 ${
          error ? "border-red-500" : "border-gray-300"
        }`}
        {...props}
        id={id}
      />
      {error && <p className="text-red-600 text-sm mt-1">{error}</p>}
    </div>
  );
}
