export type FoodCategory = {
  id: string;
  name: string;
  image: string;
};

export type MenuModifierOption = {
  id: string;
  name: string;
  pricePesewas: number;
};

export type MenuItem = {
  id: string;
  restaurantId: string;
  category: string;
  name: string;
  description: string;
  image: string;
  pricePesewas: number;
  preparationMinutes: number;
  featured?: boolean;
  vegetarian?: boolean;
  allergens: string[];
  options: MenuModifierOption[];
};

export type FoodRestaurant = {
  id: string;
  name: string;
  shortName: string;
  cuisine: string;
  description: string;
  location: string;
  branch: string;
  image: string;
  logo: string;
  rating: number;
  reviewCount: number;
  deliveryMinutes: number;
  deliveryFeePesewas: number;
  distanceKm: number;
  verified: boolean;
  featured?: string;
  open: boolean;
};

export type CartItem = {
  id: string;
  menuItemId: string;
  name: string;
  image: string;
  restaurantId: string;
  restaurantName: string;
  basePricePesewas: number;
  quantity: number;
  optionIds: string[];
  optionNames: string[];
  optionPricePesewas: number;
  specialInstructions: string;
};

export type FoodCart = {
  restaurantId: string | null;
  restaurantName: string | null;
  items: CartItem[];
};

export type FulfillmentStatus =
  | "NEW"
  | "ACCEPTED"
  | "PREPARING"
  | "READY_FOR_PICKUP";

export type DeliveryStatus =
  | "UNASSIGNED"
  | "DRIVER_ASSIGNED"
  | "TO_RESTAURANT"
  | "PICKED_UP"
  | "EN_ROUTE"
  | "DELIVERED";

export type FoodOrder = {
  id: string;
  reference: string;
  idempotencyKey: string;
  createdAt: string;
  restaurantId: string;
  restaurantName: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  landmark: string;
  deliveryInstructions: string;
  items: CartItem[];
  subtotalPesewas: number;
  deliveryFeePesewas: number;
  serviceFeePesewas: number;
  discountPesewas: number;
  totalPesewas: number;
  fulfillmentStatus: FulfillmentStatus;
  deliveryStatus: DeliveryStatus;
  paymentStatus: "SIMULATED";
  refundStatus: "NONE";
  settlementStatus: "DEMO_ONLY";
  estimatedReadyAt: string;
  events: Array<{ status: string; at: string; note: string }>;
};

export type FoodDemoState = {
  schemaVersion: 1;
  revision: number;
  cart: FoodCart;
  orders: FoodOrder[];
  restaurantOpen: Record<string, boolean>;
  restaurantBusy: Record<string, boolean>;
  menuAvailability: Record<string, boolean>;
  lastOrderId: string | null;
};

export type CartTotals = {
  subtotalPesewas: number;
  deliveryFeePesewas: number;
  serviceFeePesewas: number;
  discountPesewas: number;
  totalPesewas: number;
};

