# ROVA FOOD — Phase 1 Architecture and Frontend Plan

**Branch:** `feat/rova-food-p1`
**Baseline:** `origin/dev/customer-system` at the reviewed FIN-002C.1 commit
**Scope:** Frontend prototype only
**Production readiness:** NOT READY

## 1. Repository assessment

ROVA is a TypeScript Next.js 16 App Router application using React 19 and CSS. Existing reusable infrastructure includes:

- server-rendered route pages and client dashboard components;
- customer, operator and operations demo roles;
- customer/identity cookie sessions for later authorization integration;
- PostgreSQL with Prisma for persistent production domains;
- an integer-pesewa money helper;
- Ghana-aware address and map conventions;
- MapLibre-based map components;
- Vitest and Playwright;
- default-disabled feature and demo controls.

Food Phase 1 must not depend on the legacy `Trip` or demo `LedgerEntry` finance meaning. It also must not reuse Trip Connect SQLite state. The Phase 1 food demo is browser-local and explicitly fictional.

## 2. Branch and isolation

Implementation occurs on `feat/rova-food-p1`, created from the reviewed `origin/dev/customer-system` baseline in an isolated worktree. Uncommitted driver, admin and customer work in other worktrees is not included.

No merge to `dev/customer-system` or `main` is proposed as part of this phase.

## 3. Product boundaries

### Implemented in Phase 1

- Customer food discovery and filtering.
- Restaurant storefronts.
- Meal customization.
- One-restaurant cart.
- Client-side demo cart totals in integer pesewas.
- Checkout interface with simulated payment choices.
- Idempotent fictional order submission.
- Simulated customer tracking.
- Restaurant dashboard and kitchen order board.
- Menu availability controls.
- Fictional finance, onboarding and menu-management views.
- Shared localStorage-based order state across customer and restaurant tabs.

### Not implemented

- Prisma or SQL changes.
- Persistent orders, menus, restaurants or accounts.
- Real customer authentication additions.
- Real payments, wallet movement or financial posting.
- Production driver dispatch or GPS location.
- Push, SMS or external communications.
- Production uploads.
- Live restaurant verification.
- Vehicle financing.

## 4. Proposed route structure

### Customer

```text
/food
/food/restaurants
/food/restaurant/[restaurantId]
/food/checkout
/food/orders
/food/orders/[orderId]
```

### Restaurant partner

```text
/restaurant
/restaurant/orders
/restaurant/menu
/restaurant/finance
/restaurant/onboarding
```

The route pages are thin server entries. Interactive demo behavior lives in shared client components, allowing later substitution of server actions/APIs without replacing the visual shells.

## 5. Shared frontend domain

`src/lib/food-demo.ts` will define:

- fictional restaurants and branches;
- Ghanaian food categories;
- menu items and modifier options;
- cart and cart-item snapshots;
- separated fulfillment, delivery, payment, refund and settlement demo states;
- fictional orders and status events;
- pure integer-pesewa cart/order calculations;
- a versioned localStorage envelope;
- mutation helpers and browser synchronization events.

All demonstrations use a single named fictional restaurant unless the customer intentionally replaces the cart. Cart items carry immutable menu and modifier price snapshots.

## 6. Shared simulated synchronization

Customer and restaurant pages use `useSyncExternalStore` over one `localStorage` key. Mutations:

1. read the latest envelope;
2. validate the command;
3. create a new envelope/version;
4. persist it;
5. dispatch a same-tab custom event;
6. rely on the browser `storage` event for other tabs.

This supports a simulated order appearing on the restaurant board and status changes appearing in customer tracking. It is not authoritative, transactional, secure or production persistence.

## 7. Visual system

ROVA Food uses:

- cream/off-white surfaces;
- burnt orange and amber accents;
- charcoal text;
- ROVA's existing dark green/charcoal grounding;
- rounded 16–24 px cards;
- lightweight shadows;
- responsive three-column customer shell;
- fixed mobile bottom navigation;
- tablet-friendly restaurant navigation and kitchen cards;
- system fonts to avoid a new dependency.

