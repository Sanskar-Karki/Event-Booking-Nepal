import { latinDigits } from "./digits";

/**
 * A phone as it is kept and compared: "+977 985-1000001" and "9851000001" are the same person signing in.
 * The database has the same rule in app.plain_phone().
 */
export const plainPhone = (s: string) => latinDigits(s).replace(/[\s().-]/g, "").replace(/^(?:\+|00)?977(?=\d{8,10}$)/, "");

/** The link that dials it. Where two are written down, "9841000999 / 9803000111", the first. */
export const dial = (s: string) => `tel:${latinDigits(s).split(/[/,;]/)[0].replace(/[^\d+]/g, "")}`;
