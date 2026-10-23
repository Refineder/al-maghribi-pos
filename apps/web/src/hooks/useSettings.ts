import { useQuery } from "@tanstack/react-query";
import { DEFAULT_SETTINGS, type CafeSettings } from "@cafe/shared";
import { api } from "@/lib/api";

export function useSettings() {
  const query = useQuery<CafeSettings>({
    queryKey: ["settings"],
    queryFn: () => api.get<CafeSettings>("/api/settings"),
    staleTime: 60_000,
    retry: 1,
  });
  return { ...query, settings: query.data ?? DEFAULT_SETTINGS };
}
