import Image from "next/image";

/** Brand logo in the right colour for the current theme (both files are tiny WebPs). `onDark` always uses the white file, for the navy app bar. */
export function Logo({ width, height, className = "", priority, onDark }: { width: number; height: number; className?: string; priority?: boolean; onDark?: boolean }) {
  if (onDark) return <Image src="/logo-white.webp" alt="Mingle Bible" width={width} height={height} priority={priority} className={className} />;
  return (
    <>
      <Image src="/logo-white.webp" alt="Mingle Bible" width={width} height={height} priority={priority} className={`logo-on-dark ${className}`} />
      <Image src="/logo.webp" alt="Mingle Bible" width={width} height={height} priority={priority} className={`logo-on-light ${className}`} />
    </>
  );
}
