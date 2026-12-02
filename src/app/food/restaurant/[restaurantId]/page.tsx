import { FoodCustomerExperience } from "@/components/food-customer";

export default async function FoodStorefrontPage({
  params,
}: {
  params: Promise<{ restaurantId: string }>;
}) {
  const { restaurantId } = await params;
  return <FoodCustomerExperience view="storefront" restaurantId={restaurantId} />;
}
