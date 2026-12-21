// wrangler.jsonc's rules bundle these as text and bytes; vitest.config.ts loads them the same way.
declare module "*.html" {
  const text: string;
  export default text;
}
declare module "*.png" {
  const bytes: ArrayBuffer;
  export default bytes;
}
declare module "*.woff2" {
  const bytes: ArrayBuffer;
  export default bytes;
}
declare module "*.webp" {
  const bytes: ArrayBuffer;
  export default bytes;
}
