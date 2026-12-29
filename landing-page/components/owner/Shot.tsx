import Image, { getImageProps, type StaticImageData } from "next/image";

/** The same screen of the app in its light and its dark look */
export type Pair = { light: StaticImageData; dark: StaticImageData };
const LOOKS = ["light", "dark"] as const;

/** A real screen of the venue app. Only the one that goes with the theme is shown, and only that one is loaded. */
export default function Shot({ of, alt, sizes }: { of: Pair; alt: string; sizes: string }) {
  return LOOKS.map((look) => <Image key={look} src={of[look]} alt={alt} sizes={sizes} quality={90} className={`shot on-${look}`} />);
}

/** The first picture of the page is another screen on a tablet and on a phone, so its text can always be read */
export function HeroShot({ desk, pad, phone, alt }: { desk: Pair; pad: Pair; phone: Pair; alt: string }) {
  const set = (src: StaticImageData, sizes: string) => getImageProps({ src, alt, sizes, quality: 90 }).props;
  return LOOKS.map((look) => (
    <picture key={look} className={`on-${look}`}>
      <source media="(max-width: 599px)" srcSet={set(phone[look], "78vw").srcSet} sizes="78vw" width={phone[look].width} height={phone[look].height} />
      <source media="(max-width: 1023px)" srcSet={set(pad[look], "80vw").srcSet} sizes="80vw" width={pad[look].width} height={pad[look].height} />
      <img {...set(desk[look], "(max-width: 1440px) 88vw, 1240px")} alt={alt} className="shot" />
    </picture>
  ));
}