const photo = (id: string, width = 900) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=78`;

export const foodCategories: FoodCategory[] = [
  { id: "all", name: "All", image: photo("photo-1547592180-85f173990554", 320) },
  { id: "jollof", name: "Jollof rice", image: photo("photo-1512058564366-18510be2db19", 320) },
  { id: "waakye", name: "Waakye", image: photo("photo-1603133872878-684f208fb84b", 320) },
  { id: "banku", name: "Banku & tilapia", image: photo("photo-1515003197210-e0cd71810b5f", 320) },
  { id: "fufu", name: "Fufu & soup", image: photo("photo-1547592166-23ac45744acd", 320) },
  { id: "kenkey", name: "Kenkey & fish", image: photo("photo-1519708227418-c8fd9a32b7a2", 320) },
  { id: "grilled", name: "Grilled foods", image: photo("photo-1529193591184-b1d58069ecdd", 320) },
  { id: "breakfast", name: "Breakfast", image: photo("photo-1525351484163-7529414344d8", 320) },
  { id: "pizza", name: "Pizza", image: photo("photo-1565299624946-b28f40a0ae38", 320) },
  { id: "burgers", name: "Burgers", image: photo("photo-1568901346375-23c9450c58cd", 320) },
  { id: "shawarma", name: "Shawarma", image: photo("photo-1529006557810-274b9b2fc783", 320) },
  { id: "snacks", name: "Snacks", image: photo("photo-1599490659213-e2b9527bd087", 320) },
  { id: "desserts", name: "Desserts", image: photo("photo-1551024506-0bccd828d307", 320) },
  { id: "drinks", name: "Drinks", image: photo("photo-1544145945-f90425340c7e", 320) },
  { id: "healthy", name: "Healthy meals", image: photo("photo-1512621776951-a57141f2eefd", 320) },
];

export const foodRestaurants: FoodRestaurant[] = [
  {
    id: "nima-jollof-house",
    name: "Nima Jollof House",
    shortName: "NJ",
    cuisine: "Ghanaian · Grills",
    description: "A fictional neighbourhood kitchen serving smoky jollof, grilled chicken and comforting Ghanaian favourites.",
    location: "Nima, Accra",
    branch: "Accra Central",
    image: photo("photo-1512058564366-18510be2db19"),
    logo: "NJ",
    rating: 4.8,
    reviewCount: 218,
    deliveryMinutes: 25,
    deliveryFeePesewas: 1_200,
    distanceKm: 2.1,
    verified: true,
    featured: "Free delivery over GH₵120",
    open: true,
  },
  {
    id: "osu-chop-kitchen",
    name: "Osu Chop Kitchen",
    shortName: "OC",
    cuisine: "Local · Fast food",
    description: "A fictional family kitchen with waakye, banku, grilled fish and quick weekday meals.",
    location: "Osu, Accra",
    branch: "Oxford Street",
    image: photo("photo-1603133872878-684f208fb84b"),
    logo: "OC",
    rating: 4.6,
    reviewCount: 164,
    deliveryMinutes: 30,
    deliveryFeePesewas: 1_500,
    distanceKm: 3.4,
    verified: false,
    featured: "GH₵10 off your first demo order",
    open: true,
  },
  {
    id: "labone-green-bowl",
    name: "Labone Green Bowl",
    shortName: "LG",
    cuisine: "Healthy · Bowls",
    description: "A fictional fresh kitchen serving bright grain bowls, salads and fruit drinks.",
    location: "Labone, Accra",
    branch: "Labone Junction",
    image: photo("photo-1512621776951-a57141f2eefd"),
    logo: "LG",
    rating: 4.9,
    reviewCount: 97,
    deliveryMinutes: 20,
    deliveryFeePesewas: 900,
    distanceKm: 1.6,
    verified: true,
    featured: "Healthy lunch combo",
    open: true,
  },
  {
    id: "east-legon-oven",
    name: "East Legon Oven",
    shortName: "EO",
    cuisine: "Pizza · Burgers",
    description: "A fictional urban oven preparing hand-finished pizzas, burgers and late-afternoon snacks.",
    location: "East Legon, Accra",
    branch: "A&C Mall Area",
    image: photo("photo-1565299624946-b28f40a0ae38"),
    logo: "EO",
    rating: 4.5,
    reviewCount: 132,
    deliveryMinutes: 35,
    deliveryFeePesewas: 1_800,
    distanceKm: 5.2,
    verified: true,
    open: false,
  },
];

const extras: MenuModifierOption[] = [
  { id: "extra-chicken", name: "Extra grilled chicken", pricePesewas: 1_500 },
  { id: "plantain", name: "Fried plantain", pricePesewas: 800 },
  { id: "pepper", name: "Extra shito", pricePesewas: 400 },
  { id: "salad", name: "Garden salad", pricePesewas: 700 },
  { id: "egg", name: "Boiled egg", pricePesewas: 300 },
  { id: "drink", name: "Sobolo drink", pricePesewas: 600 },
];

export const menuItems: MenuItem[] = [
  {
    id: "smoky-jollof-chicken",
    restaurantId: "nima-jollof-house",
    category: "Jollof",
    name: "Smoky Jollof & Grilled Chicken",
    description: "Party jollof with char-grilled chicken, coleslaw and house shito.",
    image: photo("photo-1512058564366-18510be2db19"),
    pricePesewas: 4_500,
    preparationMinutes: 22,
    featured: true,
    allergens: ["Gluten-free ingredients available on request"],
    options: extras,
  },
  {
    id: "fried-rice-beef",
    restaurantId: "nima-jollof-house",
    category: "Rice bowls",
    name: "Fried Rice & Spiced Beef",
    description: "Fragrant vegetable rice with tender spiced beef and pepper sauce.",
    image: photo("photo-1603133872878-684f208fb84b"),
    pricePesewas: 4_800,
    preparationMinutes: 20,
    allergens: ["Soy", "Egg"],
    options: extras.filter((option) => option.id !== "extra-chicken"),
  },
  {
    id: "banku-tilapia",
    restaurantId: "nima-jollof-house",
    category: "Local dishes",
    name: "Banku & Grilled Tilapia",
    description: "Soft banku with whole grilled tilapia, pepper and fresh vegetables.",
    image: photo("photo-1519708227418-c8fd9a32b7a2"),
    pricePesewas: 7_000,
    preparationMinutes: 30,
    allergens: ["Fish"],
    options: extras.filter((option) => !["extra-chicken", "egg"].includes(option.id)),
  },
  {
    id: "waakye-deluxe",
    restaurantId: "osu-chop-kitchen",
    category: "Waakye",
    name: "Waakye Deluxe",
    description: "Waakye, spaghetti, gari, egg, wele and a choice of protein.",
    image: photo("photo-1603133872878-684f208fb84b"),
    pricePesewas: 3_800,
    preparationMinutes: 16,
    featured: true,
    allergens: ["Egg", "Wheat"],
    options: extras,
  },
  {
    id: "red-red-plantain",
    restaurantId: "osu-chop-kitchen",
    category: "Local dishes",
    name: "Red Red & Fried Plantain",
    description: "Slow beans stew with palm oil, gari and ripe fried plantain.",
    image: photo("photo-1547592180-85f173990554"),
    pricePesewas: 3_200,
    preparationMinutes: 15,
    vegetarian: true,
    allergens: [],
    options: extras.filter((option) => ["plantain", "egg", "drink"].includes(option.id)),
  },
  {
    id: "green-harvest-bowl",
    restaurantId: "labone-green-bowl",
    category: "Healthy bowls",
    name: "Green Harvest Bowl",
    description: "Brown rice, avocado, greens, roasted vegetables and citrus dressing.",
    image: photo("photo-1512621776951-a57141f2eefd"),
    pricePesewas: 4_200,
    preparationMinutes: 15,
    featured: true,
    vegetarian: true,
    allergens: ["Sesame"],
    options: extras.filter((option) => ["plantain", "salad", "drink"].includes(option.id)),
  },
  {
    id: "suya-chicken-bowl",
    restaurantId: "labone-green-bowl",
    category: "Grills",
    name: "Suya Chicken Grain Bowl",
    description: "Spiced chicken, sorghum grains, cucumber, cabbage and yoghurt sauce.",
    image: photo("photo-1546069901-ba9599a7e63c"),
    pricePesewas: 5_500,
    preparationMinutes: 18,
    allergens: ["Dairy", "Peanuts"],
    options: extras.filter((option) => ["extra-chicken", "salad", "drink"].includes(option.id)),
  },
  {
    id: "garden-pizza",
    restaurantId: "east-legon-oven",
    category: "Pizza",
    name: "Garden Pepper Pizza",
    description: "Mozzarella, grilled peppers, onions and a tomato-herb sauce.",
    image: photo("photo-1565299624946-b28f40a0ae38"),
    pricePesewas: 6_200,
    preparationMinutes: 28,
    vegetarian: true,
    allergens: ["Wheat", "Dairy"],
    options: extras.filter((option) => ["extra-chicken", "pepper", "drink"].includes(option.id)),
  },
  {
    id: "beef-burger",
    restaurantId: "east-legon-oven",
    category: "Burgers",
    name: "Accra Beef Burger",
    description: "Beef patty, cheddar, tomato, lettuce and pepper mayonnaise.",
    image: photo("photo-1568901346375-23c9450c58cd"),
    pricePesewas: 5_600,
    preparationMinutes: 22,
    allergens: ["Wheat", "Dairy", "Egg"],
    options: extras.filter((option) => ["plantain", "pepper", "drink"].includes(option.id)),
  },
];

const seededOrder: FoodOrder = {
  id: "demo-order-1001",
  reference: "ROVA-DEMO-1001",
  idempotencyKey: "seed-order-1001",
  createdAt: "2026-12-02T18:05:00.000Z",
  restaurantId: "nima-jollof-house",
  restaurantName: "Nima Jollof House",
  customerName: "Ama Demo",
  customerPhone: "+233 24 000 0101",
  deliveryAddress: "14 Independence Avenue, Osu",
  landmark: "Near the blue pharmacy",
  deliveryInstructions: "Call on arrival. Fictional demo address.",
  items: [{
    id: "seed-line-1",
    menuItemId: "smoky-jollof-chicken",
    name: "Smoky Jollof & Grilled Chicken",
    image: menuItems[0].image,
    restaurantId: "nima-jollof-house",
    restaurantName: "Nima Jollof House",
    basePricePesewas: 4_500,
    quantity: 1,
    optionIds: ["plantain"],
    optionNames: ["Fried plantain"],
    optionPricePesewas: 800,
    specialInstructions: "",
  }],
  subtotalPesewas: 5_300,
  deliveryFeePesewas: 1_200,
  serviceFeePesewas: 300,
  discountPesewas: 0,
  totalPesewas: 6_800,
  fulfillmentStatus: "PREPARING",
  deliveryStatus: "UNASSIGNED",
  paymentStatus: "SIMULATED",
  refundStatus: "NONE",
  settlementStatus: "DEMO_ONLY",
  estimatedReadyAt: "2026-12-02T18:27:00.000Z",
  events: [
    { status: "Order confirmed", at: "2026-12-02T18:05:00.000Z", note: "Fictional demo order." },
    { status: "Restaurant accepted", at: "2026-12-02T18:07:00.000Z", note: "Accepted by the demo kitchen." },
    { status: "Food being prepared", at: "2026-12-02T18:09:00.000Z", note: "Demo preparation started." },
  ],
};

export function createInitialFoodDemoState(): FoodDemoState {
  return {
    schemaVersion: 1,
    revision: 0,
    cart: { restaurantId: null, restaurantName: null, items: [] },
    orders: [structuredClone(seededOrder)],
    restaurantOpen: Object.fromEntries(foodRestaurants.map((restaurant) => [restaurant.id, restaurant.open])),
    restaurantBusy: Object.fromEntries(foodRestaurants.map((restaurant) => [restaurant.id, false])),
    menuAvailability: Object.fromEntries(menuItems.map((item) => [item.id, true])),
    lastOrderId: seededOrder.id,
  };
}

export const EMPTY_FOOD_DEMO_STATE = JSON.stringify(createInitialFoodDemoState());

export function parseFoodDemoState(value: string | null): FoodDemoState {
  if (!value) return createInitialFoodDemoState();
  try {
    const candidate = JSON.parse(value) as Partial<FoodDemoState>;
    if (
      candidate.schemaVersion !== 1
      || !candidate.cart
      || !Array.isArray(candidate.cart.items)
      || !Array.isArray(candidate.orders)
    ) {
      return createInitialFoodDemoState();
    }
    return {
      ...createInitialFoodDemoState(),
      ...candidate,
      cart: candidate.cart,
      orders: candidate.orders,
    } as FoodDemoState;
  } catch {
    return createInitialFoodDemoState();
  }
}

export function getRestaurant(id: string) {
  return foodRestaurants.find((restaurant) => restaurant.id === id);
}

export function getMenuItem(id: string) {
  return menuItems.find((item) => item.id === id);
}

export function cartItemOptionsPrice(item: CartItem) {
  return item.optionPricePesewas;
}

export function cartLineTotal(item: CartItem) {
  return (item.basePricePesewas + cartItemOptionsPrice(item)) * item.quantity;
}

export function calculateCartTotals(cart: FoodCart, promoCode = ""): CartTotals {
  const subtotalPesewas = cart.items.reduce((total, item) => total + cartLineTotal(item), 0);
  const restaurant = cart.restaurantId ? getRestaurant(cart.restaurantId) : undefined;
  const deliveryFeePesewas = subtotalPesewas ? restaurant?.deliveryFeePesewas ?? 0 : 0;
  const serviceFeePesewas = subtotalPesewas ? 300 : 0;
  const discountPesewas = subtotalPesewas && promoCode.trim().toUpperCase() === "ROVA10"
    ? Math.min(1_000, Math.round(subtotalPesewas * 0.1))
    : 0;
  return {
    subtotalPesewas,
    deliveryFeePesewas,
    serviceFeePesewas,
    discountPesewas,
    totalPesewas: subtotalPesewas + deliveryFeePesewas + serviceFeePesewas - discountPesewas,
  };
}

function nextRevision(state: FoodDemoState, changes: Partial<FoodDemoState>): FoodDemoState {
  return { ...state, ...changes, revision: state.revision + 1 };
}

export function addCartItem(
  state: FoodDemoState,
  input: {
    menuItemId: string;
    quantity: number;
    optionIds: string[];
    specialInstructions: string;
  },
  allowRestaurantReplacement = false,
): FoodDemoState {
  const item = getMenuItem(input.menuItemId);
  const restaurant = item ? getRestaurant(item.restaurantId) : undefined;
  if (!item || !restaurant) throw new Error("That menu item is unavailable.");
  if (state.menuAvailability[item.id] === false) throw new Error("That meal is currently sold out.");
  if (state.restaurantOpen[item.restaurantId] === false) throw new Error("This restaurant is currently closed.");
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 20) {
    throw new Error("Choose a quantity between 1 and 20.");
  }
  if (state.cart.restaurantId && state.cart.restaurantId !== item.restaurantId && !allowRestaurantReplacement) {
    throw new Error("Your cart contains food from another restaurant.");
  }

  const optionIds = [...new Set(input.optionIds)].filter((id) =>
    item.options.some((option) => option.id === id));
  const optionNames = optionIds.map((id) => item.options.find((option) => option.id === id)!.name);
  const optionPricePesewas = optionIds.reduce(
    (total, id) => total + item.options.find((option) => option.id === id)!.pricePesewas,
    0,
  );
  const cart = state.cart.restaurantId === item.restaurantId && !allowRestaurantReplacement
    ? state.cart
    : { restaurantId: item.restaurantId, restaurantName: restaurant.name, items: [] };
  const cartItem: CartItem = {
    id: `cart-${item.id}-${optionIds.sort().join("-") || "standard"}-${Date.now()}`,
    menuItemId: item.id,
    name: item.name,
    image: item.image,
    restaurantId: item.restaurantId,
    restaurantName: restaurant.name,
    basePricePesewas: item.pricePesewas,
    quantity: input.quantity,
    optionIds,
    optionNames,
    optionPricePesewas,
    specialInstructions: input.specialInstructions.trim().slice(0, 180),
  };
  return nextRevision(state, { cart: { ...cart, items: [...cart.items, cartItem] } });
}

export function updateCartQuantity(state: FoodDemoState, cartItemId: string, quantity: number) {
  if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > 20) {
    throw new Error("Cart quantity must be between 0 and 20.");
  }
  const items = quantity === 0
    ? state.cart.items.filter((item) => item.id !== cartItemId)
    : state.cart.items.map((item) => item.id === cartItemId ? { ...item, quantity } : item);
  return nextRevision(state, {
    cart: {
      restaurantId: items.length ? state.cart.restaurantId : null,
      restaurantName: items.length ? state.cart.restaurantName : null,
      items,
    },
  });
}

export function setMenuAvailability(state: FoodDemoState, menuItemId: string, available: boolean) {
  if (!getMenuItem(menuItemId)) throw new Error("Menu item not found.");
  return nextRevision(state, {
    menuAvailability: { ...state.menuAvailability, [menuItemId]: available },
  });
}

export function setRestaurantOpen(state: FoodDemoState, restaurantId: string, open: boolean) {
  if (!getRestaurant(restaurantId)) throw new Error("Restaurant not found.");
  return nextRevision(state, { restaurantOpen: { ...state.restaurantOpen, [restaurantId]: open } });
}

export function setRestaurantBusy(state: FoodDemoState, restaurantId: string, busy: boolean) {
  if (!getRestaurant(restaurantId)) throw new Error("Restaurant not found.");
  return nextRevision(state, { restaurantBusy: { ...state.restaurantBusy, [restaurantId]: busy } });
}

export function placeDemoOrder(
  state: FoodDemoState,
  input: {
    idempotencyKey: string;
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
    landmark: string;
    deliveryInstructions: string;
    promoCode?: string;
    now?: Date;
  },
): { state: FoodDemoState; order: FoodOrder } {
  const existing = state.orders.find((order) => order.idempotencyKey === input.idempotencyKey);
  if (existing) return { state, order: existing };
  if (!state.cart.restaurantId || !state.cart.restaurantName || !state.cart.items.length) {
    throw new Error("Add a meal before placing a demo order.");
  }
  if (!/^(\+233|0)[0-9\s]{8,12}$/.test(input.customerPhone.trim())) {
    throw new Error("Enter a valid Ghanaian phone number.");
  }
  if (!input.customerName.trim() || !input.deliveryAddress.trim() || !input.landmark.trim()) {
    throw new Error("Complete the required delivery details.");
  }
  if (state.restaurantOpen[state.cart.restaurantId] === false) {
    throw new Error("The restaurant closed before checkout completed.");
  }
  for (const cartItem of state.cart.items) {
    if (state.menuAvailability[cartItem.menuItemId] === false) {
      throw new Error(`${cartItem.name} became unavailable. Review the cart.`);
    }
  }
  const totals = calculateCartTotals(state.cart, input.promoCode);
  const now = input.now ?? new Date();
  const sequence = String(state.orders.length + 1).padStart(4, "0");
  const order: FoodOrder = {
    id: `demo-order-${sequence}`,
    reference: `ROVA-DEMO-${String(1000 + state.orders.length + 1)}`,
    idempotencyKey: input.idempotencyKey,
    createdAt: now.toISOString(),
    restaurantId: state.cart.restaurantId,
    restaurantName: state.cart.restaurantName,
    customerName: input.customerName.trim(),
    customerPhone: input.customerPhone.trim(),
    deliveryAddress: input.deliveryAddress.trim(),
    landmark: input.landmark.trim(),
    deliveryInstructions: input.deliveryInstructions.trim(),
    items: structuredClone(state.cart.items),
    ...totals,
    fulfillmentStatus: "NEW",
    deliveryStatus: "UNASSIGNED",
    paymentStatus: "SIMULATED",
    refundStatus: "NONE",
    settlementStatus: "DEMO_ONLY",
    estimatedReadyAt: new Date(now.getTime() + 25 * 60_000).toISOString(),
    events: [{
      status: "Order confirmed",
      at: now.toISOString(),
      note: "Fictional frontend demo. No payment was collected.",
    }],
  };
  return {
    state: nextRevision(state, {
      orders: [order, ...state.orders],
      cart: { restaurantId: null, restaurantName: null, items: [] },
      lastOrderId: order.id,
    }),
    order,
  };
}

const fulfillmentTransitions: Partial<Record<FulfillmentStatus, FulfillmentStatus>> = {
  NEW: "ACCEPTED",
  ACCEPTED: "PREPARING",
  PREPARING: "READY_FOR_PICKUP",
};

export function advanceRestaurantOrder(state: FoodDemoState, orderId: string, now = new Date()) {
  const order = state.orders.find((candidate) => candidate.id === orderId);
  if (!order) throw new Error("Demo order not found.");
  const next = fulfillmentTransitions[order.fulfillmentStatus];
  if (!next) throw new Error("The order is ready; restaurant staff cannot mark delivery complete.");
  const label: Record<FulfillmentStatus, string> = {
    NEW: "Restaurant accepted",
    ACCEPTED: "Food being prepared",
    PREPARING: "Food ready for pickup",
    READY_FOR_PICKUP: "Food ready for pickup",
  };
  const updated: FoodOrder = {
    ...order,
    fulfillmentStatus: next,
    events: [...order.events, {
      status: label[order.fulfillmentStatus],
      at: now.toISOString(),
      note: "Simulated restaurant action.",
    }],
  };
  return nextRevision(state, {
    orders: state.orders.map((candidate) => candidate.id === orderId ? updated : candidate),
  });
}

const deliveryTransitions: Partial<Record<DeliveryStatus, DeliveryStatus>> = {
  UNASSIGNED: "DRIVER_ASSIGNED",
  DRIVER_ASSIGNED: "TO_RESTAURANT",
  TO_RESTAURANT: "PICKED_UP",
  PICKED_UP: "EN_ROUTE",
  EN_ROUTE: "DELIVERED",
};

export function advanceDemoDelivery(state: FoodDemoState, orderId: string, now = new Date()) {
  const order = state.orders.find((candidate) => candidate.id === orderId);
  if (!order) throw new Error("Demo order not found.");
  if (order.fulfillmentStatus !== "READY_FOR_PICKUP" && order.deliveryStatus === "UNASSIGNED") {
    throw new Error("The restaurant must mark the food ready before delivery simulation starts.");
  }
  const next = deliveryTransitions[order.deliveryStatus];
  if (!next) throw new Error("Demo delivery is already complete.");
  const label: Record<DeliveryStatus, string> = {
    UNASSIGNED: "Driver assigned",
    DRIVER_ASSIGNED: "Driver heading to restaurant",
    TO_RESTAURANT: "Food collected",
    PICKED_UP: "Driver en route",
    EN_ROUTE: "Delivered",
    DELIVERED: "Delivered",
  };
  const updated: FoodOrder = {
    ...order,
    deliveryStatus: next,
    events: [...order.events, {
      status: label[order.deliveryStatus],
      at: now.toISOString(),
      note: "Simulated delivery state. No real driver or GPS location.",
    }],
  };
  return nextRevision(state, {
    orders: state.orders.map((candidate) => candidate.id === orderId ? updated : candidate),
  });
}
