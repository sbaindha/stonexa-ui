// Shared performance helpers — one place, reused by list/search screens.
// Already in place elsewhere: per-page lazy chunks (React.lazy + Suspense),
// pagination (10/25/50 rows), and useMemo for derived ledger entries.
// Rule here: expensive filtering reacts to a debounced value, not every
// keystroke; the input itself stays bound to the raw value (instant typing).
import { useEffect, useState } from "react";

export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}
