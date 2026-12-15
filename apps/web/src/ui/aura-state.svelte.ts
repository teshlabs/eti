/**
 * Whether the one shared Aura (mounted once by Shell, behind every screen) is in its strong
 * variant. A screen such as LiveFeedback asks for strong while it is showing; nothing else about
 * the aura is screen-specific, so one flag here is all a screen needs to reach it.
 */
let strong = $state(false);

export const auraState = {
  get strong() {
    return strong;
  },
  set strong(value: boolean) {
    strong = value;
  },
};
