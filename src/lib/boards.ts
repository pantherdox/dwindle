import { Building2, Scale, Banknote, TrendingUp, UserPlus, Package } from "lucide-react";

export type BoardId = "fundraising" | "legal" | "finance" | "growth" | "product" | "hiring";

export const BOARDS: {
  id: BoardId;
  label: string;
  icon: typeof Building2;
  live?: boolean;
}[] = [
  { id: "fundraising", label: "Fundraising", icon: Building2, live: true },
  { id: "legal", label: "Legal", icon: Scale },
  { id: "finance", label: "Finance", icon: Banknote, live: true },
  { id: "growth", label: "Growth", icon: TrendingUp },
  { id: "hiring", label: "Hiring", icon: UserPlus },
  { id: "product", label: "Product", icon: Package, live: true },
];
