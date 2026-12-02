import type { Metadata } from "next";
import "../food/food.css";

export const metadata: Metadata = {
  title: "ROVA Restaurant Partner Demo",
  description: "Fictional restaurant management frontend prototype for ROVA Food.",
};

export default function RestaurantLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
