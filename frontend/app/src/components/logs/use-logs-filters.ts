import { useCallback, useEffect, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";

import { usePathname, useSearchParams } from "@/lib/navigation";
import { applyLogFiltersToSearchParams, parseLogFilters, type LogFilters } from "./log-filters";

export function useLogsFilters(canReadAudit: boolean) {
  const navigate = useNavigate();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(
    () => parseLogFilters(searchParams, { canReadAudit }),
    [canReadAudit, searchParams],
  );
  const searchString = searchParams.toString();
  useEffect(() => {
    const canonical = applyLogFiltersToSearchParams(searchParams, filters).toString();
    if (canonical === searchString) return;
    void navigate({ href: `${pathname}${canonical ? `?${canonical}` : ""}`, replace: true });
  }, [filters, navigate, pathname, searchParams, searchString]);
  const updateFilters = useCallback(
    (next: LogFilters) => {
      const params = applyLogFiltersToSearchParams(searchParams, next);
      const nextSearch = params.toString();
      if (nextSearch === searchString) return;
      void navigate({ href: `${pathname}${nextSearch ? `?${nextSearch}` : ""}` });
    },
    [navigate, pathname, searchParams, searchString],
  );
  return { filters, updateFilters };
}
