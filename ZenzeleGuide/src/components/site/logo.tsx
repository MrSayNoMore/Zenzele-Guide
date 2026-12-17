import logo from "@/assets/zenzele-guide-wordmark.svg";
import icon from "@/assets/zenzele-guide-icon.svg";

/** Compact approved brand mark for icon-only contexts. */
export function BrandMark({ className = "h-9 w-9" }: { className?: string }) {
  return <img src={icon} alt="" aria-hidden="true" className={className} />;
}

export function Logo({ onDark = false }: { onDark?: boolean }) {
  return <img src={logo} alt="Zenzele Guide" className={`h-auto w-[164px] ${onDark ? "brightness-0 invert" : ""}`} />;
}