Photographs are illustrative remote Unsplash image references with alt text and clearly fictional restaurant identities. No claim is made that pictured venues or people are ROVA partners.

## 8. Customer experience

The desktop customer shell has:

- left navigation;
- delivery location/search/header;
- promotional hero;
- categories;
- restaurant and meal discovery;
- promotional and local-vendor sections;
- persistent right cart.

Mobile uses stacked content, horizontally scrollable categories, bottom navigation and a compact sticky cart entry. Adding a meal from a different restaurant prompts before replacement.

The storefront includes menu search, categories, reviews, opening information, availability, modifier choices and special instructions.

Checkout is a four-step visual workflow:

1. delivery;
2. review;
3. payment selection;
4. confirmation.

No frontend payment selection is evidence of successful payment. The demo stores `paymentStatus: "SIMULATED"` and produces a fictional reference.

## 9. Restaurant portal

The restaurant shell includes:

- dashboard overview;
- live kitchen board;
- menu availability manager;
- finance/settlement examples;
- onboarding preview;
- open/closed and busy controls;
- branch selector.

The kitchen board uses separate columns from new to completed. Allowed actions are represented by a pure transition map. Restaurant staff can accept, prepare and mark ready, but cannot mark a simulated order delivered.

## 10. Order lifecycle

Phase 1 separates:

```text
fulfillmentStatus: NEW | ACCEPTED | PREPARING | READY_FOR_PICKUP | COLLECTED | COMPLETED
deliveryStatus: UNASSIGNED | DRIVER_ASSIGNED | TO_RESTAURANT | PICKED_UP | EN_ROUTE | DELIVERED
paymentStatus: SIMULATED
refundStatus: NONE
settlementStatus: DEMO_ONLY
```

Customer tracking can display a delivery simulation after the restaurant marks the order ready. This is a labeled frontend demonstration, not a driver assignment.

## 11. Security and privacy plan

Phase 1 does not accept sensitive production data. It must:

- label every order and finance figure as fictional;
- avoid storing real recipient/customer data;
- use only fictional names, phone formats and addresses;
- perform no external message or payment request;
- keep payment credentials absent;
- provide no staff-role security claims;
- avoid frontend calculations as production ledger authority.

Future server routes must independently authenticate the customer, restaurant membership, operator and admin actor; tenant isolation cannot be implemented through hidden navigation alone.

## 12. Accessibility and performance

Requirements:

- semantic buttons, labels and headings;
- visible focus states;
- sufficient color contrast;
- keyboard-operable modifiers and dialogs;
- reduced-motion consideration;
- responsive touch targets;
- loading/empty states;
- no new package dependency;
- compact image transforms (`w`, `q`, `auto=format`);
- no eager map/provider request in the food prototype.

## 13. Tests

Focused tests cover:

- integer-pesewa calculations;
- modifier line totals;
- one-restaurant cart conflict;
- cart item update;
- unavailable item rejection;
- duplicate order idempotency;
- restaurant transition authorization;
- immutable order snapshots;
- fictional payment status;
- feature/demo boundaries.

Existing applicable booking, financial and Trip Connect regressions will also run to demonstrate that Phase 1 did not alter transportation persistence.

## 14. Phase 2 authorization gate

Before backend implementation, a separate review must provide:

- canonical restaurant and tenant schema;
- customer/order/cart APIs;
- source-of-truth pricing and inventory;
- server-controlled lifecycle transitions;
- settlement/financial ledger integration with FIN-002C.1;
- upload and private-document strategy;
- driver dispatch compatibility analysis;
- exact migration SQL and isolated database plan;
- authorization to execute a migration.

No such authorization is inferred from Phase 1.

## 15. Delivery output

Phase 1 will conclude with:

- interactive customer and restaurant route tree;
- shared fictional demo order state;
- focused tests and regression evidence;
- `ROVA_FOOD_P1_FRONTEND_IMPLEMENTATION_REPORT.md`;
- screenshots only if a browser capture environment is available;
- no Prisma, migration or provider changes.
