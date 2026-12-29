import { ImageResponse } from "next/og";

export const alt = "Sewa: party palaces for guests, bookings and accounts for the people who run them";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Fourteen days of one hall: the left half is the morning, the right half the evening, filled is taken
const DAYS = [[0, 1], [0, 0], [1, 1], [0, 1], [0, 0], [1, 1], [0, 1], [0, 0], [0, 1], [1, 0], [0, 0], [0, 1], [1, 1], [0, 1]];

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, background: "#F1EFEA", color: "#393E46" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 40 }}>
          <div style={{ width: 44, height: 44, borderRadius: 13, background: "#FFD369", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ width: 18, height: 18, borderRadius: 4, background: "#FFFFFF" }} />
          </div>
          Sewa
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 76, lineHeight: 1.05, letterSpacing: -2, maxWidth: 1000 }}>Party palaces in the Kathmandu Valley</div>
          <div style={{ fontSize: 30, color: "#535962" }}>Photos, prices and free dates for guests. Bookings and accounts for owners.</div>
        </div>
        <div style={{ display: "flex", gap: 14 }}>
          {DAYS.map((d, i) => (
            <div key={i} style={{ display: "flex", gap: 4 }}>
              {d.map((taken, k) => <div key={k} style={{ width: 26, height: 48, borderRadius: 6, background: taken ? "#FFD369" : "#DEDBD3" }} />)}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
