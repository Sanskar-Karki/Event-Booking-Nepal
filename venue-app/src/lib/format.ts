import * as dates from "@/shared/dates";
import * as money from "@/shared/money";

// Amounts and dates as the screens write them: "Rs" stays with its amount and the day with its month when a line breaks.
// Files for Excel, searches and the server need ordinary spaces, so those use the shared functions.

const together = (s: string) => s.replace(/ /g, "\u00a0");
/** Rs 2,53,775 */
export const rs = (paisa: number) => together(money.rs(paisa));
/** "27 Mangsir 2083" */
export const formatBS = (iso: string) => together(dates.formatBS(iso));
/** "27 Mangsir" */
export const formatBSShort = (iso: string) => together(dates.formatBSShort(iso));
/** "28 Dec 2026" */
export const formatAD = (iso: string) => together(dates.formatAD(iso));
/** "Monday, 28 December 2026": may break after the day of the week only */
export const formatADLong = (iso: string) => dates.formatADLong(iso).replace(/(\S+) (\S+) (\d{4})$/, "$1\u00a0$2\u00a0$3");
/** "Koteshwor-32, Kathmandu": many people already write the city in the address */
export const fullAddress = (v: { address: string; city: string }) => (v.address.toLowerCase().includes(v.city.toLowerCase()) ? v.address : [v.address, v.city].filter(Boolean).join(", "));
/** "13 Poush 2083, 3:01 pm": when something was entered, in Nepal's time */
export const stamp = (at: string) => `${formatBS(dates.todayNepal(new Date(at)))}, ${together(new Date(at).toLocaleTimeString("en-GB", { timeZone: "Asia/Kathmandu", hour: "numeric", minute: "2-digit", hourCycle: "h12" }))}`;
