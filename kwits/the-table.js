// The one table this page uses.
import { Table } from "./table.js";

const response = await fetch(new URL("street.json", import.meta.url));
export const table = new Table(await response.json());
