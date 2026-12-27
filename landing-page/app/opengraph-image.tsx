import { ImageResponse } from "next/og";

export const alt = "Sewa: book party venues and run your venue in one app";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, background: "#FFFFFF", color: "#393E46" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 40, fontWeight: 600 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: "#FFD369", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ width: 16, height: 16, borderRadius: 4, background: "#FFFFFF" }} />
          </div>
          Sewa
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 76, lineHeight: 1.05, letterSpacing: -2, maxWidth: 940 }}>Book party venues. Run your venue.</div>
          <div style={{ fontSize: 30, color: "#5C626B" }}>Venue discovery for guests · bookings and accounts for owners</div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          {[1, 1, 0, 1, 1, 0, 0, 1, 1, 1, 0, 1].map((b, i) => (
            <div key={i} style={{ width: 56, height: 56, borderRadius: 10, background: b ? "#FFD369" : "#EEEEEE" }} />
          ))}
        </div>
      </div>
    ),
    size,
  );
}
