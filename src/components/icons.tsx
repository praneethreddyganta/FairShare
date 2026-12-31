type Props = { className?: string; filled?: boolean };

/** 24px line icons; `filled` is the selected version used in the tab bar */
function Icon({ className = "h-6 w-6", filled, children }: Props & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export const EggIcon = (p: Props) => (
  <Icon {...p}>
    <path d="M12 3.5c-2.6 0-4.8 3.6-4.8 6.6 0 2.7 2.1 4.6 4.8 4.6s4.8-1.9 4.8-4.6c0-3-2.2-6.6-4.8-6.6Z" />
    <path d="M7.4 12.2c-2.4.5-4 1.8-4 3.4 0 2.6 3.8 4.7 8.6 4.7s8.6-2.1 8.6-4.7c0-1.6-1.6-2.9-4-3.4" />
  </Icon>
);
export const ScalesIcon = ({ className, filled }: Props) => (
  <Icon className={className}>
    <path d="M12 4v16M8 20h8M4 7.5l8-1.5 8 1.5" />
    <path fill={filled ? "currentColor" : "none"} d="M5 8l-3 6.5a3.2 3.2 0 0 0 6 0L5 8ZM19 8l-3 6.5a3.2 3.2 0 0 0 6 0L19 8Z" />
  </Icon>
);
export const TagIcon = ({ className, filled }: Props) => (
  <Icon className={className} filled={filled}>
    <path d="M4 4h7.5l8.6 8.6a1.6 1.6 0 0 1 0 2.3l-5.2 5.2a1.6 1.6 0 0 1-2.3 0L4 11.500Z" />
    <circle cx="8.3" cy="8.3" r="1.4" fill={filled ? "var(--color-porcelain)" : "none"} />
  </Icon>
);
export const ClockIcon = ({ className, filled }: Props) => (
  <Icon className={className} filled={filled}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7v5.300l3 1.7" fill="none" stroke={filled ? "var(--color-porcelain)" : "currentColor"} />
  </Icon>
);
export const PeopleIcon = (p: Props) => (
  <Icon {...p}>
    <circle cx="12" cy="8" r="2.8" />
    <path d="M6.8 19v-1.300a5.2 5.2 0 0 1 10.4 0V19Z" />
    <path d="M6.3 11.200a2.2 2.2 0 1 1 .9-4.200M17.7 11.200a2.2 2.2 0 1 0-.9-4.200M4.6 17H2v-.8a3.6 3.6 0 0 1 3.3-3.600M19.4 17H22v-.8a3.6 3.6 0 0 0-3.3-3.6" />
  </Icon>
);
export const DutyIcon = ({ className, filled }: Props) => (
  <Icon className={className}>
    <rect x="5" y="4.5" width="14" height="16" rx="2" fill={filled ? "currentColor" : "none"} fillOpacity=".2" />
    <path d="M9 4.5v-1h6v1M8.5 13l2.5 2.5 4.5-5" />
  </Icon>
);
export const BackIcon = (p: Props) => <Icon {...p}><path d="m14.5 5-7 7 7 7" /></Icon>;
export const NextIcon = (p: Props) => <Icon {...p}><path d="m9.5 5 7 7-7 7" /></Icon>;
export const MoreIcon = (p: Props) => <Icon {...p} filled><circle cx="12" cy="5.5" r=".9" /><circle cx="12" cy="12" r=".9" /><circle cx="12" cy="18.5" r=".9" /></Icon>;
export const DotsIcon = (p: Props) => <Icon {...p} filled><circle cx="6" cy="12" r=".9" /><circle cx="12" cy="12" r=".9" /><circle cx="18" cy="12" r=".9" /></Icon>;
export const PlusIcon = (p: Props) => <Icon {...p}><path d="M12 4v16M4 12h16" /></Icon>;
export const PersonIcon = (p: Props) => <Icon {...p}><circle cx="12" cy="8" r="4" /><path d="M4.5 20v-1a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v1Z" /></Icon>;
export const AddPersonIcon = (p: Props) => <Icon {...p}><circle cx="10" cy="8" r="4" /><path d="M3 20v-1a5 5 0 0 1 5-5h4.500M18.5 14.500v6M15.5 17.500h6" /></Icon>;
export const LinkIcon = (p: Props) => <Icon {...p}><path d="M10 14a4.2 4.2 0 0 0 6 0l3.3-3.300a4.2 4.2 0 0 0-6-6L12 6" /><path d="M14 10a4.2 4.2 0 0 0-6 0l-3.3 3.300a4.2 4.2 0 0 0 6 6L12 18" /></Icon>;
export const MailIcon = (p: Props) => <Icon {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6 8.5-6" /></Icon>;
export const CopyIcon = (p: Props) => <Icon {...p}><rect x="8" y="8" width="12" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h2" /></Icon>;
export const BellIcon = (p: Props) => <Icon {...p}><path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.500H4S6 14 6 9Z" /><path d="M10 19a2 2 0 0 0 4 0" /></Icon>;
export const HomeIcon = (p: Props) => <Icon {...p}><path d="m3.5 11 8.5-7 8.5 7M6 9.500V20h12V9.5" /></Icon>;
export const SmileIcon = (p: Props) => <Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="M8.5 14a4.2 4.2 0 0 0 7 0M9 9.500v.2M15 9.500v.2" /></Icon>;
export const GoogleIcon = ({ className }: Props) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
    <path d="M21.6 10.300H12v3.900h5.500c-.5 2.5-2.6 3.9-5.5 3.900a6.1 6.1 0 1 1 3.9-10.800l2.9-2.900A10.1 10.1 0 1 0 12 22.100c5.8 0 9.9-4.1 9.9-9.9 0-.7-.1-1.3-.3-1.900Z" />
  </svg>
);
