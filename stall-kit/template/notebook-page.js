// The owner's notebook and the draft slip. Both live in this page only: nothing here is
// sent anywhere. Sealing makes a file, and the owner decides to publish it.
import { checkReading, notebookLines } from "./core/notebook.js";

class Notebook extends EventTarget {
  notes = "";
  rows = null;

  open(notes) {
    this.notes = String(notes).slice(0, 12000);
    this.rows = null;
    this.changed();
  }

  read() {
    const lines = notebookLines(this.notes);
    if (!lines.length) return { ok: false, reason: "The notebook on this page is empty. Ask the owner to paste their notes first." };
    return { ok: true, lines };
  }

  draft(reading) {
    if (!notebookLines(this.notes).length) return { ok: false, reason: "The notebook on this page is empty." };
    this.rows = checkReading(this.notes, reading);
    this.changed();
    const { debts, wants, offers, dropped } = this.rows;
    return { ok: true, ready: { debts: debts.length, wants: wants.length, offers: offers.length }, dropped };
  }

  changed() {
    this.dispatchEvent(new Event("change"));
  }
}

export const notebook = new Notebook();
