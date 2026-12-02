import { computed, ref, watch, type Ref } from "vue";
import { feesApi, type FeePerson } from "../../api";
import { localIsoDate } from "../../dates";
import { isAdmin } from "../../session";
import { MONTHS } from "./constants";
import { formatDate } from "./format";

// ---- Fee (Owner and Admin) ----

export function useFeeOverview(dateFrom: Ref<string>, dateTo: Ref<string>) {
  // The fee period follows the date filter; an open end means up to today,
  // an open start the first of that month (older unpaid projects carry over).
  const feeRange = computed(() => {
    const to = dateTo.value || localIsoDate(new Date());
    const from = dateFrom.value && dateFrom.value <= to ? dateFrom.value : `${to.slice(0, 8)}01`;
    return { from, to };
  });
  const feePeriodText = computed(() => {
    const { from, to } = feeRange.value;
    const [fy, fm, fd] = from.split("-").map(Number);
    const [ty, tm, td] = to.split("-").map(Number);
    if (fy === ty && fm === tm && fd === 1 && td === new Date(ty!, tm!, 0).getDate()) return `${MONTHS[fm! - 1]} ${fy}`;
    return `${formatDate(from)} – ${formatDate(to)}`;
  });

  const feePeople = ref<FeePerson[]>([]);
  let feeSeq = 0;
  async function loadFees() {
    if (!isAdmin.value) return;
    const seq = ++feeSeq;
    try {
      const overview = await feesApi.overview(feeRange.value.from, feeRange.value.to);
      if (seq === feeSeq) feePeople.value = overview.people;
    } catch {
      // The recap still works without the fee column's numbers.
      if (seq === feeSeq) feePeople.value = [];
    }
  }
  watch([feeRange, isAdmin], loadFees);

  return { feeRange, feePeriodText, feePeople, loadFees };
}
