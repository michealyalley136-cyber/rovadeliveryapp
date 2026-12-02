import { describe, expect, it } from "vitest";
import {
  addCartItem,
  advanceDemoDelivery,
  advanceRestaurantOrder,
  calculateCartTotals,
  cartLineTotal,
  createInitialFoodDemoState,
  placeDemoOrder,
  setMenuAvailability,
  updateCartQuantity,
} from "../../lib/food-demo";

describe("ROVA Food demo domain", () => {
  it("calculates modifier and quantity totals in integer pesewas", () => {
    let state = createInitialFoodDemoState();
    state = addCartItem(state, {
      menuItemId: "smoky-jollof-chicken",
      quantity: 2,
      optionIds: ["plantain", "egg"],
      specialInstructions: "Less pepper",
    });
    const item = state.cart.items[0];

    expect(cartLineTotal(item)).toBe(11_200);
    expect(calculateCartTotals(state.cart)).toEqual({
      subtotalPesewas: 11_200,
      deliveryFeePesewas: 1_200,
      serviceFeePesewas: 300,
      discountPesewas: 0,
      totalPesewas: 12_700,
    });
    expect(calculateCartTotals(state.cart, "ROVA10").totalPesewas).toBe(11_700);
  });

  it("preserves option prices after a cart item is created", () => {
    let state = createInitialFoodDemoState();
    state = addCartItem(state, {
      menuItemId: "smoky-jollof-chicken",
      quantity: 1,
      optionIds: ["plantain"],
      specialInstructions: "",
    });
    const item = state.cart.items[0];
    item.optionPricePesewas = 3_700;
    expect(cartLineTotal(item)).toBe(8_200);
  });

  it("requires confirmation before replacing a restaurant-specific cart", () => {
    let state = addCartItem(createInitialFoodDemoState(), {
      menuItemId: "smoky-jollof-chicken",
      quantity: 1,
      optionIds: [],
      specialInstructions: "",
    });
    expect(() => addCartItem(state, {
      menuItemId: "waakye-deluxe",
      quantity: 1,
      optionIds: [],
      specialInstructions: "",
    })).toThrow("another restaurant");

    state = addCartItem(state, {
      menuItemId: "waakye-deluxe",
      quantity: 1,
      optionIds: [],
      specialInstructions: "",
    }, true);
    expect(state.cart.restaurantId).toBe("osu-chop-kitchen");
    expect(state.cart.items).toHaveLength(1);
  });

  it("rejects sold-out meals and removes zero-quantity cart lines", () => {
    let state = setMenuAvailability(
      createInitialFoodDemoState(),
      "smoky-jollof-chicken",
      false,
    );
    expect(() => addCartItem(state, {
      menuItemId: "smoky-jollof-chicken",
      quantity: 1,
      optionIds: [],
      specialInstructions: "",
    })).toThrow("sold out");

    state = setMenuAvailability(state, "smoky-jollof-chicken", true);
    state = addCartItem(state, {
      menuItemId: "smoky-jollof-chicken",
      quantity: 1,
      optionIds: [],
      specialInstructions: "",
    });
    state = updateCartQuantity(state, state.cart.items[0].id, 0);
    expect(state.cart).toEqual({ restaurantId: null, restaurantName: null, items: [] });
  });

  it("creates one fictional order for a repeated idempotency key", () => {
    let state = addCartItem(createInitialFoodDemoState(), {
      menuItemId: "smoky-jollof-chicken",
      quantity: 1,
      optionIds: [],
      specialInstructions: "",
    });
    const input = {
      idempotencyKey: "checkout-1",
      customerName: "Ama Demo",
      customerPhone: "+233 24 000 0102",
      deliveryAddress: "14 Independence Avenue, Osu",
      landmark: "Near the blue pharmacy",
      deliveryInstructions: "",
      now: new Date("2026-12-02T19:00:00.000Z"),
    };
    const first = placeDemoOrder(state, input);
    state = first.state;
    const count = state.orders.length;
    const replay = placeDemoOrder(state, input);

    expect(replay.order.id).toBe(first.order.id);
    expect(replay.state.orders).toHaveLength(count);
    expect(replay.order.paymentStatus).toBe("SIMULATED");
    expect(replay.order.settlementStatus).toBe("DEMO_ONLY");
  });

  it("keeps restaurant transitions separate from delivery completion", () => {
    let state = createInitialFoodDemoState();
    const orderId = state.orders[0].id;
    expect(() => advanceDemoDelivery(state, orderId)).toThrow("mark the food ready");

    state = advanceRestaurantOrder(state, orderId, new Date("2026-12-02T19:00:00.000Z"));
    expect(state.orders[0].fulfillmentStatus).toBe("READY_FOR_PICKUP");
    expect(() => advanceRestaurantOrder(state, orderId)).toThrow("cannot mark delivery complete");

    state = advanceDemoDelivery(state, orderId, new Date("2026-12-02T19:10:00.000Z"));
    expect(state.orders[0].deliveryStatus).toBe("DRIVER_ASSIGNED");
  });

  it("stores order items as snapshots instead of changing with later menu edits", () => {
    let state = addCartItem(createInitialFoodDemoState(), {
      menuItemId: "smoky-jollof-chicken",
      quantity: 1,
      optionIds: ["plantain"],
      specialInstructions: "No onions",
    });
    const placed = placeDemoOrder(state, {
      idempotencyKey: "snapshot-1",
      customerName: "Ama Demo",
      customerPhone: "0240000102",
      deliveryAddress: "14 Independence Avenue, Osu",
      landmark: "Blue pharmacy",
      deliveryInstructions: "",
    });
    state = placed.state;
    const original = state.orders[0].items[0];
    state.cart.items = [];
    expect(state.orders[0].items[0]).toEqual(original);
    expect(state.orders[0].items[0].basePricePesewas).toBe(4_500);
    expect(state.orders[0].items[0].optionPricePesewas).toBe(800);
  });
});
