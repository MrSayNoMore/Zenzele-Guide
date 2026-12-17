import logo from "@/assets/zenzele-guide-wordmark.svg";

export function Logo({ onDark = false }: { onDark?: boolean }) {
  return <img src={logo} alt="Zenzele Guide" className={`h-auto w-[164px] ${onDark ? "brightness-0 invert" : ""}`} />;
}
