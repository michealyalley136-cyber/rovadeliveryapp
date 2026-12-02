import type { Metadata } from "next";
import "./food.css";

export const metadata: Metadata = {
  title: "ROVA Food Demo | Ghana",
  description: "Interactive fictional ROVA Food ordering prototype for Ghana.",
};

export default function FoodLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
