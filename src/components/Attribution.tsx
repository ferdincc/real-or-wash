/** Data credit shown next to the data, per https://brand.coingecko.com/resources/attribution-guide */
export function Attribution({ className = "" }: { className?: string }) {
  return (
    <a
      href="https://www.coingecko.com/en/api?utm_source=real-or-wash&utm_medium=referral"
      target="_blank"
      rel="noreferrer"
      className={`text-zinc-300 underline decoration-zinc-600 underline-offset-2 hover:text-white ${className}`}
    >
      Data by Coingecko API
    </a>
  );
}
