import { OwnerShell } from "@/components/owner/owner-shell"

export default function OwnerPanelLayout({ children }: { children: React.ReactNode }) {
  return <OwnerShell>{children}</OwnerShell>
}
