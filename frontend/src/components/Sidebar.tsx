import { Icon, type IconName } from "../icons/Icon";

export type Section = "hosts" | "keychain" | "port-forwarding" | "snippets" | "known-hosts" | "logs";

export const NAV: { id: Section; label: string; icon: IconName }[] = [
  { id: "hosts", label: "Hosts", icon: "server" },
  { id: "keychain", label: "Keychain", icon: "key" },
  { id: "port-forwarding", label: "Port Forwarding", icon: "forward" },
  { id: "snippets", label: "Snippets", icon: "braces" },
  { id: "known-hosts", label: "Known Hosts", icon: "fingerprint" },
  { id: "logs", label: "Logs", icon: "clock" },
];

export function Sidebar({ active, onNavigate }: { active: Section; onNavigate: (s: Section) => void }) {
  return (
    <nav className="flex w-[185px] shrink-0 flex-col gap-2 border-r border-border bg-surface px-2.5 pt-[11px]">
      {NAV.map((n) => {
        const isActive = n.id === active;
        return (
          <button
            key={n.id}
            onClick={() => onNavigate(n.id)}
            aria-current={isActive ? "page" : undefined}
            className={`flex h-9 items-center gap-[13px] rounded-lg pl-2.5 text-left text-sm font-semibold text-fg ${
              isActive ? "bg-input" : "hover:bg-hover"
            }`}
          >
            <Icon name={n.icon} size={16} />
            {n.label}
          </button>
        );
      })}
    </nav>
  );
}
