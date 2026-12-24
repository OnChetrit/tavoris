(() => {
  // Public Worker URL only. Never put a key or access code in client files.
  const aiEndpoint = "https://tavoris-notes.on-chetrit.chatgpt.site/parse";
  const cloud = byId("notes-gpt");
  const code = byId("notes-code");
  byId("notes-cloud").hidden = !aiEndpoint;
  cloud.addEventListener("change", () => {
    byId("notes-auth").hidden = !cloud.checked;
    if (cloud.checked) byId("notes-auth").scrollIntoView({ block: "nearest" });
    else code.value = "";
    parse.textContent = cloud.checked ? "פענוח באמצעות GPT" : "פענוח במכשיר";
    error.textContent = "";
  });
  const dialog = byId("notes-dialog");
  const input = byId("work-notes");
  const parse = byId("notes-parse");
  const save = byId("notes-save");
  const list = byId("notes-rows");
  const error = byId("notes-error");
  const result = byId("notes-result");
  let rows = [];
  let snapshot;

  function showReview(review) {
    byId("notes-input").hidden = review;
    byId("notes-review").hidden = !review;
    byId("notes-actions").hidden = !review;
    parse.hidden = review;
    error.textContent = "";
    dialog.querySelector(".notes-body").scrollTop = 0;
    if (review) byId("notes-back").focus({ preventScroll: true });
    else input.focus();
  }

  byId("open-notes").addEventListener("click", () => {
    result.textContent = "";
    dialog.showModal();
  });
  byId("notes-close").addEventListener("click", () => dialog.close());
  input.addEventListener("input", () => {
    error.textContent = "";
    parse.disabled = !input.value.trim();
  });
  byId("notes-back").addEventListener("click", () => {
    showReview(false);
    rows = [];
    list.replaceChildren();
  });

  function validate() {
    const today = getLocalDateValue();
    const dates = new Set();
    const selected = [];
    let invalid = 0;
    let replacements = 0;
    let hours = 0;
    for (const { element, checkbox, fields } of rows) {
      const { date, start, end, location, total, mode } = fields;
      const onlyTotal = mode.value === "duration";
      start.parentElement.hidden = end.parentElement.hidden = onlyTotal;
      total.parentElement.hidden = !onlyTotal;
      const entry = {
        date: date.value, location: location.value.trim(),
        start: onlyTotal ? "" : start.value, end: onlyTotal ? "" : end.value
      };
      if (onlyTotal) entry.total = total.value;
      const existing = snapshot.find(e => e.date === entry.date);
      let message = onlyTotal && !entry.total ? "יש למלא סך שעות" : WorkNotes.problem(entry, today);
      if (!message && dates.has(entry.date)) message = "התאריך כבר מסומן בפתק. בחרו דיווח אחד ליום";
      if (checkbox.checked) {
        if (message) invalid++;
        else {
          dates.add(entry.date);
          entry.hours = onlyTotal ? WorkNotes.duration(entry.total) : toHours(entry.start, entry.end);
          delete entry.total;
          selected.push(entry);
          hours += entry.hours;
          if (existing) replacements++;
        }
      }
      if (!message && existing) {
        const previous = existing.start ? `⁦${existing.start}–${existing.end}⁩` : formatHours(existing.hours);
        message = `כבר נשמר דיווח של ${previous}. ` +
          (checkbox.checked ? "הדיווח הקיים יוחלף" : "סמנו כדי להחליף אותו");
      }
      element.classList.toggle("note-warning", !!message);
      element.querySelector("small").textContent = message ||
        (checkbox.checked ? formatHours(entry.hours) : "לא יישמר");
    }
    const skipped = rows.length - selected.length - invalid;
    const count = selected.length === 1 ? "דיווח אחד" : `${selected.length} דיווחים`;
    const summary = [`${count} · ${formatHours(hours)}`];
    if (skipped) summary.push(`${skipped} לא נבחרו`);
    if (replacements) summary.push(`${replacements} יוחלפו`);
    if (invalid) summary.push(`${invalid} לתיקון או להסרת הסימון`);
    byId("notes-total").textContent = summary.join(" · ");
    save.disabled = invalid > 0 || !selected.length;
    save.textContent = replacements ? "שמירה והחלפה" : "שמירת הדיווחים";
    return selected;
  }

  // Never treat unreadable storage as an empty time sheet during a bulk write.
  function readEntries() {
    const entries = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(entries) || entries.some(e => !e || typeof e.date !== "string")) {
      throw new Error("Invalid time sheet");
    }
    return entries;
  }

  let pending;
  dialog.addEventListener("close", () => {
    pending?.abort();
    code.value = "";
  });
  parse.addEventListener("click", async () => {
    const today = getLocalDateValue();
    error.textContent = "";
    if (input.value.length > 50000) {
      error.textContent = "הפתק ארוך מדי. חלקו אותו לכמה פתקים.";
      return;
    }
    if (!aiEndpoint || !cloud.checked) {
      preview(WorkNotes.parse(input.value, today), today);
      return;
    }
    const lines = WorkNotes.lines(input.value);
    if (lines.length > 90 || lines.some(line => line.length > 500) || lines.join("").length > 12000) {
      error.textContent = "לפענוח עם GPT יש לחלק את הפתק לקטעים קצרים יותר, עד 90 שורות בכל פעם.";
      return;
    }
    if (!/^[A-Za-z0-9_-]{43}$/.test(code.value.trim())) {
      error.textContent = "הדביקו את קוד הייבוא הפרטי בן 43 התווים, או עברו לפענוח במכשיר.";
      code.focus();
      return;
    }
    if (input.value.includes(code.value.trim()) || /sk-[A-Za-z0-9_-]{30,}/.test(input.value)) {
      error.textContent = "נראה שיש קוד גישה בפתק. הסירו אותו מהטקסט לפני הפענוח.";
      input.focus();
      return;
    }
    pending = new AbortController();
    const timeout = setTimeout(() => pending.abort(), 50000);
    parse.disabled = input.disabled = code.disabled = cloud.disabled = true;
    parse.textContent = "מפענח את הפתק…";
    try {
      const response = await fetch(aiEndpoint, {
        method: "POST", signal: pending.signal, redirect: "error",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${code.value.trim()}` },
        body: JSON.stringify({ lines, today })
      });
      if (response.status === 401) {
        error.textContent = "קוד הגישה אינו תקין.";
        error.scrollIntoView({ block: "nearest" });
        return;
      }
      if (!response.ok) throw new Error();
      const { rows } = await response.json();
      preview(WorkNotes.fromAI(lines, rows), today);
    } catch {
      if (dialog.open) {
        error.textContent = "פענוח GPT נכשל. נסו שוב או בטלו את הסימון לפענוח במכשיר.";
        error.scrollIntoView({ block: "nearest" });
      }
    } finally {
      clearTimeout(timeout);
      pending = null;
      parse.disabled = input.disabled = code.disabled = cloud.disabled = false;
      parse.textContent = "פענוח באמצעות GPT";
    }
  });

  document.addEventListener("edit-duration", ({ detail }) => {
    const source = `${detail.date} ${formatHours(detail.hours)} ${detail.location}`;
    if (input.value.trim()) {
      dialog.showModal();
      error.textContent = "יש פתק פתוח. שמרו אותו או רוקנו את השדה לפני עריכת דיווח אחר.";
      return;
    }
    input.value = source;
    parse.disabled = false;
    dialog.showModal();
    preview([{ ...detail, source, total: formatHours(detail.hours).split(" ")[0] }], getLocalDateValue(), true);
  });

  function preview(drafts, today, editing = false) {
    if (!drafts.length || drafts.length > 366) {
      error.textContent = "אפשר לייבא בין שורה אחת ל־366 שורות בכל פעם.";
      return;
    }
    try {
      snapshot = readEntries();
    } catch {
      error.textContent = "לא ניתן לקרוא את הדיווחים הקיימים. לא בוצע שינוי.";
      return;
    }
    const seen = new Set(snapshot.map(e => e.date));
    list.replaceChildren();
    rows = drafts.map(draft => {
      const element = byId("notes-row").content.firstElementChild.cloneNode(true);
      const checkbox = element.querySelector("input");
      element.querySelector("bdi").textContent = draft.needsReview ? "לבדיקה · " + draft.source : draft.source;
      const fields = {};
      for (const field of element.querySelectorAll("[name]")) {
        fields[field.name] = field;
        field.value = draft[field.name] || "";
      }
      fields.mode.value = draft.total ? "duration" : "range";
      fields.date.max = today;
      fields.date.disabled = editing;
      checkbox.checked = editing || (!draft.needsReview && !WorkNotes.problem(draft, today) && !seen.has(draft.date));
      if (checkbox.checked) seen.add(draft.date);
      fields.date.addEventListener("input", () => {
        if (snapshot.some(e => e.date === fields.date.value)) checkbox.checked = false;
      });
      list.append(element);
      return { element, fields, checkbox };
    });
    showReview(true);
    validate();
  }

  list.addEventListener("input", validate);
  save.addEventListener("click", () => {
    const selected = validate();
    if (save.disabled) return;
    let entries;
    try {
      const latest = readEntries();
      if (JSON.stringify(latest) !== JSON.stringify(snapshot)) {
        snapshot = latest;
        for (const row of rows) {
          if (latest.some(e => e.date === row.fields.date.value)) row.checkbox.checked = false;
        }
        validate();
        error.textContent = "הדיווחים השתנו מאז הפענוח. בדקו שוב את הבחירה לפני השמירה.";
        error.scrollIntoView({ block: "nearest" });
        return;
      }
      const dates = new Set(selected.map(e => e.date));
      entries = latest.filter(e => !dates.has(e.date));
      entries.push(...selected.map(e => ({ ...e, id: crypto.randomUUID() })));
      saveEntries(entries);
    } catch {
      error.textContent = "השמירה נכשלה. בדקו את שטח האחסון והרשאות הדפדפן ונסו שוב.";
      error.scrollIntoView({ block: "nearest" });
      return;
    }
    dialog.close();
    input.value = "";
    parse.disabled = true;
    rows = [];
    list.replaceChildren();
    showReview(false);
    renderRecentEntries(entries);
    renderLocationOptions(entries);
    updateTodayStatus(entries, getLocalDateValue());
    updateTodaySummary(null);
    const total = selected.reduce((sum, e) => sum + e.hours, 0);
    const saved = selected.length === 1 ? "נשמר דיווח אחד" : `נשמרו ${selected.length} דיווחים`;
    result.textContent = `✓ ${saved} · ${formatHours(total)}`;
    result.scrollIntoView({ block: "center" });
  });
})();
