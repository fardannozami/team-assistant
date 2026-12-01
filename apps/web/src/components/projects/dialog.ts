// Keep Tab inside a dialog: wrap from the last focusable to the first and back.
export function trapTabIn(event: KeyboardEvent, root: HTMLElement | null) {
  const focusable = Array.from(
    root?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])") ?? [],
  );
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

// The browser's own "Please fill out this field" doesn't say which field (and
// can point at one scrolled out of the dialog), so name it and scroll to it.
// Fields only: a <fieldset> holding an invalid field matches :invalid too.
export function invalidField(formEl: HTMLFormElement | null) {
  const el = formEl?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    "input:invalid, select:invalid, textarea:invalid",
  );
  if (!el) return null;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.focus({ preventScroll: true });
  const labelEl = el.labels?.[0];
  const label = (labelEl?.querySelector("span") ?? labelEl)?.textContent?.trim() || "field";
  const role = el.closest("fieldset")?.querySelector("legend")?.textContent?.trim();
  if (el instanceof HTMLSelectElement && el.id.startsWith("member-")) {
    return `${role ?? "Anggota"} belum dipilih orangnya. Pilih orangnya, atau hapus barisnya.`;
  }
  if (el.closest("li") && role) {
    return el.validity.valueMissing ? `Persen ${role} wajib diisi.` : `Persen ${role} belum valid: ${el.validationMessage}`;
  }
  if (el.validity.valueMissing) return `"${label}" wajib diisi.`;
  return `"${label}" belum valid: ${el.validationMessage}`;
}
