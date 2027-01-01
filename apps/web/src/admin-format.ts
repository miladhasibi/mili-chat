const number = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 });
export const format = (n: number) => number.format(n);
export function size(bytes: number) {
  if (bytes < 1024) return `${format(bytes)} بایت`;
  if (bytes < 1024 ** 2) return `${format(bytes / 1024)} کیلوبایت`;
  if (bytes < 1024 ** 3) return `${format(bytes / 1024 ** 2)} مگابایت`;
  return `${format(bytes / 1024 ** 3)} گیگابایت`;
}
