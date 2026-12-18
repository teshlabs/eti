// The three design directions, each on the five screens that decide a design, at one phone width and theme
// from the address: /directions.html?d=A&theme=Light&w=412. Built only for branch previews.
import { mount, type Component } from "svelte";
import "./fonts.css";
import A from "./A.svelte";
import B from "./B.svelte";
import C from "./C.svelte";
import { SCREENS, type ScreenId } from "./data";

const query = new URLSearchParams(location.search);
const theme = query.get("theme") === "Light" ? "Light" : "Dark";
const width = Number(query.get("w") ?? "360");
const pick = query.get("d") ?? "A";
const only = query.get("s");
const directions: Record<string, Component<{ screen: ScreenId; theme: "Dark" | "Light" }>> = { A, B, C };
const Direction = directions[pick] ?? A;

document.body.style.cssText = "margin:0;padding:24px;background:#777;font-family:system-ui,sans-serif";
const root = document.getElementById("directions") as HTMLElement;
root.style.cssText = "display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start";
for (const s of SCREENS) {
  if (only && only !== s.id) continue;
  const wrap = document.createElement("figure");
  wrap.style.cssText = "margin:0";
  const cap = document.createElement("figcaption");
  cap.textContent = `${pick}: ${s.title}, ${theme}, ${width} px`;
  cap.style.cssText = "font:600 13px system-ui;color:#fff;margin-bottom:8px";
  const phone = document.createElement("div");
  phone.className = "phone";
  phone.dataset["screen"] = s.id;
  // 360 by 760 and 412 by 892: the two Android sizes that matter, at the S21 FE's 19.5:9 shape.
  phone.style.cssText = `width:${width}px;height:${Math.round(width * 2.11)}px;overflow:hidden;position:relative;transform:translateZ(0)`;
  wrap.append(cap, phone);
  root.append(wrap);
  mount(Direction, { target: phone, props: { screen: s.id, theme } });
}
