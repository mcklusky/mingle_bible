import Image from "next/image";

/** Brand logo in the right colour for the current theme (both files are tiny WebPs). */
export function Logo({ width, height, className = "", priority }: { width: number; height: number; className?: string; priority?: boolean }) {
  return (
    <>
      <Image src="/logo-white.webp" alt="Mingle Bible" width={width} height={height} priority={priority} className={`logo-on-dark ${className}`} />
      <Image src="/logo.webp" alt="Mingle Bible" width={width} height={height} priority={priority} className={`logo-on-light ${className}`} />
    </>
  );
}
