import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Icon({ children, ...props }: IconProps) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export function HomeIcon(props: IconProps) {
  return <Icon {...props}><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V10Z" /><path d="M9 21v-7h6v7" /></Icon>;
}

export function DocumentIcon(props: IconProps) {
  return <Icon {...props}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 12h8M8 16h8" /></Icon>;
}

export function GearIcon(props: IconProps) {
  return <Icon {...props}><path d="m9 3-.6 2-1.8 1-2-.5-2 3.5 1.4 1.5v2L2.6 14l2 3.5 2-.5 1.8 1 .6 3h4l.6-3 1.8-1 2 .5 2-3.5-1.4-1.5v-2L21.4 9l-2-3.5-2 .5-1.8-1L15 3Z" /><circle cx="12" cy="12" r="3" /></Icon>;
}

export function TrendIcon(props: IconProps) {
  return <Icon {...props}><path d="m3 17 6-6 4 4 8-10M15 5h6v6" /></Icon>;
}

export function CalendarIcon(props: IconProps) {
  return <Icon {...props}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18" /></Icon>;
}

export function TagsIcon(props: IconProps) {
  return <Icon {...props}><path d="M20 12.5 12.5 20a2 2 0 0 1-2.8 0L3 13.3V4a1 1 0 0 1 1-1h9.3L20 9.7a2 2 0 0 1 0 2.8Z" /><circle cx="8" cy="8" r="1" /></Icon>;
}

export function CreditCardIcon(props: IconProps) {
  return <Icon {...props}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20M6 15h4" /></Icon>;
}

export function ArrowUpIcon(props: IconProps) {
  return <Icon {...props}><path d="M12 19V5m-6 6 6-6 6 6" /></Icon>;
}

export function ArrowDownIcon(props: IconProps) {
  return <Icon {...props}><path d="M12 5v14m-6-6 6 6 6-6" /></Icon>;
}

export function ArrowRightIcon(props: IconProps) {
  return <Icon {...props}><path d="M5 12h14m-6-6 6 6-6 6" /></Icon>;
}

export function UploadIcon(props: IconProps) {
  return <Icon {...props}><path d="M12 16V3m-5 5 5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></Icon>;
}

export function PlusIcon(props: IconProps) {
  return <Icon {...props}><path d="M12 5v14M5 12h14" /></Icon>;
}

export function SearchIcon(props: IconProps) {
  return <Icon {...props}><circle cx="10.5" cy="10.5" r="7" /><path d="m16 16 5 5" /></Icon>;
}

export function CheckIcon(props: IconProps) {
  return <Icon {...props}><path d="m5 12 4 4L19 6" /></Icon>;
}

export function LockIcon(props: IconProps) {
  return <Icon {...props}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></Icon>;
}
