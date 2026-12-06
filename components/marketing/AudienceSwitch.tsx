"use client";

/**
 * The "For renters / For car owners" switch on /how-it-works. Both panels are
 * rendered on the server and passed in; this only chooses which one shows.
 * The page links to #owners, so that hash opens the owners panel.
 */

import { useEffect, useState } from "react";

export default function AudienceSwitch({
  labels,
  panels,
}: {
  labels: [string, string];
  panels: [React.ReactNode, React.ReactNode];
}) {
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (window.location.hash === "#owners") setActive(1);
  }, []);

  return (
    <div>
      <div className="flex justify-center">
        <div role="tablist" className="inline-flex rounded-full border border-sand-dark bg-white p-1">
          {labels.map((label, i) => (
            <button
              key={label}
              type="button"
              role="tab"
              id={`audience-tab-${i}`}
              aria-selected={active === i}
              aria-controls={`audience-panel-${i}`}
              onClick={() => setActive(i)}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                active === i ? "bg-brand-wash text-brand" : "text-ink-soft hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {panels.map((panel, i) => (
        <div
          key={i}
          role="tabpanel"
          id={`audience-panel-${i}`}
          aria-labelledby={`audience-tab-${i}`}
          hidden={active !== i}
          className="mt-8"
        >
          {panel}
        </div>
      ))}
    </div>
  );
}
