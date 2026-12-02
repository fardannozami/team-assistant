import { ref, watch } from "vue";
import type { ProjectType } from "../../api";
import { periodRange, type Period } from "./constants";

export function useProjectFilters() {
  const search = ref("");
  const typeFilter = ref<ProjectType | "">("");
  // "paid": every member's bonus finalized; "unpaid": someone's is still open.
  const bonusFilter = ref<"" | "paid" | "unpaid">("");

  const period = ref<Period>("this_month");
  const [defaultFrom, defaultTo] = periodRange("this_month")!;
  const dateFrom = ref(defaultFrom);
  const dateTo = ref(defaultTo);
  watch(period, (p) => {
    const range = periodRange(p);
    if (range) [dateFrom.value, dateTo.value] = range;
  });

  return { search, typeFilter, bonusFilter, period, dateFrom, dateTo };
}

export type ProjectFilters = ReturnType<typeof useProjectFilters>;
