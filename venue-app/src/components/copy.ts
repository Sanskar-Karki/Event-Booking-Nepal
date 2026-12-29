import { toast } from "./Toaster";

/** Without a clipboard (a plain http address) the text is marked instead, so it can be copied by hand */
export async function copyText(text: string, shown: HTMLElement, said: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(said);
  } catch {
    window.getSelection()?.selectAllChildren(shown);
    toast("It is marked now", { detail: "Copy it with Ctrl C" });
  }
}
