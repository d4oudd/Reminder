export function Avatar({ name, url, large }: { name: string; url?: string; large?: boolean }) {
  const size = large ? "size-36 text-5xl" : "size-14 text-2xl";
  // A signed, short-lived private URL is not suited to next/image caching.
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt={name} className={`${size} shrink-0 rounded-full object-cover`} />;
  return <span aria-hidden className={`${size} grid shrink-0 place-items-center rounded-full bg-blue-100 font-bold text-blue-800`}>{name.slice(0, 1).toUpperCase()}</span>;
}
