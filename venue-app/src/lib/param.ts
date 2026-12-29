import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** What a page shows is kept in its address: ?view=held. A link can be sent, and Back returns to the same list. */
export function useParam(name: string, fallback: string): [string, (v: string) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  return [
    params.get(name) ?? fallback,
    (v) => {
      const q = new URLSearchParams(params);
      if (v === fallback) q.delete(name);
      else q.set(name, v);
      router.replace(`${path}${q.size ? `?${q}` : ""}`, { scroll: false });
    },
  ];
}
