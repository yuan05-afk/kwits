// The one table this page uses. The street comes with the page itself, so it is there at once.
import { Table } from "./table.js";

export const table = new Table(JSON.parse(document.getElementById("street-data").textContent));
