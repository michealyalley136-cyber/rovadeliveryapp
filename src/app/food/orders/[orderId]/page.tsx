import { FoodCustomerExperience } from "@/components/food-customer";

export default async function FoodTrackingPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  return <FoodCustomerExperience view="tracking" orderId={orderId} />;
}
