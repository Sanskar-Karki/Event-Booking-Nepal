/** A Nepali keyboard writes ०१२, the app counts in 012 */
export const latinDigits = (s: string) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));

/** For a box that holds a whole number: everything else that was typed is dropped */
export const onlyDigits = (s: string) => latinDigits(s).replace(/\D/g, "");
