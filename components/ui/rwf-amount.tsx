import { currencyCode } from '@/lib/currency';
// Formatted RWF Amount Display

interface RWFAmountProps {
  amount: number;
  showCurrency?: boolean;
}

export function RWFAmount({ amount, showCurrency = true }: RWFAmountProps) {
  const formatted = amount.toLocaleString("fr-RW");

  return (
    <span className="font-semibold text-ink">
      {formatted}
      {showCurrency && <span className="text-sm text-ink-soft"> {currencyCode}</span>}
    </span>
  );
}
